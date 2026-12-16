import { describe, expect, it } from 'vitest';
import { BUTTONS, consentText, LANGUAGE_BUTTONS, parseTypedMobile } from '@/lib/whatsapp/text';

describe('a mobile number typed in the chat', () => {
  it.each(['9812345678', '+91 98123 45678', '098123-45678', '919812345678'])('accepts %s', v => {
    expect(parseTypedMobile(v)).toBe('9812345678');
  });

  it('keeps a number that itself starts with 91', () => {
    expect(parseTypedMobile('9123456789')).toBe('9123456789');
  });

  it.each(['98123456789', '1234567890', 'call me 9812345678', '98123', ''])('rejects "%s"', v => {
    expect(parseTypedMobile(v)).toBeNull();
  });
});

describe('message wording', () => {
  it('records the consent text as sent, with name, number and footer', () => {
    const t = consentText('Ravi', '9900011111');
    expect(t).toContain('Thank you, Ravi, for registering your mobile number 9900011111 for the Cancer Education & Support Program by oncocare.co.in.');
    expect(t).toContain('We do not store any of your disease or treatment data.');
    expect(t.endsWith('Reply STOP to stop these messages.')).toBe(true);
  });

  // The labels must equal the ones in the approved template, or taps are not recognised
  it('uses the approved button labels', () => {
    expect([BUTTONS.same.label, BUTTONS.other.label]).toEqual(['Confirm this number', 'Other number']);
    expect(LANGUAGE_BUTTONS.map(b => b.label)).toEqual(['English', 'हिन्दी', 'ગુજરાતી']);
  });
});
