/**
 * Answers to the self-screening that are not submitted yet, kept only on the reader's own device
 * (localStorage) so someone who leaves half way continues from the next question. Nothing is sent anywhere.
 *
 * The draft belongs to one reader (user id): on a shared phone, another person never inherits it.
 * Answers are keyed by question id, so they survive a language change.
 */
import { SCREENING_QUESTIONS, type ScreeningQuestion } from './screening';

const KEY = 'screening_draft_v1';
/** A half-finished screening older than this is forgotten; the questions are about the last few months. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface Stored {
  uid: string;
  answers: Record<string, boolean>;
  at: number;
}

/** Keeps only real questions with yes/no answers, so a damaged or outdated draft can't break the form. */
function cleanAnswers(raw: unknown, questions: ScreeningQuestion[]): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const q of questions) {
    const v = (raw as Record<string, unknown>)[String(q.id)];
    if (typeof v === 'boolean') out[q.id] = v;
  }
  return out;
}

/** The saved answers for this reader, or {} when there is none, it is old, or it is someone else's. */
export function loadDraft(uid: string, now = Date.now(), questions: ScreeningQuestion[] = SCREENING_QUESTIONS): Record<number, boolean> {
  if (!uid) return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const s = JSON.parse(raw) as Partial<Stored> | null;
    if (!s || s.uid !== uid || typeof s.at !== 'number' || now - s.at > DRAFT_MAX_AGE_MS) return {};
    return cleanAnswers(s.answers, questions);
  } catch {
    return {};
  }
}

export function saveDraft(uid: string, answers: Record<number, boolean>, now = Date.now(), questions: ScreeningQuestion[] = SCREENING_QUESTIONS) {
  if (!uid) return;
  try {
    const stored: Stored = { uid, answers: cleanAnswers(answers, questions), at: now };
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // storage full or blocked: the screening still works, it just can't be resumed
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/**
 * Where to continue: the first question without an answer. If every question has one (the last
 * submit did not go through), stay on the last question so they can send it again.
 */
export function resumeIndex(answers: Record<number, boolean>, questions: ScreeningQuestion[] = SCREENING_QUESTIONS): number {
  const i = questions.findIndex(q => typeof answers[q.id] !== 'boolean');
  return i === -1 ? questions.length - 1 : i;
}
