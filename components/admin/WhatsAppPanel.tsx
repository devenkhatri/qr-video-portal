'use client';

import { useRef, useState } from 'react';
import BroadcastView from './BroadcastView';
import ConsentsView from './ConsentsView';
import ContentPlanView from './ContentPlanView';
import SendsView from './SendsView';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import styles from './WhatsAppPanel.module.css';

interface WhatsAppPanelProps {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

const VIEWS = [{ id: 'plan', label: 'Content plan' }, { id: 'consents', label: 'Consents' }, { id: 'broadcast', label: 'Send now' }, { id: 'sends', label: 'Sends' }] as const;
type View = (typeof VIEWS)[number]['id'];

export default function WhatsAppPanel({ refreshKey, onFetchingChange }: WhatsAppPanelProps) {
  const [view, setView] = useState<View>('plan');
  // A ref: it is only read when a button is pressed, so it need not redraw anything
  const dirty = useRef(false);

  const open = (next: View) => {
    if (next === view) return;
    if (dirty.current && !window.confirm('Discard your unsaved changes?')) return;
    dirty.current = false;
    setView(next);
  };

  return (
    <div className={ui.fadeUp}>
      <div className={base.pageHead}>
        <div>
          <h1 className={base.pageTitle}>WhatsApp</h1>
          <p className={base.pageSub}>Points are sent on each user type&apos;s schedule.</p>
        </div>
      </div>

      <div className={styles.views}>
        {VIEWS.map(v => (
          <button
            key={v.id}
            type="button"
            className={`${ui.btn} ${view === v.id ? ui.btnPrimary : ui.btnSecondary} ${ui.btnSm}`}
            aria-pressed={view === v.id}
            onClick={() => open(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'plan' && (
        <ContentPlanView refreshKey={refreshKey} onFetchingChange={onFetchingChange} onDirtyChange={d => (dirty.current = d)} />
      )}
      {view === 'consents' && <ConsentsView refreshKey={refreshKey} onFetchingChange={onFetchingChange} />}
      {view === 'broadcast' && <BroadcastView refreshKey={refreshKey} onFetchingChange={onFetchingChange} />}
      {view === 'sends' && <SendsView refreshKey={refreshKey} onFetchingChange={onFetchingChange} />}
    </div>
  );
}
