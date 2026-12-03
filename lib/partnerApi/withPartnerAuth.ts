import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { LANGUAGES, isLang, type Lang } from '@/lib/languages';
import { hitRateLimit, logApiCall, type RateCount } from '@/lib/apiLog';
import { clientIp, ipAllowed } from './ip';
import { hashToken, parseBearer } from './tokens';
import { findTokenByHash, PartnerError, type ApiToken, type Partner } from './partners';

export type ApiErrorCode =
  | 'unauthorized'
  | 'token_expired'
  | 'partner_suspended'
  | 'ip_not_allowed'
  | 'lang_not_allowed'
  | 'invalid_request'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'internal';

const STATUS: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  token_expired: 401,
  partner_suspended: 403,
  ip_not_allowed: 403,
  lang_not_allowed: 403,
  invalid_request: 400,
  not_found: 404,
  rate_limited: 429,
  unavailable: 503,
  internal: 500,
};

/** Throw from a handler to send a structured error response. */
export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string) {
    super(message);
  }
}

export interface PartnerContext {
  partner: Partner;
  token: ApiToken;
  /** Set when the endpoint requires `?lang=`; already checked against the partner's languages. */
  lang: Lang;
  params: Record<string, string>;
  searchParams: URLSearchParams;
}

type Handler = (ctx: PartnerContext) => Promise<unknown>;

// ---------- Rate-limit decision when the counter store is down ----------

export type RateDecision = 'allow' | 'deny';

/**
 * Called when Supabase can't count a call (not configured, or the RPC failed).
 *
 * TODO(you): decide what an outage of the rate-limit store means for partners.
 *  - 'allow' (fail open): partners keep working during a Supabase outage, but nothing stops a
 *    runaway client; Sheets and the Vercel function absorb the load.
 *  - 'deny' (fail closed): the limit is always enforced, but a Supabase outage takes the whole
 *    partner API down with it, even though the content itself (Sheets) is fine.
 *  - Something in between, e.g. allow but keep a rough per-instance in-memory count, or allow only
 *    partners whose limits are high (trusted) and deny the rest.
 * Local development without Supabase also lands here on every call.
 */
export function onRateStoreDown(partner: Partner): RateDecision {
  void partner;
  return 'allow'; // placeholder until decided; see TODO above
}

// ---------- Wrapper ----------

const LOG_WAIT_MS = 1500;

/** Resolves when `p` settles or after `ms`, whichever comes first. Never rejects. */
function withTimeout(p: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.then(() => undefined),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function errorBody(code: ApiErrorCode, message: string, requestId: string) {
  return { error: { code, message }, requestId };
}

/**
 * Wraps a /api/v1 route handler with token auth, access checks, rate limiting and call logging.
 * `endpoint` is the route template used to group calls in the dashboard, e.g. "/v1/chapters/:id".
 */
export function withPartnerAuth(endpoint: string, handler: Handler, opts: { requireLang?: boolean } = {}) {
  const requireLang = opts.requireLang ?? true;

  return async (req: NextRequest, route: { params?: Record<string, string> } = {}) => {
    const started = performance.now();
    const requestId = randomUUID();
    const ip = clientIp(req.headers);
    const langParam = req.nextUrl.searchParams.get('lang');
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Request-Id': requestId });

    let partner: Partner | null = null;
    let token: ApiToken | null = null;
    let status = 200;
    let errorCode: ApiErrorCode | null = null;
    let body: unknown;

    try {
      const plaintext = parseBearer(req.headers.get('authorization'));
      if (!plaintext) throw new ApiError('unauthorized', 'Missing or invalid API token.');

      let match;
      try {
        match = await findTokenByHash(hashToken(plaintext));
      } catch (err) {
        if (err instanceof PartnerError && err.status === 503) {
          throw new ApiError('unavailable', 'The API is temporarily unavailable. Please retry shortly.');
        }
        throw err;
      }
      // Same message for unknown and revoked tokens, so callers can't probe which tokens exist
      if (!match || match.token.revokedAt) throw new ApiError('unauthorized', 'Missing or invalid API token.');
      ({ partner, token } = match);

      if (token.expiresAt && Date.parse(token.expiresAt) <= Date.now()) {
        throw new ApiError('token_expired', 'This API token has expired. Ask for a new one.');
      }
      if (partner.status !== 'active') throw new ApiError('partner_suspended', 'API access for this account is suspended.');
      if (!ipAllowed(ip, partner.ipAllowlist)) throw new ApiError('ip_not_allowed', 'Calls from this IP address are not allowed.');

      let lang = LANGUAGES[0].code as Lang;
      if (requireLang) {
        if (!isLang(langParam)) {
          throw new ApiError('invalid_request', `Query parameter "lang" is required: one of ${LANGUAGES.map(l => l.code).join(', ')}.`);
        }
        if (!partner.allowedLangs.includes(langParam)) {
          throw new ApiError('lang_not_allowed', `Your account does not have access to language "${langParam}".`);
        }
        lang = langParam;
      }

      const rate: RateCount | null = await hitRateLimit(partner.id);
      if (rate) {
        const overMin = rate.minCount > partner.ratePerMin;
        const overDay = rate.dayCount > partner.ratePerDay;
        headers.set('X-RateLimit-Limit', String(partner.ratePerMin));
        headers.set('X-RateLimit-Remaining', String(Math.max(0, partner.ratePerMin - rate.minCount)));
        headers.set('X-RateLimit-Reset', String(Math.ceil(rate.minReset.getTime() / 1000)));
        if (overMin || overDay) {
          const reset = overDay ? rate.dayReset : rate.minReset;
          headers.set('Retry-After', String(Math.max(1, Math.ceil((reset.getTime() - Date.now()) / 1000))));
          throw new ApiError('rate_limited', overDay ? 'Daily call limit reached.' : 'Too many calls per minute.');
        }
      } else if (onRateStoreDown(partner) === 'deny') {
        headers.set('Retry-After', '30');
        throw new ApiError('unavailable', 'The API is temporarily unavailable. Please retry shortly.');
      }

      body = await handler({
        partner,
        token,
        lang,
        params: route.params ?? {},
        searchParams: req.nextUrl.searchParams,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        errorCode = err.code;
        body = errorBody(err.code, err.message, requestId);
      } else {
        console.error(`[partnerApi] ${endpoint} failed (${requestId}):`, err);
        errorCode = 'internal';
        body = errorBody('internal', 'Something went wrong. Quote the requestId if you contact us.', requestId);
      }
      status = STATUS[errorCode];
    }

    const json = JSON.stringify(body);
    headers.set('Content-Type', 'application/json; charset=utf-8');

    // Logged before responding (not in the background) so no host can freeze the function mid-write
    // and lose the row. Capped so a slow Supabase can't hold up partners: past the cap the response
    // goes out and the write carries on, which still completes on a long-running Node server.
    await withTimeout(
      logApiCall({
        requestId,
        partnerId: partner?.id ?? null,
        tokenId: token?.id ?? null,
        method: req.method,
        path: req.nextUrl.pathname + req.nextUrl.search,
        endpoint,
        lang: isLang(langParam) ? langParam : null,
        status,
        latencyMs: performance.now() - started,
        ip,
        userAgent: req.headers.get('user-agent'),
        errorCode,
        bytes: Buffer.byteLength(json),
      }).catch(err => console.error('[partnerApi] log failed:', err)),
      LOG_WAIT_MS
    );

    return new NextResponse(json, { status, headers });
  };
}
