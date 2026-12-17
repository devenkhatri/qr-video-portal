import type { Figure } from '@/lib/whatsapp/figures';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import styles from './WhatsAppPanel.module.css';

/** The four cards at the top of a WhatsApp tab. */
export default function FigureCards({ figures, label }: { figures: Figure[]; label: string }) {
  return (
    <section className={base.kpis} aria-label={label}>
      {figures.map(({ label: name, value, note, tone }, i) => (
        <div key={name} className={`${ui.card} ${base.kpi}`} style={{ ['--tone' as string]: tone, animationDelay: `${i * 60}ms` }}>
          <span className={base.kpiValue}>{value}</span>
          <span className={base.kpiLabel}>{name}</span>
          <span className={styles.kpiNote}>{note}</span>
        </div>
      ))}
    </section>
  );
}
