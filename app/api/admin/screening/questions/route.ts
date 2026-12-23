import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { LogStoreError } from '@/lib/apiLog';
import { ContentError, getAdminContent } from '@/lib/guideAdmin';
import { clientIp } from '@/lib/partnerApi/ip';
import {
  cleanQuestionInput,
  createScreeningQuestion,
  listScreeningQuestions,
  setScreeningQuestionActive,
  updateScreeningQuestion,
} from '@/lib/screeningAdmin';
import { isQuotaError, QUOTA_MESSAGE } from '@/lib/sheets';

export const dynamic = 'force-dynamic';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof ContentError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof LogStoreError) return NextResponse.json({ error: error.message }, { status: 503 });
  console.error(`[admin/screening/questions] ${where}:`, error);
  if (isQuotaError(error)) return NextResponse.json({ error: QUOTA_MESSAGE }, { status: 429 });
  return NextResponse.json({ error: 'Something went wrong while talking to Google Sheets.' }, { status: 500 });
}

/** The guide points a question's "Learn more" can show. */
async function pointChoices() {
  const { points } = await getAdminContent();
  return points.map(p => ({ id: p.id, label: p.headings.en || p.headings.gu || p.headings.hi || p.id }));
}

const cleanInput = async (data: unknown) =>
  cleanQuestionInput(data, new Set((await pointChoices()).map(p => p.id)));

function asId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new ContentError('Missing id.');
  return value;
}

/** Every question, including ones switched off, plus the points to choose from. */
export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const [list, points] = await Promise.all([listScreeningQuestions(), pointChoices()]);
    return NextResponse.json({ ...list, points }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return fail(error, 'GET');
  }
}

/** Add a question. Body: { data } */
export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const { data } = await req.json();
    const id = await createScreeningQuestion(await cleanInput(data), clientIp(req.headers));
    return NextResponse.json({ success: true, id });
  } catch (error) {
    return fail(error, 'POST');
  }
}

/** Edit a question. Body: { id, data, expected } where `expected` is the question as the admin saw it. */
export async function PUT(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const { id, data, expected } = await req.json();
    await updateScreeningQuestion(asId(id), await cleanInput(data), expected, clientIp(req.headers));
    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error, 'PUT');
  }
}

/** Turn a question on or off. Body: { id, active, expected } */
export async function PATCH(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const body = await req.json();
    const id = asId(body.id);
    if (typeof body.active !== 'boolean') throw new ContentError('Nothing to change.');
    await setScreeningQuestionActive(id, body.active, body.expected, clientIp(req.headers));
    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error, 'PATCH');
  }
}
