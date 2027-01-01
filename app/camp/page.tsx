import { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import SessionWatch from '@/components/admin/SessionWatch';
import SignOutButton from '@/components/camp/SignOutButton';
import { getStaff } from '@/lib/staffAuth';
import styles from './camp.module.css';

export const metadata: Metadata = {
  title: 'Camps',
  robots: { index: false, follow: false },
};

const ROLE_NAMES = { super_admin: 'Super admin', district_admin: 'District admin', camp_creator: 'Camp creator' };

export default async function CampPage() {
  const staff = await getStaff();
  if (!staff) redirect('/admin/login');

  return (
    <main className={styles.main}>
      <SessionWatch need="isStaff" />
      <div className={styles.wrap}>
        <header className={styles.bar}>
          <div>
            <h1 className={styles.title}>Camps</h1>
            <p className={styles.muted}>
              {staff.email} · {ROLE_NAMES[staff.role]}
              {staff.district ? ` · ${staff.district}` : ''}
            </p>
          </div>
          <div className={styles.actions}>
            {staff.role !== 'camp_creator' && <Link href="/camp/staff" className={styles.btn}>Staff</Link>}
            <SignOutButton className={styles.btn} />
          </div>
        </header>
        <p className={styles.muted}>Camps are coming soon.</p>
      </div>
    </main>
  );
}
