/** The four figures above the admin consent list. No server imports: it runs in the browser. */
import type { ListStatus } from './consentList';

const LANGUAGES = ['en', 'hi', 'gu'] as const;

export interface ConsentStats {
  total: number;
  accepted: number;
  /** Of everyone listed, rounded. */
  acceptedPercent: number;
  /** Asked, and no answer yet: waiting for a tap, or for a new number. */
  awaiting: number;
  stopped: number;
  /** Languages of those who accepted, most chosen first. */
  languages: { lang: (typeof LANGUAGES)[number]; count: number }[];
}

export function consentStats(people: { status: ListStatus; language: string }[]): ConsentStats {
  const accepted = people.filter(p => p.status === 'accepted');
  const languages = LANGUAGES.map(lang => ({ lang, count: accepted.filter(p => p.language === lang).length }))
    .filter(l => l.count > 0)
    // A tie keeps the order above, which is the order of the buttons
    .sort((a, b) => b.count - a.count);
  return {
    total: people.length,
    accepted: accepted.length,
    acceptedPercent: people.length ? Math.round((accepted.length / people.length) * 100) : 0,
    awaiting: people.filter(p => p.status === 'sent' || p.status === 'awaiting_number').length,
    stopped: people.filter(p => p.status === 'stopped').length,
    languages,
  };
}
