import type { CampVisit } from '@/lib/campPeople';
import { FIELD_NAMES, hasResult, needsFollowUp, OUTCOME_NAMES, outcomeOf, RESULT_FIELDS, RESULT_NAMES } from '@/lib/followUp';
import ui from '../ui.module.css';
import styles from './UsersPanel.module.css';

const day = (date: string) =>
  date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';

/** The camps this user was screened at, for the super admin. */
export default function CampVisits({ visits }: { visits: CampVisit[] }) {
  if (!visits.length) return null;
  return (
    <section>
      <h3 className={styles.sub}>Camps</h3>
      <ul className={styles.visits}>
        {visits.map(v => {
          const needed = needsFollowUp(v.followUp, v.score);
          // As on the camp screens: exams for those being followed up, VIA for women only
          const exams = needed || hasResult(v.followUp)
            ? RESULT_FIELDS.filter(field => field !== 'via' || v.sex === 'female' || v.followUp.via)
            : [];
          return (
            <li key={v.personId} className={ui.card}>
              <strong>{[v.phc, v.taluka, v.district].filter(Boolean).join(', ') || 'Camp'}</strong>
              <span className={styles.meta}>
                Camp {day(v.campDate)} · Screened {day(v.screeningDate)} as {v.name}
              </span>
              <dl className={styles.facts}>
                <div><dt>Screening</dt><dd>Score {v.score}{v.checkScore ? ' (to check)' : ''}</dd></div>
                <div><dt>{FIELD_NAMES.followUp}</dt><dd>{needed ? 'Needed' : 'Not needed'}</dd></div>
                {exams.map(field => (
                  <div key={field}>
                    <dt>{FIELD_NAMES[field]}</dt>
                    <dd>{RESULT_NAMES[v.followUp[field] as keyof typeof RESULT_NAMES]}</dd>
                  </div>
                ))}
                <div><dt>{FIELD_NAMES.outcome}</dt><dd>{OUTCOME_NAMES[outcomeOf(v.followUp, v.score)]}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
