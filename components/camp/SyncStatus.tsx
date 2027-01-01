import Link from 'next/link';
import panel from './StaffPanel.module.css';
import styles from './SyncStatus.module.css';

export interface SyncStatusProps {
  online: boolean;
  syncing: boolean;
  waiting: number;
  refused: number;
  lastSyncAt: number | null;
  signInNeeded: boolean;
  onSync: () => void;
}

const when = (time: number) =>
  new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Always on screen, so nobody leaves a camp believing an entry has been sent when it has not. */
export default function SyncStatus({ online, syncing, waiting, refused, lastSyncAt, signInNeeded, onSync }: SyncStatusProps) {
  return (
    <div className={styles.status} role="status">
      <strong className={online ? panel.on : panel.off}>{online ? 'Online' : 'Offline'}</strong>
      {waiting > 0 && <span className={panel.off}>{waiting} waiting to sync</span>}
      {refused > 0 && <span className={panel.error}>{refused} refused</span>}
      {waiting === 0 && refused === 0 && <span>Everything synced</span>}
      <span className={panel.meta}>{lastSyncAt ? `Last sync ${when(lastSyncAt)}` : 'Not synced yet'}</span>
      {signInNeeded && <Link href="/admin/login">Sign in to sync</Link>}
      {/* Enabled when offline too: a weak signal can look like none, and pressing this is how to find out */}
      <button type="button" className={panel.btn} onClick={onSync} disabled={syncing}>
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  );
}
