import type { DeviceCamp, DeviceFollowUp, DevicePerson } from '@/lib/campDevice';
import styles from './StaffPanel.module.css';

interface Left {
  people: DevicePerson[];
  followUps: DeviceFollowUp[];
}

/**
 * Their refused entries whose camp has left the device, as when they are taken off it: they have no
 * people list to be shown in.
 */
export function strandedOf(camps: DeviceCamp[], people: DevicePerson[], followUps: DeviceFollowUp[], userId: string): Left {
  const here = new Set(camps.map(c => c.id));
  const left = (state: string, savedBy: string, campId: string) => state === 'refused' && savedBy === userId && !here.has(campId);
  return {
    people: people.filter(p => left(p.state, p.savedBy, p.person.campId)),
    followUps: followUps.filter(f => left(f.state, f.savedBy, f.campId)),
  };
}

export default function Stranded({ people, followUps }: Left) {
  if (!people.length && !followUps.length) return null;
  const followUpCount = followUps.length === 1 ? '1 follow-up' : `${followUps.length} follow-ups`;
  return (
    <div className={styles.card}>
      <h2 className={styles.heading}>Refused, and no longer in your camps</h2>
      <p className={styles.meta}>
        These are kept on this device but were not saved. Ask a manager to assign the camp to you again, then open each
        one in it and save.
      </p>
      <ul className={styles.list}>
        {people.map(({ id, person, reason }) => (
          <li key={id}>
            <strong>{person.name}</strong>{' '}
            <span className={styles.meta}>{person.mobile} · screened {person.screeningDate}</span>
            <p className={styles.error}>Refused: {reason}</p>
          </li>
        ))}
      </ul>
      {followUps.length > 0 && <p className={styles.error}>{followUpCount} refused: {followUps[0].reason}</p>}
    </div>
  );
}
