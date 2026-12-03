import { getSheetsClient, SHEET_ID } from '@/lib/sheets';
import { LANGUAGES, isLang, type Lang } from '@/lib/languages';
import { generateToken, hashesEqual } from './tokens';
import { isValidRule, parseAllowlist } from './ip';

/**
 * Partners and their API tokens, stored in two Google Sheets tabs:
 *   api_partners: one row per hospital / organisation
 *   api_tokens:   one row per token (a partner can hold several, which is how rotation works)
 *
 * Same conventions as lib/guideAdmin.ts: columns are matched by header name, writes use RAW
 * so nothing is evaluated as a formula, and ids never change once created.
 * The tabs are created with their header rows the first time they're needed.
 */

export class PartnerError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export type PartnerStatus = 'active' | 'suspended';

export interface Partner {
  id: string;
  name: string;
  contactName: string;
  contactEmail: string;
  status: PartnerStatus;
  allowedLangs: Lang[];
  ratePerMin: number;
  ratePerDay: number;
  ipAllowlist: string[];
  notes: string;
  createdAt: string;
}

export interface ApiToken {
  id: string;
  partnerId: string;
  label: string;
  hash: string;
  prefix: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

/** A token as shown to admins: never includes the hash. */
export type PublicToken = Omit<ApiToken, 'hash'>;

export type PartnerInput = Omit<Partner, 'id' | 'createdAt'>;

const DEFAULTS = { ratePerMin: 60, ratePerDay: 10000 };
const LIMITS = { name: 120, contact: 120, email: 200, notes: 1000, label: 60, rules: 50 };

const TABS = {
  api_partners: [
    'partner_id', 'name', 'contact_name', 'contact_email', 'status', 'allowed_langs',
    'rate_limit_per_min', 'rate_limit_per_day', 'ip_allowlist', 'notes', 'created_at',
  ],
  api_tokens: ['token_id', 'partner_id', 'label', 'token_hash', 'token_prefix', 'created_at', 'expires_at', 'revoked_at'],
} as const;
type Tab = keyof typeof TABS;
type Cells = Record<string, string>;
interface Row {
  rowNumber: number;
  cells: Cells;
}

// ---------- Sheet access ----------

function assertConfigured() {
  if (!SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) {
    throw new PartnerError('Google Sheets is not configured, so partners cannot be stored.', 503);
  }
}

function colLetter(index: number): string {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

async function createTab(tab: Tab) {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { requests: [{ addSheet: { properties: { title: tab } } }] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${tab}!A1`,
    valueInputOption: 'RAW',
    requestBody: { values: [[...TABS[tab]]] },
  });
}

function isMissingTab(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? '');
  return /Unable to parse range/i.test(msg);
}

async function readTab(tab: Tab): Promise<{ headers: string[]; rows: Row[] }> {
  assertConfigured();
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${tab}!A:Z` });
    values = (res.data.values || []) as string[][];
  } catch (err) {
    if (!isMissingTab(err)) throw err;
    await createTab(tab);
    values = [[...TABS[tab]]];
  }
  if (values.length === 0) throw new PartnerError(`The "${tab}" tab has no header row.`, 500);

  const headers = values[0].map(h => String(h).trim().toLowerCase());
  const missing = TABS[tab].filter(h => !headers.includes(h));
  if (missing.length) {
    throw new PartnerError(`The "${tab}" tab is missing columns: ${missing.join(', ')}. Add them to the header row.`, 500);
  }

  const rows: Row[] = [];
  values.slice(1).forEach((row, i) => {
    if (row.every(c => !String(c ?? '').trim())) return;
    const cells: Cells = {};
    headers.forEach((h, c) => {
      cells[h] = String(row[c] ?? '').trim();
    });
    rows.push({ rowNumber: i + 2, cells });
  });
  return { headers, rows };
}

function toRowValues(headers: string[], existing: Cells, updates: Cells): string[] {
  const merged = { ...existing, ...updates };
  return headers.map(h => merged[h] ?? '');
}

async function appendRow(tab: Tab, headers: string[], cells: Cells) {
  await getSheetsClient().spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `${tab}!A:A`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [toRowValues(headers, {}, cells)] },
  });
}

async function updateRow(tab: Tab, headers: string[], row: Row, updates: Cells) {
  const last = colLetter(headers.length - 1);
  await getSheetsClient().spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${tab}!A${row.rowNumber}:${last}${row.rowNumber}`,
    valueInputOption: 'RAW',
    requestBody: { values: [toRowValues(headers, row.cells, updates)] },
  });
}

// ---------- Mapping ----------

function toInt(v: string, fallback: number): number {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function toPartner(c: Cells): Partner {
  const langs = c.allowed_langs.split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(isLang);
  return {
    id: c.partner_id,
    name: c.name,
    contactName: c.contact_name,
    contactEmail: c.contact_email,
    status: c.status.toLowerCase() === 'active' ? 'active' : 'suspended',
    // Blank means "all languages", so a hand-made row without a value isn't locked out
    allowedLangs: langs.length ? langs : LANGUAGES.map(l => l.code),
    ratePerMin: toInt(c.rate_limit_per_min, DEFAULTS.ratePerMin),
    ratePerDay: toInt(c.rate_limit_per_day, DEFAULTS.ratePerDay),
    ipAllowlist: parseAllowlist(c.ip_allowlist),
    notes: c.notes,
    createdAt: c.created_at,
  };
}

function toToken(c: Cells): ApiToken {
  return {
    id: c.token_id,
    partnerId: c.partner_id,
    label: c.label,
    hash: c.token_hash.toLowerCase(),
    prefix: c.token_prefix,
    createdAt: c.created_at,
    expiresAt: c.expires_at || null,
    revokedAt: c.revoked_at || null,
  };
}

function partnerCells(p: PartnerInput): Cells {
  return {
    name: p.name,
    contact_name: p.contactName,
    contact_email: p.contactEmail,
    status: p.status,
    allowed_langs: p.allowedLangs.join(','),
    rate_limit_per_min: String(p.ratePerMin),
    rate_limit_per_day: String(p.ratePerDay),
    ip_allowlist: p.ipAllowlist.join(', '),
    notes: p.notes,
  };
}

export function toPublicToken(t: ApiToken): PublicToken {
  return {
    id: t.id,
    partnerId: t.partnerId,
    label: t.label,
    prefix: t.prefix,
    createdAt: t.createdAt,
    expiresAt: t.expiresAt,
    revokedAt: t.revokedAt,
  };
}

// ---------- Cache used on every API call ----------

interface Snapshot {
  partners: Map<string, Partner>;
  tokens: ApiToken[];
  fetchedAt: number;
}
let snapshot: Snapshot | null = null;
const CACHE_TTL_MS = 60 * 1000;

export function invalidatePartnerCache() {
  snapshot = null;
}

async function loadSnapshot(): Promise<Snapshot> {
  if (snapshot && Date.now() - snapshot.fetchedAt < CACHE_TTL_MS) return snapshot;
  try {
    const [p, t] = await Promise.all([readTab('api_partners'), readTab('api_tokens')]);
    snapshot = {
      partners: new Map(p.rows.filter(r => r.cells.partner_id).map(r => [r.cells.partner_id, toPartner(r.cells)])),
      tokens: t.rows.filter(r => r.cells.token_id && r.cells.token_hash).map(r => toToken(r.cells)),
      fetchedAt: Date.now(),
    };
    return snapshot;
  } catch (err) {
    // A Sheets hiccup shouldn't take every partner offline: serve from the last good copy.
    // With no copy at all we can't authenticate anyone, so the caller must refuse the request.
    if (snapshot) {
      console.error('[partnerApi] Sheets read failed; using cached partner list:', err);
      return snapshot;
    }
    throw new PartnerError('Partner store unavailable.', 503);
  }
}

/** Resolves a token hash to its token and partner, or null if no token matches. */
export async function findTokenByHash(hash: string): Promise<{ token: ApiToken; partner: Partner } | null> {
  const { partners, tokens } = await loadSnapshot();
  // Compare every token in constant time, so response timing doesn't reveal near-matches
  let found: ApiToken | null = null;
  for (const t of tokens) {
    if (hashesEqual(t.hash, hash)) found = t;
  }
  if (!found) return null;
  const partner = partners.get(found.partnerId);
  return partner ? { token: found, partner } : null;
}

// ---------- Admin: validation ----------

function str(v: unknown, max: number, label: string, required = false): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new PartnerError(`${label} is required.`);
  if (s.length > max) throw new PartnerError(`${label} is too long (max ${max} characters).`);
  return s;
}

function positiveInt(v: unknown, label: string, fallback: number, max: number): number {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new PartnerError(`${label} must be a whole number from 1 to ${max}.`);
  return n;
}

export function cleanPartnerInput(body: unknown): PartnerInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const contactEmail = str(b.contactEmail, LIMITS.email, 'Contact email');
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new PartnerError('Contact email does not look like an email address.');
  }

  const langs = Array.isArray(b.allowedLangs) ? b.allowedLangs.filter(isLang) : [];
  if (langs.length === 0) throw new PartnerError('Choose at least one language.');

  const rawRules = Array.isArray(b.ipAllowlist)
    ? b.ipAllowlist.map(r => String(r).trim()).filter(Boolean)
    : parseAllowlist(typeof b.ipAllowlist === 'string' ? b.ipAllowlist : '');
  if (rawRules.length > LIMITS.rules) throw new PartnerError(`At most ${LIMITS.rules} IP rules.`);
  const bad = rawRules.find(r => !isValidRule(r));
  if (bad) throw new PartnerError(`"${bad.slice(0, 50)}" is not a valid IP address or CIDR range.`);

  return {
    name: str(b.name, LIMITS.name, 'Name', true),
    contactName: str(b.contactName, LIMITS.contact, 'Contact name'),
    contactEmail,
    status: b.status === 'suspended' ? 'suspended' : 'active',
    allowedLangs: LANGUAGES.map(l => l.code).filter(c => langs.includes(c)),
    ratePerMin: positiveInt(b.ratePerMin, 'Calls per minute', DEFAULTS.ratePerMin, 10000),
    ratePerDay: positiveInt(b.ratePerDay, 'Calls per day', DEFAULTS.ratePerDay, 10_000_000),
    ipAllowlist: rawRules,
    notes: str(b.notes, LIMITS.notes, 'Notes'),
  };
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}

function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// ---------- Admin: reads and writes (always fresh from the sheet) ----------

export async function listPartners(): Promise<{ partners: Partner[]; tokens: PublicToken[] }> {
  const [p, t] = await Promise.all([readTab('api_partners'), readTab('api_tokens')]);
  return {
    partners: p.rows.filter(r => r.cells.partner_id).map(r => toPartner(r.cells)),
    tokens: t.rows.filter(r => r.cells.token_id).map(r => toPublicToken(toToken(r.cells))),
  };
}

export async function createPartner(input: PartnerInput): Promise<Partner> {
  const { headers, rows } = await readTab('api_partners');
  const id = uniqueId(slugify(input.name) || `partner-${rows.length + 1}`, new Set(rows.map(r => r.cells.partner_id)));
  const createdAt = new Date().toISOString();
  await appendRow('api_partners', headers, { partner_id: id, created_at: createdAt, ...partnerCells(input) });
  invalidatePartnerCache();
  return { id, createdAt, ...input };
}

export async function updatePartner(id: string, input: PartnerInput): Promise<void> {
  const { headers, rows } = await readTab('api_partners');
  const row = rows.find(r => r.cells.partner_id === id);
  if (!row) throw new PartnerError('Partner not found.', 404);
  await updateRow('api_partners', headers, row, partnerCells(input));
  invalidatePartnerCache();
}

/** Creates a token and returns its plaintext. This is the only time the plaintext exists. */
export async function createToken(
  partnerId: string,
  label: string,
  expiresAt: string | null
): Promise<{ token: string; record: PublicToken }> {
  const [p, t] = await Promise.all([readTab('api_partners'), readTab('api_tokens')]);
  if (!p.rows.some(r => r.cells.partner_id === partnerId)) throw new PartnerError('Partner not found.', 404);
  if (expiresAt && !(Date.parse(expiresAt) > Date.now())) throw new PartnerError('Expiry must be in the future.');

  const { token, hash, prefix } = generateToken();
  const record: PublicToken = {
    id: uniqueId(`tok-${prefix.slice(-6).toLowerCase()}`, new Set(t.rows.map(r => r.cells.token_id))),
    partnerId,
    label: str(label, LIMITS.label, 'Label') || 'Default',
    prefix,
    createdAt: new Date().toISOString(),
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    revokedAt: null,
  };
  await appendRow('api_tokens', t.headers, {
    token_id: record.id,
    partner_id: partnerId,
    label: record.label,
    token_hash: hash,
    token_prefix: prefix,
    created_at: record.createdAt,
    expires_at: record.expiresAt ?? '',
    revoked_at: '',
  });
  invalidatePartnerCache();
  return { token, record };
}

async function findTokenRow(tokenId: string) {
  const t = await readTab('api_tokens');
  const row = t.rows.find(r => r.cells.token_id === tokenId);
  if (!row) throw new PartnerError('Token not found.', 404);
  return { headers: t.headers, row };
}

export async function revokeToken(tokenId: string): Promise<void> {
  const { headers, row } = await findTokenRow(tokenId);
  if (row.cells.revoked_at) return;
  await updateRow('api_tokens', headers, row, { revoked_at: new Date().toISOString() });
  invalidatePartnerCache();
}

/**
 * Issues a new token for the same partner and makes the old one expire after a grace period,
 * so the partner can switch over without downtime.
 */
export async function rotateToken(
  tokenId: string,
  graceDays: number
): Promise<{ token: string; record: PublicToken; oldExpiresAt: string }> {
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 90) {
    throw new PartnerError('Grace period must be 0 to 90 days.');
  }
  const { headers, row } = await findTokenRow(tokenId);
  if (row.cells.revoked_at) throw new PartnerError('This token is revoked; create a new one instead.');

  const graceEnd = new Date(Date.now() + graceDays * 86_400_000);
  const currentExpiry = row.cells.expires_at ? new Date(row.cells.expires_at) : null;
  // Never extend an old token's life by rotating it
  const oldExpiresAt = (currentExpiry && currentExpiry < graceEnd ? currentExpiry : graceEnd).toISOString();

  const fresh = await createToken(row.cells.partner_id, `${(row.cells.label || 'Token').slice(0, LIMITS.label - 10)} (rotated)`, null);
  await updateRow('api_tokens', headers, row, { expires_at: oldExpiresAt });
  invalidatePartnerCache();
  return { ...fresh, oldExpiresAt };
}
