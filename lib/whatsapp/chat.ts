/** Chapter and point selection in the WhatsApp chat (DRNT-37). Server only. */
import { loadLibrary, type Item } from './library';
import type { Inbound, ListRow, Messenger } from './messenger';
import { listReaders, type Reader } from './readers';
import { istDate, listPage, nextPoint } from './schedule';
import { historyFor, recordSent, type SendKind } from './sends';
import { CONTENT } from './text';

// WhatsApp's limits for a list row
const TITLE = 24;
const DESCRIPTION = 72;

const cut = (text: string, length: number) => Array.from(text).slice(0, length).join('');
const row = (id: string, text: string): ListRow => ({ id, title: cut(text, TITLE), description: cut(text, DESCRIPTION) });

async function sendPage(m: Messenger, reader: Reader, body: string, all: ListRow[], page: number, moreId: (next: number) => string) {
  const copy = CONTENT[reader.lang];
  let { rows, more } = listPage(all, page);
  // An old "More" tap after the list shrank: WhatsApp refuses an empty list, so start over
  if (!rows.length) ({ rows, more } = listPage(all, (page = 0)));
  const shown = more ? [...rows, { id: moreId(page + 1), title: copy.more, description: '' }] : rows;
  await m.sendList(reader.mobile, body, copy.listButton, shown);
}

/** The plan's chapters, in the order the plan first reaches them. */
function sendChapters(m: Messenger, reader: Reader, items: Item[], page = 0) {
  const titles = new Map(items.map(i => [i.chapterId, i.chapterTitle]));
  const rows = [...titles].map(([id, title]) => row(`CH:${id}`, title));
  return sendPage(m, reader, CONTENT[reader.lang].chooseChapter, rows, page, next => `MORE:CH:${next}`);
}

function sendPoints(m: Messenger, reader: Reader, items: Item[], chapterId: string, page = 0) {
  const rows = items.filter(i => i.chapterId === chapterId).map(i => row(`PT:${i.pointId}`, i.heading));
  if (!rows.length) return sendChapters(m, reader, items);
  return sendPage(m, reader, CONTENT[reader.lang].choosePoint, rows, page, next => `MORE:PT:${next}:${chapterId}`);
}

/** The chosen point, with the next one of the plan the reader has not had. */
async function sendChosen(m: Messenger, reader: Reader, items: Item[], chosen: Item) {
  // Read first: without the history nothing is sent
  const { sent } = await historyFor(reader.mobile);
  const planIds = items.map(i => i.pointId);
  const history = [...sent, { pointId: chosen.pointId, at: new Date().toISOString() }];
  const extra = items.find(i => i.pointId === nextPoint(planIds, history, chosen.pointId));

  const lines = [chosen.heading, chosen.url];
  if (extra) lines.push('', CONTENT[reader.lang].also, extra.heading, extra.url);
  await m.sendText(reader.mobile, lines.join('\n'));

  const record = (item: Item, kind: SendKind) => ({
    mobile: reader.mobile, userId: reader.userId, userType: reader.userType, pointId: item.pointId, kind, sendDate: istDate(new Date()),
  });
  await recordSent([record(chosen, 'selected'), ...(extra ? [record(extra, 'default')] : [])]);
}

/** For a message the consent conversation did not take. Anyone but an accepted, opted-in reader gets nothing. */
export async function handleContent(m: Messenger, msg: Inbound): Promise<void> {
  const reader = (await listReaders()).find(r => r.mobile === msg.from);
  if (!reader) return;
  const items = (await loadLibrary()).itemsFor(reader.userType, reader.lang);
  if (!items.length) return m.sendText(reader.mobile, CONTENT[reader.lang].nothing);

  const [kind, ...rest] = msg.button.split(':');
  const id = rest.join(':');
  if (kind === 'PT') {
    const chosen = items.find(i => i.pointId === id);
    if (chosen) return sendChosen(m, reader, items, chosen);
  }
  if (kind === 'CH') return sendPoints(m, reader, items, id);
  if (kind === 'MORE') {
    const [list, page, ...chapter] = rest;
    if (list === 'PT') return sendPoints(m, reader, items, chapter.join(':'), Number(page) || 0);
    return sendChapters(m, reader, items, Number(page) || 0);
  }
  return sendChapters(m, reader, items);
}
