import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdminRequest } from '@/lib/adminAuth';
import { Suspense } from 'react';
import AdminDashboard from '@/components/admin/AdminDashboard';

export const metadata: Metadata = {
  title: 'Admin', // site name is added by the layout title template
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  if (!(await isAdminRequest())) {
    redirect('/admin/login');
  }

  // useSearchParams (the active tab) needs a Suspense boundary
  return (
    <Suspense fallback={null}>
      <AdminDashboard />
    </Suspense>
  );
}
