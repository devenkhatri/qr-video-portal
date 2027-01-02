'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSiteName } from '@/components/SiteNameProvider';
import { IconQr } from '@/components/admin/icons';
import styles from './login.module.css';

type Step = 'email' | 'code';

// Supabase sends one code per email a minute
const RESEND_AFTER_S = 60;

export default function AdminLoginPage() {
  const siteName = useSiteName();
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  /** The reply when the server accepted the request; otherwise null, and its message is shown. */
  async function post(url: string, body: unknown, fallback: string): Promise<{ home?: string } | null> {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) return (await res.json().catch(() => null)) ?? {};
      const data = await res.json().catch(() => null);
      setError(data?.error || fallback);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
    return null;
  }

  const sendCode = async () => {
    if (await post('/api/admin/login/code', { email }, 'The code could not be sent.')) {
      setCode('');
      setStep('code');
      setWait(RESEND_AFTER_S);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'email') return sendCode();
    const data = await post('/api/admin/login/verify', { email, code }, 'Sign in failed.');
    if (data) router.push(data.home === '/camp' ? '/camp' : '/admin');
  };

  const changeEmail = () => {
    setError('');
    setStep('email');
  };

  return (
    <main className={styles.main} data-staff>
      <div className={styles.card}>
        <span className={styles.mark} aria-hidden="true">
          <IconQr size={26} />
        </span>
        <p className={styles.eyebrow}>{siteName}</p>
        <h1 className={styles.title}>Staff sign in</h1>
        <p className={styles.subtitle}>Sign in to manage the guidebook or run health camps.</p>

        <form onSubmit={handleSubmit} className={styles.form}>
          {step === 'email' && (
            <div className={styles.field}>
              <label htmlFor="admin-email" className={styles.label}>Email</label>
              <input
                key="email"
                id="admin-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={styles.input}
                autoComplete="email"
                autoFocus
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'login-error' : undefined}
              />
            </div>
          )}

          {step === 'code' && (
            <div className={styles.field}>
              <p className={styles.note}>If {email.trim()} has a staff account, a code is on its way.</p>
              <label htmlFor="admin-code" className={styles.label}>Code from the email</label>
              <input
                key="code"
                id="admin-code"
                type="text"
                value={code}
                onChange={e => setCode(e.target.value)}
                className={styles.input}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'login-error' : undefined}
              />
            </div>
          )}

          {error && <p id="login-error" className={styles.error} role="alert">{error}</p>}

          <button type="submit" className={styles.btn} disabled={loading}>
            {step === 'email' ? (loading ? 'Sending…' : 'Email me a code') : loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        {step === 'code' && (
          <div className={styles.links}>
            <button type="button" className={styles.linkBtn} onClick={sendCode} disabled={loading || wait > 0}>
              {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
            </button>
            <button type="button" className={styles.linkBtn} onClick={changeEmail}>Use a different email</button>
          </div>
        )}

        <Link href="/" className={styles.backLink}>
          ← Back to the guidebook
        </Link>
      </div>
    </main>
  );
}
