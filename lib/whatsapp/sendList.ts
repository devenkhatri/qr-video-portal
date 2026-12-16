/** The record of sends as Admin shows it (DRNT-37). Server only: full mobile numbers stay here. */
import { getAdminContent } from '../guideAdmin';
import { maskMobile } from '../userAnalytics';
import { listSends, type SendKind, type SendStatus } from './sends';
import { listConsents } from './store';

export interface SendListRow {
  at: string;
  name: string;
  maskedMobile: string;
  userType: string;
  /** The English heading, or the point id once the point has been deleted. */
  point: string;
  kind: SendKind;
  /** `unknown`: claimed, with no outcome recorded. */
  status: 'sent' | 'failed' | 'unknown';
}

export async function loadSendList(f: { userType?: string; status?: SendStatus; page: number }): Promise<{ rows: SendListRow[]; more: boolean }> {
  const [sends, consents, content] = await Promise.all([listSends(f), listConsents(), getAdminContent()]);
  // Oldest first, so a number shared by several users ends up with the newest name
  const names = new Map([...consents].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).map(c => [c.consentMobile, c.name]));
  const headings = new Map(content.points.map(p => [p.id, p.headings.en || Object.values(p.headings).find(Boolean) || p.id]));
  return {
    more: sends.more,
    rows: sends.rows.map(r => ({
      at: r.createdAt,
      name: names.get(r.mobile) ?? '',
      maskedMobile: maskMobile(r.mobile),
      userType: r.userType,
      point: headings.get(r.pointId) ?? r.pointId,
      kind: r.kind,
      status: r.status === 'claimed' ? 'unknown' : r.status,
    })),
  };
}
