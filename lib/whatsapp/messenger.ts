/** What the WhatsApp conversations need from a provider, and the MSG91 settings. Server only. */
import { timingSafeEqual } from 'node:crypto';
import type { Lang } from '../languages';

/** Compares a secret from a request without leaking how much of it matched. */
export function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface Messenger {
  /** The approved consent template; `to` is also the number named in the message. */
  sendConsentTemplate(to: string, name: string): Promise<void>;
  sendText(to: string, text: string): Promise<void>;
  sendButtons(to: string, text: string, buttons: readonly { id: string; label: string }[]): Promise<void>;
  /** The approved content template; `path` follows `/guide/` in its link button. */
  sendUpdate(to: string, lang: Lang, heading: string, path: string): Promise<void>;
  /** At most 10 rows. */
  sendList(to: string, body: string, button: string, rows: ListRow[]): Promise<void>;
}

export interface ListRow {
  id: string;
  title: string;
  description: string;
}

/** A reply from a reader: `from` is 10 digits, `button` is the tapped button's id or label. */
export interface Inbound {
  from: string;
  text: string;
  button: string;
}

export interface Msg91Config {
  authKey: string;
  number: string;
  template: string;
  namespace: string;
  webhookSecret: string;
}

/** Null when any variable is missing, which turns WhatsApp off. */
export function msg91Config(): Msg91Config | null {
  const config = {
    authKey: process.env.MSG91_AUTH_KEY?.trim() ?? '',
    number: process.env.MSG91_WHATSAPP_NUMBER?.trim() ?? '',
    template: process.env.MSG91_CONSENT_TEMPLATE?.trim() ?? '',
    namespace: process.env.MSG91_TEMPLATE_NAMESPACE?.trim() ?? '',
    webhookSecret: process.env.MSG91_WEBHOOK_SECRET?.trim() ?? '',
  };
  return Object.values(config).every(Boolean) ? config : null;
}

export interface ContentConfig extends Msg91Config {
  contentTemplate: string;
  cronSecret: string;
}

/** Content delivery (DRNT-37) also needs its template and the schedule's secret. Null turns it off. */
export function contentConfig(): ContentConfig | null {
  const base = msg91Config();
  const contentTemplate = process.env.MSG91_CONTENT_TEMPLATE?.trim() ?? '';
  const cronSecret = process.env.CRON_SECRET?.trim() ?? '';
  return base && contentTemplate && cronSecret ? { ...base, contentTemplate, cronSecret } : null;
}
