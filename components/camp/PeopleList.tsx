import { useState } from 'react';
import type { DeviceCamp, DeviceFollowUp, DevicePerson } from '@/lib/campDevice';
import { followUpOf } from '@/lib/campSync';
import { effective, needsFollowUp, OUTCOME_NAMES, outcomeOf, type FollowUp } from '@/lib/followUp';
import { SEX_NAMES, type Sex } from '@/lib/personFields';
import { day } from './CampList';
import styles from './StaffPanel.module.css';

interface Props {
  camp: DeviceCamp;
  /** The people of this camp: on this device, and any fetched for the screen */
  people: DevicePerson[];
  followUps: DeviceFollowUp[];
  userId: string;
  /** For a camp someone else created, whose list the device does not keep: how fetching it stands */
  fetch?: 'loading' | 'missing';
  hasQuestions: boolean;
  /** Who was searched for: listed first, and marked */
  first?: string;
  onAdd: () => void;
  onOpen: (entry: DevicePerson) => void;
  onFollowUp: (entry: DevicePerson) => void;
  onBack: () => void;
}

/** Where a person stands, and whether they still need following up. */
function standing(recorded: FollowUp, score: number) {
  const f = effective(recorded);
  const needed = needsFollowUp(f, score);
  const outcome = outcomeOf(f, score);
  const pending = needed && outcome === 'pending';
  if (!needed && outcome === 'normal') return { pending, words: 'No follow-up' };
  if (outcome !== 'pending') return { pending, words: `Outcome: ${OUTCOME_NAMES[outcome]}` };
  return { pending, words: needed ? 'Follow-up pending' : 'No follow-up · outcome pending' };
}

export default function PeopleList({
  camp, people, followUps, userId, fetch, hasQuestions, first, onAdd, onOpen, onFollowUp, onBack,
}: Props) {
  const [onlyPending, setOnlyPending] = useState(false);
  // Another person's unsynced entries stay on the device, but are theirs to see and send
  const mine = people.filter(p => p.state === 'synced' || p.savedBy === userId);
  const others = new Map<string, number>();
  for (const p of people) {
    if (!mine.includes(p)) others.set(p.savedByEmail, (others.get(p.savedByEmail) ?? 0) + 1);
  }
  mine.sort((a, b) => Number(b.id === first) - Number(a.id === first) || b.person.screeningDate.localeCompare(a.person.screeningDate) || b.changedAt - a.changedAt);
  const held = camp.state !== 'synced' && !camp.camp.createdAt && mine.some(p => p.state === 'waiting');

  const rows = mine.map(entry => {
    const queued = followUps.find(f => f.id === entry.id && f.savedBy === userId);
    return { entry, queued, ...standing(followUpOf(entry, queued), entry.person.score ?? 0) };
  });
  const pending = rows.filter(r => r.pending);
  const visible = onlyPending ? pending : rows;

  return (
    <>
      <div className={styles.row}>
        <button type="button" className={styles.btn} onClick={onBack}>All camps</button>
        <button type="button" className={styles.primary} onClick={onAdd} disabled={!hasQuestions}>Add person</button>
      </div>
      <h2 className={styles.heading}>{day(camp.camp.date)} · {camp.camp.phc}</h2>
      {!hasQuestions && <p className={styles.off}>Connect to the internet once to load the screening questions.</p>}
      {fetch === 'loading' && <p className={styles.meta}>Fetching the list…</p>}
      {fetch === 'missing' && (
        <p className={styles.off}>The full list of this camp needs internet. Only entries still waiting on this device are listed.</p>
      )}
      {held && <p className={styles.off}>These people are sent after the camp itself is saved on the server.</p>}
      {[...others].map(([email, count]) => (
        <p key={email} className={styles.off}>
          {count === 1 ? '1 entry' : `${count} entries`} saved by {email} {count === 1 ? 'is' : 'are'} waiting for them to sign in.
        </p>
      ))}
      {mine.length > 0 && (
        <div className={styles.row} role="group" aria-label="Which people to list">
          <button type="button" className={styles.choice} aria-pressed={!onlyPending} onClick={() => setOnlyPending(false)}>All</button>
          <button type="button" className={styles.choice} aria-pressed={onlyPending} onClick={() => setOnlyPending(true)}>
            {`Needs follow-up (${pending.length})`}
          </button>
        </div>
      )}
      {visible.length === 0 ? fetch !== 'loading' && (
        <p className={styles.meta}>{onlyPending ? 'Nobody here is waiting for follow-up.' : 'No people here yet.'}</p>
      ) : (
        <ul className={styles.list}>
          {visible.map(({ entry, queued, words }) => (
            <li key={entry.id} className={entry.id === first ? `${styles.person} ${styles.found}` : styles.person}>
              <div className={styles.who}>
                <p className={styles.name}>
                  <strong>{entry.person.name}</strong>
                  {(entry.state === 'waiting' || queued?.state === 'waiting') && <span className={styles.off}>Waiting</span>}
                </p>
                <p className={styles.meta}>
                  {entry.person.age} · {SEX_NAMES[entry.person.sex as Sex]} · {entry.person.mobile} · Score {entry.person.score ?? '—'}
                </p>
                <p className={styles.meta}>
                  {words}
                  {entry.person.checkScore && <span className={styles.off}> Check score</span>}
                </p>
                {entry.state === 'refused' && <p className={styles.error}>Refused: {entry.reason}</p>}
                {queued?.state === 'refused' && <p className={styles.error}>Follow-up refused: {queued.reason}</p>}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={() => onFollowUp(entry)}>Follow-up</button>
                <button type="button" className={styles.btn} onClick={() => onOpen(entry)}>Edit</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
