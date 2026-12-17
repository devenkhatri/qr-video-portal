/** Each registered user's WhatsApp consent, for the admin screen (DRNT-36). Read-only. Server only. */
import { createHash } from 'node:crypto';
import { isDemoMode } from '../guideAdmin';
import { normalizeMobile } from '../mobile';
import { maskMobile, userTypeGroup } from '../userAnalytics';
import { isVerified, listConsents, listOptOuts, readRegistrations, type ConsentRow, type ConsentStatus } from './store';

export type ListStatus = ConsentStatus | 'not_asked' | 'verified_sheet' | 'unknown';

export interface ConsentSummary {
  /** Identifies one person: a user id alone is shared by everyone who registered on the same device. */
  key: string;
  userId: string;
  name: string;
  userType: string;
  maskedMobile: string;
  status: ListStatus;
  acceptedAt: string;
  /** The language the person chose in the chat; empty until they have accepted. */
  language: string;
}

/** Full numbers and the consent text, only sent for the one user an admin opens. */
export interface ConsentDetail extends ConsentSummary {
  registeredMobile: string;
  consentMobile: string;
  consentText: string;
  sentAt: string;
}

const KNOWN: readonly string[] = ['send_failed', 'sent', 'awaiting_number', 'accepted', 'stopped', 'invalid'] satisfies ConsentStatus[];

/** When the Sheet disagrees with itself: STOP wins, then the consent record, then a hand-typed Yes. */
export function consentStatusOf(row: ConsentRow | undefined, optedOut: boolean, verifiedInSheet: boolean): ListStatus {
  if (optedOut) return 'stopped';
  if (row) return KNOWN.includes(row.status) ? row.status : 'unknown';
  return verifiedInSheet ? 'verified_sheet' : 'not_asked';
}

const personKey = (userId: string, mobile: string) =>
  createHash('sha256').update(`${userId}|${mobile}`).digest('hex').slice(0, 16);

/** One entry per mobile number, newest registration first. */
export async function loadConsentList(): Promise<ConsentDetail[]> {
  if (isDemoMode()) return [];
  const [registrations, consents, optOuts] = await Promise.all([readRegistrations(), listConsents(), listOptOuts()]);

  // The latest row describes the person, but an answer may sit under an older user id
  const people = new Map<string, { latest: string[]; ids: string[] }>();
  for (const r of registrations) {
    if (!r[0] || r[0] === 'user_id') continue;
    const key = normalizeMobile(r[4]) || r[0];
    people.set(key, { latest: r, ids: [...(people.get(key)?.ids ?? []), r[0]] });
  }

  const newestFirst = [...consents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...people.values()]
    .sort((a, b) => String(b.latest[10] ?? '').localeCompare(String(a.latest[10] ?? '')))
    .map(({ latest, ids }) => {
      const mobile = normalizeMobile(latest[4]);
      const row = newestFirst.find(c => ids.includes(c.userId) && c.registeredMobile === mobile);
      const verified = ids.some(id => isVerified(registrations, id, mobile));
      const consentMobile = row?.consentMobile ?? '';
      return {
        key: personKey(latest[0], mobile),
        userId: latest[0],
        name: latest[1] ?? '',
        userType: userTypeGroup(latest[9] ?? ''),
        maskedMobile: maskMobile(mobile),
        status: consentStatusOf(row, optOuts.has(consentMobile || mobile), verified),
        acceptedAt: row?.acceptedAt ?? '',
        registeredMobile: mobile,
        consentMobile,
        consentText: row?.consentText ?? '',
        sentAt: row?.sentAt ?? '',
        language: row?.language ?? '',
      };
    });
}
