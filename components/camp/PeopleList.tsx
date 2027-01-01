import type { DeviceCamp, DevicePerson } from '@/lib/campDevice';
import { SEX_NAMES, type Sex } from '@/lib/personFields';
import { day } from './CampList';
import styles from './StaffPanel.module.css';

interface Props {
  camp: DeviceCamp;
  /** The people of this camp on this device */
  people: DevicePerson[];
  userId: string;
  /** The signed-in person created this camp, so the device keeps its whole list */
  own: boolean;
  hasQuestions: boolean;
  onAdd: () => void;
  onOpen: (entry: DevicePerson) => void;
  onBack: () => void;
}

export default function PeopleList({ camp, people, userId, own, hasQuestions, onAdd, onOpen, onBack }: Props) {
  // Another person's unsynced entries stay on the device, but are theirs to see and send
  const mine = people.filter(p => p.state === 'synced' || p.savedBy === userId);
  const others = new Map<string, number>();
  for (const p of people) {
    if (!mine.includes(p)) others.set(p.savedByEmail, (others.get(p.savedByEmail) ?? 0) + 1);
  }
  mine.sort((a, b) => b.person.screeningDate.localeCompare(a.person.screeningDate) || b.changedAt - a.changedAt);
  const held = camp.state !== 'synced' && !camp.camp.createdAt && mine.some(p => p.state === 'waiting');

  return (
    <>
      <div className={styles.row}>
        <button type="button" className={styles.btn} onClick={onBack}>All camps</button>
        <button type="button" className={styles.primary} onClick={onAdd} disabled={!hasQuestions}>Add person</button>
      </div>
      <h2 className={styles.heading}>{day(camp.camp.date)} · {camp.camp.phc}</h2>
      {!hasQuestions && <p className={styles.off}>Connect to the internet once to load the screening questions.</p>}
      {!own && <p className={styles.meta}>Only entries still waiting on this device are listed for a camp someone else created.</p>}
      {held && <p className={styles.off}>These people are sent after the camp itself is saved on the server.</p>}
      {[...others].map(([email, count]) => (
        <p key={email} className={styles.off}>
          {count === 1 ? '1 entry' : `${count} entries`} saved by {email} {count === 1 ? 'is' : 'are'} waiting for them to sign in.
        </p>
      ))}
      {mine.length === 0 ? (
        <p className={styles.meta}>No people here yet.</p>
      ) : (
        <ul className={styles.list}>
          {mine.map(entry => (
            <li key={entry.id} className={styles.person}>
              <div className={styles.who}>
                <p className={styles.name}>
                  <strong>{entry.person.name}</strong>
                  {entry.state === 'waiting' && <span className={styles.off}>Waiting</span>}
                </p>
                <p className={styles.meta}>
                  {entry.person.age} · {SEX_NAMES[entry.person.sex as Sex]} · {entry.person.mobile} · Score {entry.person.score ?? '—'}
                </p>
                {entry.state === 'refused' && <p className={styles.error}>Refused: {entry.reason}</p>}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={() => onOpen(entry)}>Edit</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
