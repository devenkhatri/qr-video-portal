import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { LogStoreError } from '@/lib/apiLog';
import { PartnerError } from './partners';

/** Responses carrying a plaintext token must never be cached anywhere. */
export const NO_STORE = { 'Cache-Control': 'no-store, private' };

export async function requireAdmin(): Promise<NextResponse | null> {
  return (await isAdminRequest()) ? null : NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
}

export function adminFail(error: unknown, where: string) {
  if (error instanceof PartnerError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  if (error instanceof LogStoreError) {
    return NextResponse.json({ error: error.message }, { status: 503, headers: NO_STORE });
  }
  console.error(`[admin/partners] ${where}:`, error);
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500, headers: NO_STORE });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new PartnerError('Request body must be JSON.');
  }
}
