import { Metadata } from 'next';
import Link from 'next/link';
import StaffShell, { MenuButton } from '@/components/StaffShell';
import ThemeSwitch from '@/components/ThemeSwitch';
import { redirect } from 'next/navigation';
import SessionWatch from '@/components/admin/SessionWatch';
import StaffPanel from '@/components/camp/StaffPanel';
import { getStaff } from '@/lib/staffAuth';
import styles from '../camp.module.css';

export const metadata: Metadata = {
  title: 'Staff',
  robots: { index: false, follow: false },
};

export default async function StaffPage() {
  const staff = await getStaff();
  if (!staff) redirect('/admin/login');
  if (staff.role === 'camp_creator') redirect('/camp');

  return (
    <StaffShell role={staff.role} current="staff">
      <main className={styles.main} data-staff>
        <SessionWatch need="isStaff" />
        <div className={styles.wrap}>
          <header className={styles.bar}>
            <div className={styles.lead}>
              <MenuButton />
              <h1 className={styles.title}>Staff</h1>
            </div>
            <div className={styles.actions}>
              <ThemeSwitch />
              <Link href={staff.role === 'super_admin' ? '/admin' : '/camp'} className={styles.btn}>Back</Link>
            </div>
          </header>
          <StaffPanel me={{ id: staff.id, role: staff.role, district: staff.district }} />
        </div>
      </main>
    </StaffShell>
  );
}
