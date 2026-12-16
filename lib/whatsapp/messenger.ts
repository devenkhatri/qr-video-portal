/** What the consent conversation needs from a WhatsApp provider, and the MSG91 settings. Server only. */

export interface Messenger {
  /** The approved consent template; `to` is also the number named in the message. */
  sendConsentTemplate(to: string, name: string): Promise<void>;
  sendText(to: string, text: string): Promise<void>;
  sendButtons(to: string, text: string, buttons: readonly { id: string; label: string }[]): Promise<void>;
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
