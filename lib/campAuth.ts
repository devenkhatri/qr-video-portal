import { NextResponse } from 'next/server';
import { LogStoreError } from '@/lib/apiLog';
import { isQuotaError, QUOTA_MESSAGE } from '@/lib/sheets';
import { getStaff, type Role, type Staff } from '@/lib/staffAuth';
import { StaffError } from '@/lib/staffManage';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const campReply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** For a device whose idea of who is signed in no longer holds. */
export const SOMEONE_ELSE = { error: 'Someone else is signed in on this device now.' };

/** The permission check for camp routes: the staff member, or the reply that refuses them. */
export async function requireStaff(...roles: Role[]): Promise<Staff | NextResponse> {
  const staff = await getStaff();
  if (!staff) return campReply({ error: 'Unauthorized' }, 401);
  if (!roles.includes(staff.role)) return campReply({ error: "You don't have access to this." }, 403);
  return staff;
}

export function campFail(error: unknown, where: string) {
  if (error instanceof StaffError) return campReply({ error: error.message }, error.status);
  if (error instanceof LogStoreError) return campReply({ error: error.message }, 503);
  if (isQuotaError(error)) return campReply({ error: QUOTA_MESSAGE }, 429);
  // Never the error itself, nor its message: a Google error carries what was being written, and that
  // is people's names, numbers and health answers. The stack's file lines say where it failed
  const { name, code, status, stack } = (error ?? {}) as { name?: string; code?: unknown; status?: unknown; stack?: string };
  console.error(`[camp] ${where}:`, { name, code, status, at: stack?.split('\n').filter(line => /^\s+at /.test(line)) });
  return campReply({ error: 'Something went wrong. Please try again.' }, 500);
}
