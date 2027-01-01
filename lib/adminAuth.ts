import { getStaff } from '@/lib/staffAuth';

/** The one permission check for admin pages and routes. Other staff roles do not pass it. */
export async function isAdminRequest(): Promise<boolean> {
  return (await getStaff())?.role === 'super_admin';
}
