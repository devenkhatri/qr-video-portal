'use client';

import { useSyncExternalStore } from 'react';
import { resolveTheme, THEME_KEY, type Theme } from '@/lib/theme';

const CHANGED = 'themechange';

type Page = { documentElement: { dataset: Record<string, string | undefined> } };

/** The page changes first, so the switch works for the visit even when nothing can be saved. */
export function flipTheme(page: Page, storage: Pick<Storage, 'setItem'>): void {
  const next: Theme = page.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  page.documentElement.dataset.theme = next;
  try {
    storage.setItem(THEME_KEY, next);
  } catch {
    // Private browsing: the choice lasts until the page is closed
  }
}

// A choice made on this visit, kept so that a phone changing its setting does not undo it
let chosen = false;

function subscribe(onChange: () => void) {
  const phone = window.matchMedia('(prefers-color-scheme: light)');
  const follow = () => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(THEME_KEY);
    } catch {}
    if (!saved && !chosen) {
      document.documentElement.dataset.theme = resolveTheme(null, phone.matches);
      onChange();
    }
  };
  phone.addEventListener('change', follow);
  window.addEventListener(CHANGED, onChange);
  return () => {
    phone.removeEventListener('change', follow);
    window.removeEventListener(CHANGED, onChange);
  };
}

const current = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, current, (): Theme => 'dark');
  const toggle = () => {
    chosen = true;
    let storage: Pick<Storage, 'setItem'> = { setItem: () => {} };
    try {
      storage = window.localStorage; // reading the property itself can throw
    } catch {}
    flipTheme(document, storage);
    window.dispatchEvent(new Event(CHANGED));
  };
  return { theme, toggle };
}
