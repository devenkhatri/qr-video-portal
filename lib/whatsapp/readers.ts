/** Who may receive WhatsApp content: accepted consents that are not opted out (DRNT-37). Server only. */
import { LANGUAGES, type Lang } from '../languages';
import { normalizeMobile } from '../mobile';
import { USER_TYPES } from '../registrationStrings';
import type { UserType } from './plan';
import { listConsents, listOptOuts, readRegistrations, type ConsentRow } from './store';

export interface Reader {
  mobile: string;
  userId: string;
  userType: UserType;
  lang: Lang;
}

const COL_MOBILE = 4;
const COL_USER_TYPE = 9;

/** The type from the user's registration, or from the latest one with their mobile number. */
function userTypeOf(rows: string[][], consent: ConsentRow): UserType {
  const sameMobile = rows.filter((r, i) => i > 0 && normalizeMobile(r[COL_MOBILE]) === consent.registeredMobile);
  const row = sameMobile.find(r => r[0] === consent.userId) ?? sameMobile[sameMobile.length - 1];
  const type = row?.[COL_USER_TYPE] as UserType;
  // "Other: something", and anything unknown, is Other
  return USER_TYPES.includes(type) ? type : 'Other';
}

/** One reader per number. When several users share a number, its newest consent counts. */
export async function listReaders(): Promise<Reader[]> {
  const [consents, stopped, registrations] = await Promise.all([listConsents(), listOptOuts(), readRegistrations()]);
  const newest = new Map<string, ConsentRow>();
  for (const c of consents) {
    if (c.status !== 'accepted' || stopped.has(c.consentMobile)) continue;
    const seen = newest.get(c.consentMobile);
    if (!seen || c.updatedAt > seen.updatedAt) newest.set(c.consentMobile, c);
  }
  return [...newest.values()].map(c => ({
    mobile: c.consentMobile,
    userId: c.userId,
    userType: userTypeOf(registrations, c),
    lang: LANGUAGES.find(l => l.code === c.language)?.code ?? 'en',
  }));
}
