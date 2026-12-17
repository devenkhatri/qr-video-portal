/** MSG91's WhatsApp API: the messages we send and the replies it posts to our webhook. Server only. */
import { normalizeMobile } from '../mobile';
import type { Inbound, Messenger, Msg91Config } from './messenger';
import { BUTTONS, LANGUAGE_BUTTONS, parseTypedMobile } from './text';

const TEMPLATE_URL = 'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/';
// The trailing slash matters: without it MSG91 answers HTTP 308 and the message is never sent
const SESSION_URL = 'https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/';
// Login and registration wait for the send, so it must not hang
const TIMEOUT_MS = 5000;

const international = (mobile: string) => `91${mobile}`;

export function msg91Messenger(config: Msg91Config & { contentTemplate?: string }): Messenger {
  async function post(url: string, body?: unknown) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', authkey: config.authKey, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // MSG91 does not document its error body, so check both the status and the usual flags
    const reply = (await res.json().catch(() => null)) as { hasError?: boolean; status?: string } | null;
    if (!res.ok || reply?.hasError === true || reply?.status === 'fail') {
      throw new Error(`MSG91 refused the message (HTTP ${res.status})`);
    }
  }

  return {
    sendConsentTemplate: (to, name) =>
      post(TEMPLATE_URL, {
        integrated_number: config.number,
        content_type: 'template',
        payload: {
          messaging_product: 'whatsapp',
          type: 'template',
          template: {
            name: config.template,
            language: { code: 'en', policy: 'deterministic' },
            namespace: config.namespace,
            to_and_components: [
              { to: [international(to)], components: { body_1: { type: 'text', value: name }, body_2: { type: 'text', value: to } } },
            ],
          },
        },
      }),
    sendText: (to, text) => {
      const query = new URLSearchParams({ integrated_number: config.number, recipient_number: international(to), content_type: 'text', text });
      return post(`${SESSION_URL}?${query}`);
    },
    sendButtons: (to, text, buttons) =>
      post(SESSION_URL, {
        recipient_number: international(to),
        integrated_number: config.number,
        content_type: 'interactive',
        interactive: {
          type: 'button',
          body: { text },
          action: { buttons: buttons.map(b => ({ type: 'reply', reply: { id: b.id, title: b.label } })) },
        },
      }),
    sendUpdate: (to, lang, heading, path) =>
      post(TEMPLATE_URL, {
        integrated_number: config.number,
        content_type: 'template',
        payload: {
          messaging_product: 'whatsapp',
          type: 'template',
          template: {
            name: config.contentTemplate,
            language: { code: lang, policy: 'deterministic' },
            namespace: config.namespace,
            to_and_components: [
              // button_1 is not in MSG91's public docs: compare with the approved template's sample code
              { to: [international(to)], components: { body_1: { type: 'text', value: heading }, button_1: { subtype: 'url', type: 'text', value: path } } },
            ],
          },
        },
      }),
    sendList: (to, text, button, rows) =>
      post(SESSION_URL, {
        recipient_number: international(to),
        integrated_number: config.number,
        content_type: 'interactive',
        interactive: {
          type: 'list',
          body: { text },
          action: {
            button,
            sections: [{ title: button, rows: rows.map(r => ({ id: r.id, title: r.title, ...(r.description && { description: r.description }) })) }],
          },
        },
      }),
  };
}

type Fields = Record<string, unknown>;

/** MSG91 sends nested values as JSON strings. */
function fields(value: unknown): Fields {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' ? (parsed as Fields) : {};
  } catch {
    return {};
  }
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');
const OUR_IDS: string[] = [BUTTONS.same.id, BUTTONS.other.id, ...LANGUAGE_BUTTONS.map(b => b.id)];
// The content chat's list rows
const CONTENT_ID = /^(CH|PT|MORE):/;

function tappedButton(body: Fields): string {
  const template = fields(body.button);
  const session = fields(body.interactive);
  const reply = fields(session.button_reply ?? session.list_reply ?? session);
  const id = str(template.payload) || str(reply.id);
  return OUR_IDS.includes(id) || CONTENT_ID.test(id) ? id : str(template.text) || str(reply.title);
}

/** A reader's message to our number, or null for anything else. */
export function parseInbound(payload: unknown, ourNumber: string): Inbound | null {
  const body = fields(payload);
  const from = parseTypedMobile(str(body.customerNumber));
  if (!from || normalizeMobile(str(body.integratedNumber)) !== normalizeMobile(ourNumber) || String(body.direction) === '1') return null;
  const text = str(body.text);
  const button = tappedButton(body);
  return text || button ? { from, text, button } : null;
}
