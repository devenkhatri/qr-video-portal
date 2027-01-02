/**
 * What a camp report is made from, and the record of each download. A report covers one camp, or one
 * district's camps held between two dates; with no district, every camp the person may see. The counting is done in the browser (campReport.ts).
 */
import { writeRequiredAudit } from './apiLog';
import type { Camp } from './campFields';
import { peopleIn, type DevicePersonData } from './campPeople';
import { listCamps } from './camps';
import { normalizeDistrict } from './district';
import type { BandThresholds } from './screening';
import { getLiveScreeningConfig } from './screeningConfig';
import type { Staff } from './staffAuth';
import { StaffError } from './staffManage';

export type ReportScope = { campId: string } | { district: string; from: string; to: string };

export interface ReportData {
  camps: Camp[];
  people: DevicePersonData[];
  bands: BandThresholds;
}

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  // 30 February parses, as 2 March
  new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value) === true;

/** What was asked for and nothing else, as it also goes into the audit log. */
function cleanScope(input: unknown): ReportScope {
  const { campId, district, from, to } = (input ?? {}) as Record<string, unknown>;
  if (typeof campId === 'string' && campId) return { campId };
  const name = typeof district === 'string' ? district.trim().replace(/\s+/g, ' ') : '';
  if (name.length > 60 || !isDate(from) || !isDate(to) || from > to) {
    throw new StaffError('Choose the dates.', 400);
  }
  return { district: name, from, to };
}

/** The camps of a scope that the actor may see. A camp they may not see is the same as none. */
async function campsIn(actor: Staff, scope: ReportScope): Promise<Camp[]> {
  const camps = await listCamps(actor);
  if ('campId' in scope) {
    const camp = camps.find(c => c.id === scope.campId);
    if (!camp) throw new StaffError('No such camp.', 404);
    return [camp];
  }
  const district = normalizeDistrict(scope.district);
  // By camp date, so that one camp is never split between two reports
  return camps.filter(c => (!district || normalizeDistrict(c.district) === district) && c.date >= scope.from && c.date <= scope.to);
}

export async function reportData(actor: Staff, input: unknown): Promise<ReportData> {
  const camps = await campsIn(actor, cleanScope(input));
  const { thresholds } = await getLiveScreeningConfig();
  return { camps, people: await peopleIn(camps), bands: { screen: thresholds.screen, doctor: thresholds.doctor } };
}

/** Called before the file is made: if it cannot be recorded, nothing downloads. */
export async function recordDownload(actor: Staff, input: unknown, kind: unknown, ip: string | null): Promise<void> {
  const scope = cleanScope(input);
  // Names are listed per camp only
  if (kind !== 'counts' && !(kind === 'names' && 'campId' in scope)) throw new StaffError('Nothing to download.', 400);
  await campsIn(actor, scope);
  await writeRequiredAudit({
    action: `camp_report.${kind}`,
    targetType: 'camp_report',
    targetId: 'campId' in scope ? scope.campId : scope.district || 'all',
    details: { scope },
    ip,
    actor: { actorId: actor.id, actorEmail: actor.email },
  });
}
