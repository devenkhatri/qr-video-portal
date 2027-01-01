import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaff } from '@/lib/staffAuth';
import { Suspense } from 'react';
import AdminDashboard from '@/components/admin/AdminDashboard';

export const metadata: Metadata = {
  title: 'Admin', // site name is added by the layout title template
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const staff = await getStaff();
  if (!staff) redirect('/admin/login');
  if (staff.role !== 'super_admin') redirect('/camp');

  // useSearchParams (the active tab) needs a Suspense boundary
  return (
    <Suspense fallback={null}>
      <AdminDashboard />
    </Suspense>
  );
}
