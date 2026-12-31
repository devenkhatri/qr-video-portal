'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSiteName } from '@/components/SiteNameProvider';
import { IconQr } from '@/components/admin/icons';
import styles from './login.module.css';

type Step = 'email' | 'code' | 'password';

// Supabase sends one code per email a minute
const RESEND_AFTER_S = 60;

export default function AdminLoginPage() {
  const siteName = useSiteName();
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  /** True when the server accepted the request; otherwise its message is shown. */
  async function post(url: string, body: unknown, fallback: string): Promise<boolean> {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) return true;
      const data = await res.json().catch(() => null);
      setError(data?.error || fallback);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
    return false;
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
    const ok =
      step === 'code'
        ? await post('/api/admin/login/verify', { email, code }, 'Sign in failed.')
        : await post('/api/admin/login', { password }, 'Sign in failed.');
    if (ok) router.push('/admin');
  };

  const go = (next: Step) => {
    setError('');
    setStep(next);
  };

  return (
    <main className={styles.main}>
      <div className={styles.card}>
        <span className={styles.mark} aria-hidden="true">
          <IconQr size={26} />
        </span>
        <p className={styles.eyebrow}>{siteName}</p>
        <h1 className={styles.title}>Admin sign in</h1>
        <p className={styles.subtitle}>Manage chapters and points, print QR codes and see how the guidebook is being read.</p>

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
              <p className={styles.note}>If {email.trim()} has admin access, a code is on its way.</p>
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

          {step === 'password' && (
            <div className={styles.field}>
              <label htmlFor="admin-password" className={styles.label}>Password</label>
              <input
                key="password"
                id="admin-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className={styles.input}
                autoComplete="current-password"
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

        <div className={styles.links}>
          {step === 'code' && (
            <>
              <button type="button" className={styles.linkBtn} onClick={sendCode} disabled={loading || wait > 0}>
                {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
              </button>
              <button type="button" className={styles.linkBtn} onClick={() => go('email')}>Use a different email</button>
            </>
          )}
          {step === 'password' ? (
            <button type="button" className={styles.linkBtn} onClick={() => go('email')}>Use an email code instead</button>
          ) : (
            <button type="button" className={styles.linkBtn} onClick={() => go('password')}>Use password instead</button>
          )}
        </div>

        <Link href="/" className={styles.backLink}>
          ← Back to the guidebook
        </Link>
      </div>
    </main>
  );
}
