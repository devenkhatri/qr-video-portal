import Link from 'next/link';
import panel from './StaffPanel.module.css';
import styles from './SyncStatus.module.css';

export interface SyncStatusProps {
  online: boolean;
  syncing: boolean;
  /** The last attempt failed, and another is coming */
  failed: boolean;
  waiting: number;
  refused: number;
  lastSyncAt: number | null;
  signInNeeded: boolean;
  /** The page is stored and the questions are here */
  ready: boolean;
  onSync: () => void;
}

const when = (time: number) =>
  new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Always on screen, so nobody leaves a camp believing an entry has been sent when it has not. */
export default function SyncStatus({ online, syncing, failed, waiting, refused, lastSyncAt, signInNeeded, ready, onSync }: SyncStatusProps) {
  return (
    <div className={styles.status} role="status">
      <strong className={online ? panel.on : panel.off}>{online ? 'Online' : 'Offline'}</strong>
      {waiting > 0 && <span className={panel.off}>{waiting} waiting to sync</span>}
      {refused > 0 && <span className={panel.error}>{refused} refused</span>}
      {failed && waiting > 0 && <span className={panel.off}>Could not sync. Trying again.</span>}
      {waiting === 0 && refused === 0 && <span>Everything synced</span>}
      <span className={panel.meta}>{lastSyncAt ? `Last sync ${when(lastSyncAt)}` : 'Not synced yet'}</span>
      <span className={ready ? panel.on : panel.off}>{ready ? 'Ready for offline use' : 'Not ready for offline use yet'}</span>
      {signInNeeded && <Link href="/admin/login">Sign in to sync</Link>}
      {/* Enabled when offline too: a weak signal can look like none, and pressing this is how to find out */}
      <button type="button" className={panel.btn} onClick={onSync} disabled={syncing}>
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  );
}
