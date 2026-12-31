import { getStaff } from '@/lib/staffAuth';

/** The one permission check for admin pages and routes. */
export async function isAdminRequest(): Promise<boolean> {
  return (await getStaff()) !== null;
}
