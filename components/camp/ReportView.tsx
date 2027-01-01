import { useEffect, useState } from 'react';
import type { Camp } from '@/lib/campFields';
import type { DevicePersonData } from '@/lib/campPeople';
import { byPlace, countRows, namedRows, summarise, toCsv } from '@/lib/campReport';
import type { ReportScope } from '@/lib/campReportData';
import type { BandThresholds } from '@/lib/screening';
import { CAMP_TYPE_NAMES, day } from './CampList';
import panel from './StaffPanel.module.css';
import styles from './Reports.module.css';

type Kind = 'counts' | 'names';

interface Props {
  scope: ReportScope;
  camps: Camp[];
  people: DevicePersonData[];
  bands: BandThresholds;
  /** Records a download or print; why it could not, or null */
  onRecord: (kind: Kind) => Promise<string | null>;
}

const title = (scope: ReportScope) => ('campId' in scope ? 'Camp report' : 'District report');

/** What the report is of. */
function heading(scope: ReportScope, camps: Camp[]): [string, string][] {
  if (!('campId' in scope)) {
    return [['District', scope.district], ['From', day(scope.from)], ['To', day(scope.to)], ['Camps', String(camps.length)]];
  }
  const camp = camps[0];
  return [
    ['Camp type', CAMP_TYPE_NAMES[camp.campType]],
    ['Date', day(camp.date)],
    ['Place', [camp.phc, camp.village, camp.taluka, camp.district].filter(Boolean).join(', ')],
    ['Organiser', camp.organiser],
    ['Supporter', camp.supporter],
  ];
}

const placeRows = (camps: Camp[], people: DevicePersonData[]) =>
  [['Taluka', 'PHC', 'Registered'], ...byPlace(camps, people).map(p => [p.taluka, p.phc, String(p.ids.length)])];

export const countsFile = (scope: ReportScope, camps: Camp[], people: DevicePersonData[], bands: BandThresholds) =>
  toCsv([
    [title(scope)],
    ...heading(scope, camps),
    [],
    ...countRows(summarise(people, bands)),
    ...('campId' in scope ? [] : [[], ...placeRows(camps, people)]),
  ]);

export const namesFile = (camp: Camp, people: DevicePersonData[]) =>
  toCsv([...heading({ campId: camp.id }, [camp]), [], ...namedRows(camp, people)]);

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The people counted by a number. */
export function PeopleBehind({ ids, camps, people }: { ids: string[]; camps: Camp[]; people: DevicePersonData[] }) {
  const wanted = new Set(ids);
  return (
    <ul className={panel.list}>
      {people.filter(p => wanted.has(p.id)).map(person => {
        const camp = camps.find(c => c.id === person.campId);
        return (
          <li key={person.id} className={panel.person}>
            <div className={panel.who}>
              <p className={panel.name}><strong>{person.name}</strong></p>
              <p className={panel.meta}>{person.mobile}{camp ? ` · ${day(camp.date)} · ${camp.phc}` : ''}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function ReportView({ scope, camps, people, bands, onRecord }: Props) {
  /** The number whose people are listed */
  const [open, setOpen] = useState<{ at: string; ids: string[] }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** A print has been recorded, so the names may go on paper */
  const [printable, setPrintable] = useState(false);
  const [printing, setPrinting] = useState(false);
  const camp = 'campId' in scope ? camps[0] : undefined;
  const named = camp ? namedRows(camp, people) : [];

  // After the names have been allowed onto the page
  useEffect(() => {
    if (!printing) return;
    setPrinting(false);
    window.print();
  }, [printing]);

  const record = async (kind: Kind, then: () => void) => {
    setBusy(true);
    setError('');
    const failed = await onRecord(kind);
    setBusy(false);
    if (failed) setError(failed);
    else then();
  };
  const stamp = 'campId' in scope ? camp!.date : `${scope.from}-to-${scope.to}`;

  const number = (at: string, label: string, ids: string[]) => (
    <button
      type="button" key={at} className={styles.count} aria-expanded={open?.at === at} disabled={!ids.length}
      onClick={() => setOpen(open?.at === at ? undefined : { at, ids })}
    >
      <span>{label}</span><strong>{ids.length}</strong>
    </button>
  );
  const behind = (prefix: string) =>
    open?.at.startsWith(prefix) && (
      <div className={styles.screenOnly}><PeopleBehind ids={open.ids} camps={camps} people={people} /></div>
    );

  return (
    <>
      <div className={panel.card}>
        <h2 className={panel.heading}>{title(scope)}</h2>
        <dl className={styles.facts}>
          {heading(scope, camps).filter(([, value]) => value).map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <div className={`${panel.row} ${styles.screenOnly}`}>
          <button type="button" className={panel.btn} disabled={busy}
            onClick={() => void record('counts', () => save(`camp-counts-${stamp}.csv`, countsFile(scope, camps, people, bands)))}>
            Download counts
          </button>
          {camp && (
            <button type="button" className={panel.btn} disabled={busy}
              onClick={() => void record('names', () => save(`camp-names-${stamp}.csv`, namesFile(camp, people)))}>
              Download names
            </button>
          )}
          <button type="button" className={panel.primary} disabled={busy}
            onClick={() => void record(camp ? 'names' : 'counts', () => {
              setPrintable(true);
              setPrinting(true);
            })}>
            Print
          </button>
        </div>
        {error && <p className={panel.error} role="alert">{error}</p>}
      </div>

      {summarise(people, bands).map(section => (
        <section key={section.title} className={`${panel.card} ${styles.section}`}>
          <h3 className={panel.heading}>{section.title}</h3>
          <div className={styles.counts}>
            {section.counts.map(c => number(`${section.title}/${c.label}`, c.label, c.ids))}
          </div>
          {behind(`${section.title}/`)}
        </section>
      ))}

      {!camp && (
        <section className={`${panel.card} ${styles.section}`}>
          <h3 className={panel.heading}>By taluka and PHC</h3>
          <div className={styles.counts}>
            {byPlace(camps, people).map(p => number(`place/${p.taluka}/${p.phc}`, `${p.taluka} · ${p.phc}`, p.ids))}
          </div>
          {behind('place/')}
        </section>
      )}

      {camp && (
        <section className={panel.card}>
          <h3 className={panel.heading}>Named list</h3>
          {named.length === 1 ? (
            <p className={panel.meta}>No people in this camp.</p>
          ) : (
            <>
              <div className={printable ? styles.scroll : `${styles.scroll} ${styles.screenOnly}`}>
                <table className={styles.table}>
                  <thead><tr>{named[0].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>{named.slice(1).map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
              {!printable && <p className={styles.paperOnly}>Use the Print button to print the names.</p>}
            </>
          )}
        </section>
      )}
    </>
  );
}
