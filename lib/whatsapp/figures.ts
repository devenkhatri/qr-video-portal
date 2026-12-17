/** The four figures at the top of each WhatsApp tab in Admin. Pure, and no server imports: it runs in the browser. */
import type { BroadcastChoices } from './broadcast';
import type { ConsentStats } from './consentStats';
import type { PlanScreen } from './plan';
import type { Frequency } from './planKeys';

export interface Figure {
  label: string;
  value: string;
  note: string;
  /** The card's accent colour. */
  tone: string;
}

export const LANGUAGE_LABEL: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };
export const FREQUENCY_LABEL: Record<Frequency, string> = { weekly: 'Every week', fortnightly: 'Every two weeks', monthly: 'Every month' };

const GREEN = '#2ECC71';
const AMBER = '#F39C12';
const RED = '#E74C3C';
const BLUE = '#4F9CF9';

const n = (value: number) => value.toLocaleString('en-IN');
const languageName = (code: string) => LANGUAGE_LABEL[code] ?? code;

export function consentFigures(stats: ConsentStats): Figure[] {
  const [top] = stats.languages;
  return [
    { label: 'Accepted', value: n(stats.accepted), note: `${stats.acceptedPercent}% of ${n(stats.total)} users`, tone: GREEN },
    { label: 'Awaiting reply', value: n(stats.awaiting), note: 'Asked, not answered yet', tone: AMBER },
    { label: 'Stopped', value: n(stats.stopped), note: 'Opted out with STOP', tone: RED },
    {
      label: 'Top language',
      value: top ? languageName(top.lang) : '—',
      note: top ? stats.languages.map(l => `${languageName(l.lang)} ${l.count}`).join(' · ') : 'No one has chosen yet',
      tone: BLUE,
    },
  ];
}

/** For the user type being looked at. A point hidden since it was chosen is not counted. */
export function planFigures(screen: Pick<PlanScreen, 'chapters' | 'plans'>, userType: string): Figure[] {
  const visible = new Set(screen.chapters.flatMap(c => c.points.map(p => p.id)));
  const chosen = (type: string) => (screen.plans[type as keyof PlanScreen['plans']]?.pointIds ?? []).filter(id => visible.has(id));
  const mine = new Set(chosen(userType));
  const plan = screen.plans[userType as keyof PlanScreen['plans']];
  const types = Object.keys(screen.plans);
  return [
    { label: 'Points in this plan', value: n(mine.size), note: userType, tone: BLUE },
    { label: 'Sent', value: plan ? FREQUENCY_LABEL[plan.frequency] : '—', note: userType, tone: GREEN },
    {
      label: 'Chapters covered',
      value: `${screen.chapters.filter(c => c.points.some(p => mine.has(p.id))).length} of ${screen.chapters.length}`,
      note: 'Chapters with a chosen point',
      tone: AMBER,
    },
    { label: 'Types with a plan', value: `${types.filter(t => chosen(t).length).length} of ${types.length}`, note: 'User types with points chosen', tone: '#9B59B6' },
  ];
}

export function broadcastFigures(types: BroadcastChoices[], selected: string): Figure[] {
  const largest = types.reduce<BroadcastChoices | undefined>((a, t) => (t.readers > (a?.readers ?? 0) ? t : a), undefined);
  const picked = types.find(t => t.userType === selected);
  return [
    { label: 'Readers reachable', value: n(types.reduce((sum, t) => sum + t.readers, 0)), note: 'Across all user types', tone: GREEN },
    { label: 'Largest audience', value: largest ? n(largest.readers) : '—', note: largest ? largest.userType : 'No readers yet', tone: BLUE },
    { label: 'Audiences with readers', value: `${types.filter(t => t.readers > 0).length} of ${types.length}`, note: 'User types you can send to', tone: AMBER },
    { label: 'Points to choose from', value: n(picked?.points.length ?? 0), note: picked?.userType ?? 'No user type', tone: '#9B59B6' },
  ];
}

export interface SendStats {
  days: number;
  sent: number;
  failed: number;
  /** Claimed, with no outcome recorded. */
  unknown: number;
  /** Distinct numbers that were sent something. */
  readers: number;
}

export function sendFigures(s: SendStats): Figure[] {
  const window = `Last ${s.days} days`;
  const attempted = s.sent + s.failed;
  return [
    { label: 'Sent', value: n(s.sent), note: window, tone: GREEN },
    { label: 'Failed', value: n(s.failed), note: s.unknown ? `${window} · ${n(s.unknown)} with no outcome` : window, tone: RED },
    { label: 'Readers reached', value: n(s.readers), note: 'Sent at least one message', tone: BLUE },
    { label: 'Delivery rate', value: attempted ? `${Math.round((s.sent / attempted) * 100)}%` : '—', note: 'Sent out of sent and failed', tone: AMBER },
  ];
}
