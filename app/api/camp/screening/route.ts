import { NextResponse } from 'next/server';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { getLiveScreeningConfig } from '@/lib/screeningConfig';

export const dynamic = 'force-dynamic';

/** The questions a device keeps, to ask and score at a camp without internet. */
export async function GET() {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const { questions } = await getLiveScreeningConfig();
    return campReply({ questions: questions.map(({ id, weight, text }) => ({ id, weight, text })) });
  } catch (error) {
    return campFail(error, 'screening GET');
  }
}
