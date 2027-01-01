import { useState } from 'react';
import type { DeviceCamp } from '@/lib/campDevice';
import { SEARCH_LIMIT } from '@/lib/campFields';
import { placeOptions, type PlaceChoice } from '@/lib/campReport';
import type { Found } from '@/lib/campSync';
import { day } from './CampList';
import styles from './StaffPanel.module.css';

type Person = Found['people'][number];

interface ResultsProps extends Found {
  camps: DeviceCamp[];
  onOpen: (person: Person) => void;
}

export function SearchResults({ people, onlyDevice, camps, onOpen }: ResultsProps) {
  return (
    <>
      {onlyDevice && <p className={styles.off}>The server could not be searched. These are only the people on this device.</p>}
      {people.length >= SEARCH_LIMIT && <p className={styles.meta}>Showing the first {SEARCH_LIMIT}. Type more to narrow the search.</p>}
      {people.length === 0 ? (
        <p className={styles.meta}>Nobody found.</p>
      ) : (
        <ul className={styles.list}>
          {people.map(person => {
            const camp = camps.find(c => c.id === person.campId)?.camp;
            return (
              <li key={person.id} className={styles.person}>
                <div className={styles.who}>
                  <p className={styles.name}><strong>{person.name}</strong></p>
                  <p className={styles.meta}>
                    {person.mobile} · {camp ? `${day(camp.date)} · ${camp.phc}` : 'Sync to load this camp'}
                  </p>
                </div>
                <div className={styles.actions}>
                  <button type="button" className={styles.btn} disabled={!camp} onClick={() => onOpen(person)}>Open</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** A remembered search, only for whoever made it: someone else may have signed in on the device since. */
export const searchOf = <T extends { userId: string }>(searched: T | undefined, userId: string): T | undefined =>
  searched?.userId === userId ? searched : undefined;

interface Props {
  camps: DeviceCamp[];
  choice: PlaceChoice;
  onChoice: (choice: PlaceChoice) => void;
  onSearch: (query: string) => Promise<Found>;
  onOpen: (person: Person) => void;
  /** The last search, so that it is still there on coming back from a camp */
  last?: { query: string; found: Found };
  onSearched?: (last?: { query: string; found: Found }) => void;
}

export default function FindPerson({ camps, choice, onChoice, onSearch, onOpen, last, onSearched }: Props) {
  const [query, setQuery] = useState(last?.query ?? '');
  const [found, setFound] = useState(last?.found);
  const [busy, setBusy] = useState(false);
  const options = placeOptions(camps, choice);

  const select = (label: string, value: string, names: string[], change: (value: string) => PlaceChoice) => (
    <label className={styles.field}>
      {label}
      <select className={styles.input} value={value} onChange={e => onChoice(change(e.target.value))}>
        <option value="">All</option>
        {names.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>
  );

  return (
    <div className={styles.card}>
      <form
        className={styles.row}
        onSubmit={async e => {
          e.preventDefault();
          setBusy(true);
          const result = await onSearch(query);
          setBusy(false);
          setFound(result);
          onSearched?.({ query, found: result });
        }}
      >
        <input
          type="search" className={styles.search} aria-label="Name or mobile" placeholder="Name or mobile" autoComplete="off"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            // Results for what is no longer typed would mislead
            setFound(undefined);
            onSearched?.(undefined);
          }}
        />
        <button type="submit" className={styles.btn} disabled={busy || query.trim().length < 3}>{busy ? 'Searching…' : 'Search'}</button>
      </form>
      {found && <SearchResults {...found} camps={camps} onOpen={onOpen} />}
      <div className={styles.fields}>
        {select('District', choice.district, options.districts, district => ({ district, taluka: '', phc: '' }))}
        {select('Taluka', choice.taluka, options.talukas, taluka => ({ ...choice, taluka, phc: '' }))}
        {select('PHC', choice.phc, options.phcs, phc => ({ ...choice, phc }))}
      </div>
    </div>
  );
}
