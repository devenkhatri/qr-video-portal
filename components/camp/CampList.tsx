import Link from 'next/link';
import type { DeviceCamp } from '@/lib/campDevice';
import { worksOn, type CampType } from '@/lib/campFields';
import { filterCamps, type PlaceChoice } from '@/lib/campReport';
import type { Role } from '@/lib/staffAuth';
import styles from './StaffPanel.module.css';

export const CAMP_TYPE_NAMES: Record<CampType, string> = { women: 'Women', men: 'Men', all: 'All' };

export const day = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  camps: DeviceCamp[];
  userId: string;
  onOpen: (entry: DeviceCamp) => void;
  onPeople: (entry: DeviceCamp) => void;
  /** The places chosen above the list */
  choice?: PlaceChoice;
  /** Reports are made on the server, and camps are assigned there */
  online?: boolean;
  role?: Role;
  onAssign?: (entry: DeviceCamp) => void;
}

export default function CampList({ camps, userId, onOpen, onPeople, choice, online, role, onAssign }: Props) {
  // Another person's unsynced entries stay on the device, but are theirs to see and send
  const mine = camps.filter(c => c.state === 'synced' || c.savedBy === userId);
  const others = new Map<string, number>();
  for (const c of camps) {
    if (!mine.includes(c)) others.set(c.savedByEmail, (others.get(c.savedByEmail) ?? 0) + 1);
  }
  const shown = choice ? filterCamps(mine, choice) : mine;
  shown.sort((a, b) => b.camp.date.localeCompare(a.camp.date) || b.changedAt - a.changedAt);

  // A camp creator changes the details of their own camps only, not of one assigned to them
  const mayEdit = ({ camp }: DeviceCamp) => role !== 'camp_creator' || !camp.createdBy || camp.createdBy === userId;
  const mayAssign = online && (role === 'manager' || role === 'super_admin');
  const shared = ({ camp }: DeviceCamp) => {
    if (camp.createdBy !== userId && worksOn(camp, userId)) return 'Shared with you';
    const count = camp.assignedTo?.length ?? 0;
    return count ? `Shared with ${count === 1 ? '1 camp creator' : `${count} camp creators`}` : '';
  };

  return (
    <>
      {[...others].map(([email, count]) => (
        <p key={email} className={styles.off}>
          {count === 1 ? '1 entry' : `${count} entries`} saved by {email} {count === 1 ? 'is' : 'are'} waiting for them to sign in.
        </p>
      ))}
      {shown.length === 0 ? (
        <p className={styles.meta}>{mine.length ? 'No camps in the chosen place.' : 'No camps yet.'}</p>
      ) : (
        <ul className={styles.list}>
          {shown.map(entry => (
            <li key={entry.id} className={styles.person}>
              <div className={styles.who}>
                <p className={styles.name}>
                  <strong>{day(entry.camp.date)} · {entry.camp.phc}</strong>
                  {entry.state === 'waiting' && <span className={styles.off}>Waiting</span>}
                </p>
                <p className={styles.meta}>
                  {[entry.camp.village, entry.camp.taluka, entry.camp.district].filter(Boolean).join(', ')} · {CAMP_TYPE_NAMES[entry.camp.campType]}
                </p>
                {shared(entry) && <p className={styles.meta}>{shared(entry)}</p>}
                {entry.state === 'refused' && <p className={styles.error}>Refused: {entry.reason}</p>}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={() => onPeople(entry)}>People</button>
                {mayEdit(entry) && <button type="button" className={styles.btn} onClick={() => onOpen(entry)}>Edit</button>}
                {mayAssign && entry.camp.createdAt && (
                  <button type="button" className={styles.btn} onClick={() => onAssign?.(entry)}>Assign</button>
                )}
                {online && entry.camp.createdAt && (
                  <Link href={`/camp/reports?camp=${entry.id}`} className={styles.btn}>Report</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
