/**
 * Server-side reads and writes of the `camps` tab. All of the camps' Sheet access is here and in
 * campTab.ts, so the move to Supabase (DRNT-40) replaces those and nothing above them.
 *
 * - The later edit wins, not the later sync: `updated_at` is when the change was made on the device.
 * - Every change is written to admin_audit first. If that fails, nothing is saved.
 */
import { writeRequiredAudit } from './apiLog';
import { cleanCamp, worksOn, type Camp, type CampFields } from './campFields';
import { readTab, readyTab, timeAgo, writeRows, type Row, type Tab } from './campTab';
import { RANGES } from './sheets';
import type { Staff } from './staffAuth';
import { listStaff, StaffError } from './staffManage';

export const MAX_BATCH = 50;

export type SaveResult =
  | { id: string; ok: true; camp: Camp }
  | { id: string; ok: false; status: number; error: string };

const FIELD_COLUMNS: Record<keyof CampFields, string> = {
  id: 'camp_id', date: 'date', country: 'country', state: 'state', district: 'district', taluka: 'taluka',
  phc: 'phc', village: 'village', campType: 'camp_type', organiser: 'organiser', supporter: 'supporter',
};
const SPEC = {
  tab: 'camps',
  range: RANGES.camps,
  idColumn: 'camp_id',
  columns: [...Object.values(FIELD_COLUMNS), 'created_by', 'created_by_email', 'created_at', 'updated_at', 'assigned_to'],
};

const toCamp = ({ values }: Row): Camp => ({
  ...(Object.fromEntries(Object.entries(FIELD_COLUMNS).map(([field, column]) => [field, values[column] ?? ''])) as unknown as CampFields),
  createdBy: values.created_by ?? '',
  createdAt: values.created_at ?? '',
  updatedAt: values.updated_at ?? '',
  assignedTo: (values.assigned_to ?? '').split(',').filter(Boolean),
});

const maySee = (actor: Staff, camp: Camp) => actor.role !== 'camp_creator' || worksOn(camp, actor.id);
/** Being assigned a camp is for entering its people, not for changing where and when it was */
const mayChange = (actor: Staff, camp: Camp) => actor.role !== 'camp_creator' || camp.createdBy === actor.id;

/** Every camp for a manager or super admin; for a camp creator, those they created or were assigned. Newest date first. */
function visible(actor: Staff, camps: Camp[]): Camp[] {
  return camps
    .filter(camp => maySee(actor, camp))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export async function listCamps(actor: Staff): Promise<Camp[]> {
  const tab = await readTab(SPEC);
  return visible(actor, [...(tab?.rows.values() ?? [])].map(toCamp));
}

const differing = (before: Camp, after: CampFields) =>
  (Object.keys(FIELD_COLUMNS) as (keyof CampFields)[]).filter(field => before[field] !== after[field]);

/** Names what the newer change holds, so the person can decide without losing what they typed. */
function newerMessage(current: Camp, fields: CampFields) {
  const values = differing(current, fields).map(f => `${f === 'phc' ? 'PHC' : FIELD_COLUMNS[f].replace('_', ' ')} is now "${current[f]}"`);
  return `Someone saved a newer change to this camp (${values.join(', ')}). Open it, check and save again.`;
}

const refused = (input: unknown, error: string): SaveResult => ({
  id: String((input as { id?: unknown } | null)?.id ?? ''),
  ok: false,
  status: 400,
  error,
});

/** Saves, and gives the list as it then is, from one read of the tab. */
export async function saveCampsAndList(actor: Staff, inputs: unknown, ip: string | null): Promise<{ results: SaveResult[]; camps: Camp[] }> {
  if (!Array.isArray(inputs)) throw new StaffError('Send the camps to save.', 400);
  if (inputs.length > MAX_BATCH) throw new StaffError(`Send up to ${MAX_BATCH} camps at a time.`, 400);

  const checked = inputs.map(input => ({ input, result: cleanCamp(input) }));
  if (!checked.some(c => 'camp' in c.result)) {
    return { results: checked.map(c => refused(c.input, (c.result as { error: string }).error)), camps: await listCamps(actor) };
  }

  const tab: Tab = await readyTab(SPEC);
  const camps = new Map([...tab.rows].map(([id, row]) => [id, toCamp(row)]));
  const now = Date.now();
  const changed = new Map<string, { camp: Camp; row?: Row }>();
  const results: SaveResult[] = checked.map(({ input, result }) => {
    if ('error' in result) return refused(input, result.error);
    const fields = result.camp;
    const row = tab.rows.get(fields.id);
    const current = row && toCamp(row);
    // The same answer for "not yours" and "not there"
    if (current && !maySee(actor, current)) return { id: fields.id, ok: false, status: 404, error: 'No such camp.' };
    if (current && !differing(current, fields).length) return { id: fields.id, ok: true, camp: current };
    if (current && !mayChange(actor, current)) {
      return { id: fields.id, ok: false, status: 403, error: 'Only a manager or whoever created this camp can change it.' };
    }
    const edited = timeAgo((input as { editedMsAgo?: unknown }).editedMsAgo, now);
    if (current && current.updatedAt > edited) {
      return { id: fields.id, ok: false, status: 409, error: newerMessage(current, fields) };
    }
    const camp: Camp = {
      ...fields,
      createdBy: current?.createdBy ?? actor.id,
      createdAt: current?.createdAt ?? new Date(now).toISOString(),
      updatedAt: edited,
      assignedTo: current?.assignedTo ?? [],
    };
    changed.set(camp.id, { camp, row });
    camps.set(camp.id, camp);
    return { id: camp.id, ok: true, camp };
  });

  await write(actor, tab.headers, [...changed.values()], ip);
  return { results, camps: visible(actor, [...camps.values()]) };
}

export async function saveCamps(actor: Staff, inputs: unknown, ip: string | null): Promise<SaveResult[]> {
  return (await saveCampsAndList(actor, inputs, ip)).results;
}

async function write(actor: Staff, headers: string[], changes: { camp: Camp; row?: Row }[], ip: string | null) {
  for (const { camp, row } of changes) {
    await writeRequiredAudit({
      action: row ? 'camp.update' : 'camp.create',
      targetType: 'camp',
      targetId: camp.id,
      details: { date: camp.date, district: camp.district, taluka: camp.taluka, phc: camp.phc },
      ip,
      actor: { actorId: actor.id, actorEmail: actor.email },
    });
  }
  await writeRows(SPEC, headers, changes.map(({ camp, row }) => ({
    row,
    values: {
      ...Object.fromEntries(Object.entries(FIELD_COLUMNS).map(([field, column]) => [column, camp[field as keyof CampFields]])),
      created_by: camp.createdBy,
      created_at: camp.createdAt,
      updated_at: camp.updatedAt,
      // Only for people reading the Sheet; access goes by created_by
      ...(row ? {} : { created_by_email: actor.email }),
    },
  })));
}

export interface Creator {
  id: string;
  name: string;
  email: string;
  /** Still has the camp, and gets it back if the account is enabled again */
  disabled?: true;
}

const NOT_ASSIGNER = 'Only a manager or super admin can assign a camp.';

/** The camp, and the accounts it can be given to: camp creators other than the one who made it. */
async function forAssigning(actor: Staff, campId: unknown) {
  if (actor.role === 'camp_creator') throw new StaffError(NOT_ASSIGNER, 403);
  const tab = await readyTab(SPEC);
  const row = typeof campId === 'string' ? tab.rows.get(campId) : undefined;
  if (!row) throw new StaffError('No such camp.', 404);
  const camp = toCamp(row);
  const others = (await listStaff(actor)).staff.filter(s => s.role === 'camp_creator' && s.id !== camp.createdBy);
  // Someone disabled since stays listed while they have the camp, so that they can be taken off it
  const creators = others.filter(s => !s.disabled || camp.assignedTo!.includes(s.id));
  return { tab, row, camp, creators };
}

export async function assignable(actor: Staff, campId: unknown): Promise<{ creators: Creator[]; assigned: string[] }> {
  const { camp, creators } = await forAssigning(actor, campId);
  return {
    creators: creators.map(s => ({ id: s.id, name: s.fullName, email: s.email, ...(s.disabled ? { disabled: true as const } : {}) })),
    assigned: camp.assignedTo!,
  };
}

const sameIds = (ids: unknown, others: string[]) =>
  Array.isArray(ids) && ids.length === others.length && others.every(id => ids.includes(id));

/**
 * Sets who else has this camp; the list replaces the one before. Its creator always has it.
 * `was` is the list the screen was opened with: if it has changed since, nothing is written.
 */
export async function assignCamp(actor: Staff, campId: unknown, ids: unknown, ip: string | null, was?: unknown): Promise<string[]> {
  const { tab, row, camp, creators } = await forAssigning(actor, campId);
  const before = camp.assignedTo!;
  if (was !== undefined && !sameIds(was, before)) {
    throw new StaffError('Someone else changed who has this camp. Close this, and open Assign again.', 409);
  }
  const chosen = Array.isArray(ids) ? [...new Set(ids)].filter(id => id !== camp.createdBy) : null;
  const allowed = new Set([...before, ...creators.map(s => s.id)]);
  if (!chosen || !chosen.every(id => allowed.has(id))) throw new StaffError('Choose from the active camp creators.', 400);

  const added = chosen.filter(id => !before.includes(id));
  const removed = before.filter(id => !chosen.includes(id));
  if (!added.length && !removed.length) return before;

  await writeRequiredAudit({
    action: 'camp.assign',
    targetType: 'camp',
    targetId: camp.id,
    details: { added, removed },
    ip,
    actor: { actorId: actor.id, actorEmail: actor.email },
  });
  // Not `updated_at`: it orders the edits devices make to the camp's details
  await writeRows(SPEC, tab.headers, [{ row, values: { assigned_to: chosen.join(',') } }]);
  return chosen;
}
