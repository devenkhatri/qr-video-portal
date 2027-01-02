import { Metadata } from 'next';
import Link from 'next/link';
import StaffShell, { MenuButton } from '@/components/StaffShell';
import ThemeSwitch from '@/components/ThemeSwitch';
import { redirect } from 'next/navigation';
import SessionWatch from '@/components/admin/SessionWatch';
import Reports from '@/components/camp/Reports';
import { getStaff } from '@/lib/staffAuth';
import styles from '../camp.module.css';

export const metadata: Metadata = {
  title: 'Reports',
  robots: { index: false, follow: false },
};

export default async function ReportsPage({ searchParams }: { searchParams: { camp?: string } }) {
  const staff = await getStaff();
  if (!staff) redirect('/admin/login');

  return (
    <StaffShell role={staff.role} current="reports">
      <main className={styles.main} data-staff>
        <SessionWatch need="isStaff" />
        <div className={styles.wrap}>
          <header className={styles.bar}>
            <div className={styles.lead}>
              <MenuButton />
              <h1 className={styles.title}>Reports</h1>
            </div>
            <div className={styles.actions}>
              <ThemeSwitch />
              <Link href="/camp" className={styles.btn}>Back</Link>
            </div>
          </header>
          <Reports key={searchParams.camp ?? ''} userId={staff.id} district={staff.district ?? ''} campId={searchParams.camp} />
        </div>
      </main>
    </StaffShell>
  );
}
