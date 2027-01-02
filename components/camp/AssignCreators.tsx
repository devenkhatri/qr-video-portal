'use client';

import { useEffect, useState } from 'react';
import type { Creator } from '@/lib/camps';
import styles from './StaffPanel.module.css';

const OFFLINE = 'Assigning needs internet. Check your connection and try again.';

/** The reply, or why there is none. */
async function ask<T>(path: string, body?: object): Promise<{ data: T } | { error: string }> {
  try {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    return res.ok && data ? { data: data as T } : { error: data?.error || 'Something went wrong. Please try again.' };
  } catch {
    return { error: OFFLINE };
  }
}

export function AssignList({ creators, chosen, onToggle }: { creators: Creator[]; chosen: string[]; onToggle: (id: string) => void }) {
  if (!creators.length) return <p className={styles.meta}>No other camp creators to assign.</p>;
  return (
    <ul className={styles.list}>
      {creators.map(c => (
        <li key={c.id}>
          <label className={styles.consent}>
            <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => onToggle(c.id)} />
            <span>
              <strong>{c.name}</strong> <span className={styles.meta}>{c.email}</span>
              {c.disabled && <span className={styles.off}> Disabled</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  userId: string;
  campId: string;
  /** The camp's date and place */
  name: string;
  onSaved: () => void;
  onClose: () => void;
}

/** Which other camp creators have a camp. Needs internet: it is not kept on the device. */
export default function AssignCreators({ userId, campId, name, onSaved, onClose }: Props) {
  const [creators, setCreators] = useState<Creator[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  /** The list as opened, so that a change made since by someone else is not overwritten */
  const [was, setWas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const query = `as=${encodeURIComponent(userId)}&camp=${encodeURIComponent(campId)}`;
    void ask<{ creators: Creator[]; assigned: string[] }>(`/api/camp/camps/assign?${query}`).then(reply => {
      if (!active) return;
      if ('error' in reply) return setError(reply.error);
      setCreators(reply.data.creators);
      setWas(reply.data.assigned);
      // Anyone no longer a camp creator has no box to untick, so is left off when saved
      setChosen(reply.data.assigned.filter(id => reply.data.creators.some(c => c.id === id)));
    });
    return () => {
      active = false;
    };
  }, [userId, campId]);

  const save = async () => {
    setBusy(true);
    setError('');
    const reply = await ask('/api/camp/camps/assign', { as: userId, campId, creators: chosen, was });
    setBusy(false);
    if ('error' in reply) return setError(reply.error);
    onSaved();
  };

  return (
    <div className={styles.card}>
      <h2 className={styles.heading}>Assign camp creators: {name}</h2>
      <p className={styles.meta}>
        Those ticked can add and follow up its people and see its report. Whoever created the camp always can.
      </p>
      {creators ? (
        <AssignList
          creators={creators}
          chosen={chosen}
          onToggle={id => setChosen(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]))}
        />
      ) : (
        !error && <p className={styles.meta}>Loading…</p>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.row}>
        <button type="button" className={styles.primary} onClick={save} disabled={busy || !creators}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className={styles.btn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
