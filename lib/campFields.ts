/**
 * What a camp holds, and the checks on it. The device runs the same checks as the server, so an entry
 * saved offline is not refused later for something the person could have fixed on the spot.
 * No server imports: this is part of the browser bundle.
 */
export const CAMP_TYPES = ['women', 'men', 'all'] as const;
export type CampType = (typeof CAMP_TYPES)[number];

/** The most people one search answers with */
export const SEARCH_LIMIT = 50;

export interface CampFields {
  /** Made on the device, so sending the same camp twice writes one row */
  id: string;
  date: string;
  country: string;
  state: string;
  district: string;
  taluka: string;
  phc: string;
  village: string;
  campType: CampType;
  organiser: string;
  supporter: string;
}

export interface Camp extends CampFields {
  createdBy: string;
  /** Camp creators a manager or super admin has also given this camp to, by staff id */
  assignedTo?: string[];
  createdAt: string;
  updatedAt: string;
}

/** Text fields: how they are named in messages, whether they are required, and their longest length. */
const TEXT = {
  country: ['country', true, 60],
  state: ['state', true, 60],
  district: ['district', true, 60],
  taluka: ['taluka', true, 60],
  phc: ['PHC', true, 60],
  village: ['village', false, 60],
  organiser: ['organiser', false, 100],
  supporter: ['supporter', false, 100],
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // 30 February parses, as 2 March
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function cleanCamp(input: unknown): { camp: CampFields } | { error: string } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const id = clean(raw.id);
  if (!UUID.test(id)) return { error: 'This camp has no valid id.' };
  const date = clean(raw.date);
  if (!isDate(date)) return { error: 'Enter a valid date.' };

  const text = {} as Record<keyof typeof TEXT, string>;
  for (const [field, [name, required, limit]] of Object.entries(TEXT)) {
    const value = clean(raw[field]);
    if (required && !value) return { error: `Enter the ${name}.` };
    if (value.length > limit) return { error: `Keep the ${name} to ${limit} characters.` };
    text[field as keyof typeof TEXT] = value;
  }

  const campType = raw.campType as CampType;
  if (!CAMP_TYPES.includes(campType)) return { error: 'Choose a camp type.' };
  return { camp: { id, date, campType, ...text } };
}

/** The day where the device is. `toISOString` would give the previous day until 5:30 am in India. */
export function localDate(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function newCamp(now: Date, district: string | null): CampFields {
  return {
    id: crypto.randomUUID(),
    date: localDate(now),
    country: 'India',
    state: 'Gujarat',
    district: district ?? '',
    taluka: '',
    phc: '',
    village: '',
    campType: 'all',
    organiser: '',
    supporter: '',
  };
}

/** Whether this is one of their own camps: they created it, or it was assigned to them. */
export const worksOn = (camp: { createdBy?: string; assignedTo?: string[] }, userId: string): boolean =>
  camp.createdBy === userId || Boolean(camp.assignedTo?.includes(userId));
