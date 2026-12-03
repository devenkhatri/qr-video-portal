import { ApiError, withPartnerAuth } from '@/lib/partnerApi/withPartnerAuth';
import { getChanges } from '@/lib/partnerApi/content';

export const dynamic = 'force-dynamic';

/**
 * What changed since `?since=<ISO time>` (omit it for everything). Language-independent: it lists
 * ids and whether each item is active or removed; partners then refetch the active ones in their
 * languages. Pass the returned `serverTime` as `since` next time.
 */
export const GET = withPartnerAuth(
  '/v1/changes',
  async ({ searchParams }) => {
    const raw = searchParams.get('since');
    let since: Date | null = null;
    if (raw) {
      since = new Date(raw);
      if (Number.isNaN(since.getTime())) {
        throw new ApiError('invalid_request', '"since" must be an ISO 8601 time, e.g. 2026-12-01T00:00:00Z.');
      }
    }
    return getChanges(since);
  },
  { requireLang: false }
);
