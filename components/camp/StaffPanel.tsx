'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Role } from '@/lib/staffAuth';
import type { StaffRow } from '@/lib/staffManage';
import styles from './StaffPanel.module.css';

const ROLE_NAMES: Record<Role, string> = { super_admin: 'Super admin', district_admin: 'District admin', camp_creator: 'Camp creator' };

interface Me {
  id: string;
  role: Role;
  district: string | null;
}

const blank = (me: Me) => ({
  fullName: '',
  email: '',
  mobile: '',
  role: 'camp_creator' as Role,
  district: me.role === 'district_admin' ? me.district ?? '' : '',
});

export default function StaffPanel({ me }: { me: Me }) {
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [districts, setDistricts] = useState<string[]>([]);
  const [form, setForm] = useState(() => blank(me));
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [disabling, setDisabling] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const districtAdmin = me.role === 'district_admin';
  const own = editing?.id === me.id;
  // Super admins are added by hand in Supabase; the role is listed only for one who already is
  const roles = (Object.keys(ROLE_NAMES) as Role[]).filter(role => role !== 'super_admin' || editing?.role === role);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/camp/staff', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStaff(data.staff);
      setDistricts(data.districts);
    } catch {
      setMessage({ text: "We couldn't load the staff list. Reload the page to try again.", error: true });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** True when the server accepted the change; its message is shown otherwise. */
  async function send(url: string, method: string, body: unknown, done: string): Promise<boolean> {
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ text: data?.error || 'Something went wrong. Please try again.', error: true });
        return false;
      }
      setMessage({ text: done, error: false });
      await load();
      return true;
    } catch {
      setMessage({ text: 'Something went wrong. Check your connection and try again.', error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const close = () => {
    setEditing(null);
    setForm(blank(me));
  };

  const edit = (person: StaffRow) => {
    setMessage(null);
    setEditing(person);
    setForm({
      fullName: person.fullName,
      email: person.email,
      mobile: person.mobile ?? '',
      role: person.role,
      district: person.district ?? '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) {
      if (await send('/api/camp/staff', 'POST', form, `Invite sent to ${form.email.trim()}.`)) close();
      return;
    }
    // Only what was changed, so nothing else is written over
    const changes: Record<string, string> = {};
    if (form.fullName !== editing.fullName) changes.fullName = form.fullName;
    if (form.mobile !== (editing.mobile ?? '')) changes.mobile = form.mobile;
    if (form.role !== editing.role) changes.role = form.role;
    if (form.district !== (editing.district ?? '')) changes.district = form.district;
    if (await send(`/api/camp/staff/${editing.id}`, 'PATCH', changes, 'Saved.')) close();
  };

  const setDisabled = async (person: StaffRow, disabled: boolean) => {
    setDisabling(null);
    await send(`/api/camp/staff/${person.id}`, 'PATCH', { disabled }, disabled ? `${person.fullName} is disabled.` : `${person.fullName} is enabled.`);
  };

  const field = (key: 'fullName' | 'email' | 'mobile' | 'district') => ({
    id: `staff-${key}`,
    className: styles.input,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <>
      <form className={styles.card} onSubmit={submit}>
        <h2 className={styles.heading}>{editing ? `Edit ${editing.fullName}` : 'Add a staff member'}</h2>
        <div className={styles.fields}>
          <label className={styles.field}>
            Name
            <input {...field('fullName')} required maxLength={100} autoComplete="off" />
          </label>
          <label className={styles.field}>
            Email
            <input {...field('email')} type="email" required readOnly={Boolean(editing)} autoComplete="off" />
          </label>
          <label className={styles.field}>
            Mobile (optional)
            <input {...field('mobile')} type="tel" inputMode="numeric" autoComplete="off" />
          </label>
          <label className={styles.field}>
            Role
            <select
              className={styles.input}
              value={form.role}
              disabled={districtAdmin || own}
              onChange={e => setForm({ ...form, role: e.target.value as Role })}
            >
              {roles.map(role => (
                <option key={role} value={role}>{ROLE_NAMES[role]}</option>
              ))}
            </select>
          </label>
          {form.role !== 'super_admin' && (
            <label className={styles.field}>
              {form.role === 'camp_creator' && !districtAdmin ? 'District (optional)' : 'District'}
              <input {...field('district')} list="staff-districts" required={form.role === 'district_admin'} maxLength={60} readOnly={districtAdmin} />
              <datalist id="staff-districts">
                {districts.map(d => <option key={d} value={d} />)}
              </datalist>
            </label>
          )}
        </div>
        <div className={styles.row}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? 'Please wait…' : editing ? 'Save' : 'Send invite'}
          </button>
          {editing && <button type="button" className={styles.btn} onClick={close}>Cancel</button>}
        </div>
      </form>

      {message && (
        <p className={message.error ? styles.error : styles.done} role={message.error ? 'alert' : 'status'}>{message.text}</p>
      )}

      {staff === null ? (
        !message?.error && <p className={styles.meta}>Loading…</p>
      ) : staff.length === 0 ? (
        <p className={styles.meta}>No staff yet.</p>
      ) : (
        <ul className={styles.list}>
          {staff.map(person => (
            <li key={person.id} className={styles.person}>
              <div className={styles.who}>
                <p className={styles.name}>
                  <strong>{person.fullName}{person.id === me.id ? ' (you)' : ''}</strong>
                  <span className={person.disabled ? styles.off : styles.on}>{person.disabled ? 'Disabled' : 'Active'}</span>
                </p>
                <p className={styles.meta}>
                  {person.email} · {ROLE_NAMES[person.role]}
                  {person.district ? ` · ${person.district}` : ''}
                  {person.mobile ? ` · ${person.mobile}` : ''}
                </p>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={() => edit(person)} disabled={busy}>Edit</button>
                {person.id !== me.id && person.disabled && (
                  <button type="button" className={styles.btn} onClick={() => setDisabled(person, false)} disabled={busy}>Enable</button>
                )}
                {person.id !== me.id && !person.disabled && (
                  <>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy}
                      onClick={() => send(`/api/camp/staff/${person.id}/resend`, 'POST', {}, `Email sent to ${person.email}.`)}
                    >
                      Resend
                    </button>
                    {disabling === person.id ? (
                      <>
                        <button type="button" className={styles.danger} onClick={() => setDisabled(person, true)} disabled={busy}>Yes, disable</button>
                        <button type="button" className={styles.btn} onClick={() => setDisabling(null)}>Keep</button>
                      </>
                    ) : (
                      <button type="button" className={styles.btn} onClick={() => setDisabling(person.id)} disabled={busy}>Disable</button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
