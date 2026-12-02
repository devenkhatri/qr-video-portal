'use client';

import { useEffect, useState } from 'react';

/**
 * Reading progress, kept only on the reader's own device (localStorage).
 * It powers "Continue reading", check marks and per-chapter progress bars. Nothing is sent anywhere.
 */
const KEY = 'guide_progress_v2';
const LEGACY_KEY = 'guide_progress_v1';
const EVENT = 'guide-progress-change';

export interface LastVisited {
  chapterId: string;
  chapterTitle: string;
  pointId?: string;
  pointHeading?: string;
  lang: string;
  at: number;
}

export interface Progress {
  /** point id -> time it was opened */
  read: Record<string, number>;
  last?: LastVisited;
  /** point id -> best quiz result on this device */
  quiz: Record<string, QuizResult>;
}

export interface QuizResult {
  correct: number;
  total: number;
  at: number;
}

const EMPTY: Progress = { read: {}, quiz: {} };

/** Stored shape: one independent Progress per language, so reading in Gujarati never marks English as read. */
type Store = Record<string, Progress>;

function clean(raw: unknown): Progress {
  const r = (raw ?? {}) as Partial<Progress>;
  return {
    read: r.read && typeof r.read === 'object' ? r.read : {},
    last: r.last,
    quiz: r.quiz && typeof r.quiz === 'object' ? r.quiz : {},
  };
}

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Object.fromEntries(Object.entries(parsed ?? {}).map(([lang, p]) => [lang, clean(p)]));
    }
    // One-time migration: the old shared record belongs to the language that was last read
    const old = localStorage.getItem(LEGACY_KEY);
    if (old) {
      const p = clean(JSON.parse(old));
      return p.last?.lang ? { [p.last.lang]: p } : {};
    }
  } catch {
    // fall through to empty
  }
  return {};
}

export function loadProgress(lang: string): Progress {
  return loadStore()[lang] ?? EMPTY;
}

function save(lang: string, next: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadStore(), [lang]: next }));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage can be unavailable (private mode, in-app browsers); progress is a nicety, never required
  }
}

export function markPointRead(pointId: string, lang: string) {
  const p = loadProgress(lang);
  if (p.read[pointId]) return;
  save(lang, { ...p, read: { ...p.read, [pointId]: Date.now() } });
}

/** Keeps the best score per point, so a retry can only improve the stored result. */
export function saveQuizResult(pointId: string, lang: string, correct: number, total: number) {
  const p = loadProgress(lang);
  const prev = p.quiz[pointId];
  if (prev && prev.total === total && prev.correct >= correct) return;
  save(lang, { ...p, quiz: { ...p.quiz, [pointId]: { correct, total, at: Date.now() } } });
}

export function setLastVisited(last: Omit<LastVisited, 'at'>) {
  save(last.lang, { ...loadProgress(last.lang), last: { ...last, at: Date.now() } });
}

/** Reactive progress for one language: updates when it changes in this tab or another one. Empty on the server and first paint. */
export function useProgress(lang: string): Progress {
  const [progress, setProgress] = useState<Progress>(EMPTY);

  useEffect(() => {
    const update = () => setProgress(loadProgress(lang));
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, [lang]);

  return progress;
}
