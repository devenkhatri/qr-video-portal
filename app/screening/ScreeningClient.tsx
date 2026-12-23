'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import RegistrationForm from '@/components/RegistrationForm';
import QuestionHelp from './QuestionHelp';
import SiteHeader from '@/components/SiteHeader';
import { IconCheck, IconClose } from '@/components/admin/icons';
import { useRegistrationGate } from '@/lib/useRegistrationGate';
import { getClientTextCookie } from '@/lib/mobile';
import { clearDraft, loadDraft, resumeIndex, saveDraft } from '@/lib/screeningDraft';
import { markScreeningPrompted, readScreeningState, syncScreeningFromServer } from '@/lib/useScreeningStatus';
import { STRINGS } from '@/lib/strings';
import type { Lang } from '@/lib/languages';
import {
  SCREENING_UI,
  withCount,
  type Band,
  type BandCopyMap,
  type IntroVideo,
  type QuestionInfo,
  type RecommendedTestsByLang,
  type ScreeningQuestion,
} from '@/lib/screening';
import styles from './screening.module.css';

interface Result {
  score: number;
  band: Band;
  at: string;
}

type Phase = 'loading' | 'intro' | 'question' | 'saving' | 'result';

const LOCALE: Record<Lang, string> = { gu: 'gu-IN', hi: 'hi-IN', en: 'en-IN' };

interface Props {
  lang: Lang;
  questions: ScreeningQuestion[];
  bandCopy: BandCopyMap;
  tests: RecommendedTestsByLang;
  introVideos: IntroVideo[];
  questionInfo: Record<number, QuestionInfo>;
  isAdmin: boolean;
  returnTo: string;
}

export default function ScreeningClient({ lang, questions, bandCopy, tests, introVideos, questionInfo, isAdmin, returnTo }: Props) {
  const gate = useRegistrationGate();
  const t = SCREENING_UI[lang];
  const [phase, setPhase] = useState<Phase>('loading');
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  // The saved half-finished answers are picked up once per visit, never over what the reader is doing now
  const draftChecked = useRef(false);

  // Once registered: show the saved result, otherwise the intro.
  useEffect(() => {
    if (gate.state !== 'open') return;
    let cancelled = false;

    // Every role may take the screening; only Normal Person / Relative are prompted to by default
    const show = (s: ReturnType<typeof readScreeningState>) => {
      if (cancelled) return;
      // Arriving here counts as the one-time prompt, so the guide pages won't redirect again
      markScreeningPrompted();
      if (s.done && s.score !== null && s.band) {
        setResult({ score: s.score, band: s.band, at: s.at });
        setPhase(p => (p === 'loading' || p === 'intro' ? 'result' : p));
      } else {
        // Left half way last time: continue at the next unanswered question instead of the intro
        const draft = draftChecked.current ? {} : loadDraft(gate.userId, Date.now(), questions);
        draftChecked.current = true;
        if (Object.keys(draft).length > 0) {
          setAnswers(draft);
          setIndex(resumeIndex(draft, questions));
          setPhase(p => (p === 'loading' ? 'question' : p));
        } else {
          setPhase(p => (p === 'loading' ? 'intro' : p));
        }
      }
    };

    // Use the device's role right away if we have it; otherwise wait for the Sheet
    const roleKnown = Boolean(getClientTextCookie('qr_user_role'));
    if (roleKnown) show(readScreeningState());

    // The Sheet is the source of truth for role and result (e.g. taken on another device)
    syncScreeningFromServer().then(ok => {
      if (ok || !roleKnown) show(readScreeningState());
    });
    return () => {
      cancelled = true;
    };
  }, [gate.state, gate.userId, questions]);

  const header = (
    <SiteHeader lang={lang} isAdmin={isAdmin} back={{ href: returnTo, label: STRINGS[lang].chapters, icon: 'chapters' }} />
  );

  if (gate.state === 'loading') {
    return (
      <>
        {header}
        <main id="main" className={styles.main}>
          <p className={styles.status} role="status">{STRINGS[lang].loading}</p>
        </main>
      </>
    );
  }

  if (gate.state === 'form') {
    return (
      <>
        {header}
        <RegistrationForm userId={gate.userId} onSuccess={gate.onRegistered} lang={lang} />
      </>
    );
  }

  const resetAnswers = () => {
    clearDraft();
    setAnswers({});
    setIndex(0);
    setError('');
  };

  const start = () => {
    resetAnswers();
    setPhase('question');
    window.scrollTo({ top: 0 });
  };

  // A retake always begins at the intro card (video + Start), same as the first time
  const retake = () => {
    resetAnswers();
    setPhase('intro');
    // Coming from the (long) result page: show the top of the intro
    window.scrollTo({ top: 0 });
  };

  const submit = async (all: Record<number, boolean>) => {
    setPhase('saving');
    setError('');
    try {
      const res = await fetch('/api/screening', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: all, lang }),
      });
      const data = await res.json().catch(() => null);
      // The questions changed while this reader was answering: reload, and the draft resumes at the new one
      if (res.status === 400) return window.location.reload();
      if (!res.ok || !data?.screening) throw new Error(data?.error || 'failed');
      clearDraft();
      setResult(data.screening);
      setPhase('result');
      window.scrollTo({ top: 0 });
    } catch {
      setError(t.submitFailed);
      setPhase('question');
    }
  };

  const answer = (value: boolean) => {
    const q = questions[index];
    const next = { ...answers, [q.id]: value };
    setAnswers(next);
    saveDraft(gate.userId, next, Date.now(), questions);
    if (index < questions.length - 1) {
      setIndex(index + 1);
      // The explanation sits under the buttons, so the reader may have scrolled down
      window.scrollTo({ top: 0 });
    } else void submit(next);
  };

  const total = questions.length;

  return (
    <>
      {header}
      <main id="main" className={styles.main}>
        <div className={styles.card} lang={lang}>
          {phase === 'loading' && <p className={styles.status} role="status">{STRINGS[lang].loading}</p>}

          {phase === 'intro' && (
            <div className={styles.intro}>
              <span className={styles.badge} aria-hidden="true">🩺</span>
              <h1 className={styles.title}>{t.title}</h1>
              <p className={styles.lead}>{withCount(t.intro, questions.length)}</p>
              {introVideos.length > 0 && (
                <>
                  {introVideos.map(v => (
                    <section key={v.key} className={styles.videoBlock}>
                      <h2 className={styles.videoTitle}>{t.videoTitles[v.key]}</h2>
                      <div className={styles.video}>
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${v.id}?rel=0&modestbranding=1&playsinline=1`}
                          title={t.videoTitles[v.key]}
                          loading="lazy"
                          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    </section>
                  ))}
                  {introVideos.some(v => v.fallback) && t.videoNote && <p className={styles.videoNote}>{t.videoNote}</p>}
                </>
              )}
              <button type="button" className={styles.primary} onClick={start}>{t.start}</button>
              <Link href={returnTo} className={styles.later}>{t.later}</Link>
            </div>
          )}

          {(phase === 'question' || phase === 'saving') && (
            <div className={styles.wizard}>
              <div className={styles.progressRow}>
                <span>{t.progress(index + 1, total)}</span>
                <Link href={returnTo} className={styles.laterSmall}>{t.later}</Link>
              </div>
              <div
                className={styles.bar}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={index + 1}
              >
                <span style={{ width: `${((index + 1) / total) * 100}%` }} />
              </div>

              <h1 className={styles.question} key={index}>{questions[index].text[lang]}</h1>

              {error && <p className={styles.error} role="alert">{error}</p>}

              <div className={styles.choices}>
                <button
                  type="button"
                  className={`${styles.choice} ${styles.choiceYes} ${answers[questions[index].id] === true ? styles.chosen : ''}`}
                  aria-pressed={answers[questions[index].id] === true}
                  onClick={() => answer(true)}
                  disabled={phase === 'saving'}
                >
                  <IconCheck size={24} strokeWidth={2.4} />
                  <span>{t.yes}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.choice} ${styles.choiceNo} ${answers[questions[index].id] === false ? styles.chosen : ''}`}
                  aria-pressed={answers[questions[index].id] === false}
                  onClick={() => answer(false)}
                  disabled={phase === 'saving'}
                >
                  <IconClose size={24} strokeWidth={2.4} />
                  <span>{t.no}</span>
                </button>
              </div>

              {/* Right under the buttons: the explanation below can be long, and this must not scroll out of sight */}
              {phase === 'saving' && <p className={styles.status} role="status">{t.submitting}</p>}

              {questionInfo[questions[index].id] && (
                <QuestionHelp key={questions[index].id} lang={lang} info={questionInfo[questions[index].id]} />
              )}

              {phase !== 'saving' && index > 0 && (
                <button type="button" className={styles.back} onClick={() => { setIndex(index - 1); window.scrollTo({ top: 0 }); }}>
                  ← {t.back}
                </button>
              )}
            </div>
          )}

          {phase === 'result' && result && (
            <div className={styles.result}>
              <h1 className={styles.title}>{t.title}</h1>
              {result.at && (
                <p className={styles.date}>
                  {t.takenOn(new Date(result.at).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }))}
                </p>
              )}

              <div className={`${styles.scoreBox} ${styles[`band_${result.band}`]}`}>
                <p className={styles.scoreLabel}>{t.yourScore}</p>
                <p className={styles.score}>{result.score}</p>
                <p className={styles.bandTitle}>{bandCopy[result.band][lang].title}</p>
              </div>

              <section className={styles.section}>
                <h2 className={styles.h2}>{t.whatNext}</h2>
                <p className={styles.advice}>{bandCopy[result.band][lang].advice}</p>
              </section>

              <section className={styles.section}>
                <h2 className={styles.h2}>{t.testsTitle}</h2>
                <p className={styles.who}>{tests[lang].who}</p>
                <ul className={styles.tests}>
                  {tests[lang].tests.map(x => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </section>

              <p className={styles.disclaimer}>{t.disclaimer}</p>

              <div className={styles.actions}>
                <Link href={returnTo} className={styles.primary}>{t.continueReading}</Link>
                <button type="button" className={styles.secondary} onClick={retake}>{t.retake}</button>
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
