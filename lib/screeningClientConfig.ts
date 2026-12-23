'use client';

/**
 * The slice of the screening setup that components outside the screening page need: the result wording
 * per band (profile menu, risk card) and which roles are asked to take it (banner, menu).
 *
 * These components have no server parent, so the values come from /api/screening/config and are kept
 * on the device for 10 minutes. Until they arrive, and if they never do, the built-in wording and roles
 * are used, so nothing is ever blank.
 */
import { useEffect, useState } from 'react';
import { DEFAULT_SCREENING_CONFIG, type BandCopyMap } from './screening';

export interface ClientScreeningConfig {
  bandCopy: BandCopyMap;
  roles: string[];
  questionCount: number;
}

/** Other components on the page (the profile menu) listen for this to re-read the cookies and config. */
export const SCREENING_UPDATED_EVENT = 'screening-updated';

const KEY = 'screening_client_config_v1';
export const CLIENT_CONFIG_MAX_AGE_MS = 10 * 60 * 1000;

const BUILT_IN: ClientScreeningConfig = {
  bandCopy: DEFAULT_SCREENING_CONFIG.bandCopy,
  roles: DEFAULT_SCREENING_CONFIG.roles,
  questionCount: DEFAULT_SCREENING_CONFIG.questions.length,
};

interface Stored {
  config: ClientScreeningConfig;
  at: number;
}

function readStored(): Stored | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Partial<Stored>) : null;
    if (!s || typeof s.at !== 'number' || !s.config?.bandCopy || !Array.isArray(s.config.roles)) return null;
    // A copy saved by an earlier version has no count
    return { ...s, config: { ...s.config, questionCount: s.config.questionCount || BUILT_IN.questionCount } } as Stored;
  } catch {
    return null;
  }
}

/** What this device last learned from the server, else the built-in wording and roles. Never throws. */
export function getClientScreeningConfig(): ClientScreeningConfig {
  return readStored()?.config ?? BUILT_IN;
}

/**
 * Fetches the live wording and roles unless the saved copy is recent. Returns true when the saved copy
 * changed, so the caller can re-render. A failed request keeps whatever is saved.
 */
export async function refreshClientScreeningConfig(now = Date.now()): Promise<boolean> {
  const saved = readStored();
  if (saved && now - saved.at < CLIENT_CONFIG_MAX_AGE_MS) return false;
  try {
    const res = await fetch('/api/screening/config');
    if (!res.ok) return false;
    const body = (await res.json()) as Partial<ClientScreeningConfig>;
    if (!body?.bandCopy || !Array.isArray(body.roles)) return false;
    const questionCount = body.questionCount || BUILT_IN.questionCount;
    const config: ClientScreeningConfig = { bandCopy: body.bandCopy, roles: body.roles, questionCount };
    const changed = JSON.stringify(config) !== JSON.stringify(saved?.config ?? BUILT_IN);
    localStorage.setItem(KEY, JSON.stringify({ config, at: now } satisfies Stored));
    if (changed && typeof window !== 'undefined') window.dispatchEvent(new Event(SCREENING_UPDATED_EVENT));
    return changed;
  } catch {
    return false;
  }
}

/** Built-in values on the first render (so server and browser agree), then the saved / live ones. */
export function useScreeningClientConfig(): ClientScreeningConfig {
  const [config, setConfig] = useState<ClientScreeningConfig>(BUILT_IN);
  useEffect(() => {
    setConfig(getClientScreeningConfig());
    let cancelled = false;
    refreshClientScreeningConfig().then(changed => {
      if (changed && !cancelled) setConfig(getClientScreeningConfig());
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return config;
}
