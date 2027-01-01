import type { DeviceCamp } from '@/lib/campDevice';
import type { CampType } from '@/lib/campFields';
import styles from './StaffPanel.module.css';

export const CAMP_TYPE_NAMES: Record<CampType, string> = { women: 'Women', men: 'Men', all: 'All' };

export const day = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  camps: DeviceCamp[];
  userId: string;
  onOpen: (entry: DeviceCamp) => void;
  onPeople: (entry: DeviceCamp) => void;
}

export default function CampList({ camps, userId, onOpen, onPeople }: Props) {
  // Another person's unsynced entries stay on the device, but are theirs to see and send
  const mine = camps.filter(c => c.state === 'synced' || c.savedBy === userId);
  const others = new Map<string, number>();
  for (const c of camps) {
    if (!mine.includes(c)) others.set(c.savedByEmail, (others.get(c.savedByEmail) ?? 0) + 1);
  }
  mine.sort((a, b) => b.camp.date.localeCompare(a.camp.date) || b.changedAt - a.changedAt);

  return (
    <>
      {[...others].map(([email, count]) => (
        <p key={email} className={styles.off}>
          {count === 1 ? '1 entry' : `${count} entries`} saved by {email} {count === 1 ? 'is' : 'are'} waiting for them to sign in.
        </p>
      ))}
      {mine.length === 0 ? (
        <p className={styles.meta}>No camps yet.</p>
      ) : (
        <ul className={styles.list}>
          {mine.map(entry => (
            <li key={entry.id} className={styles.person}>
              <div className={styles.who}>
                <p className={styles.name}>
                  <strong>{day(entry.camp.date)} · {entry.camp.phc}</strong>
                  {entry.state === 'waiting' && <span className={styles.off}>Waiting</span>}
                </p>
                <p className={styles.meta}>
                  {[entry.camp.village, entry.camp.taluka, entry.camp.district].filter(Boolean).join(', ')} · {CAMP_TYPE_NAMES[entry.camp.campType]}
                </p>
                {entry.state === 'refused' && <p className={styles.error}>Refused: {entry.reason}</p>}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={() => onPeople(entry)}>People</button>
                <button type="button" className={styles.btn} onClick={() => onOpen(entry)}>Edit</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
