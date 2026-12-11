/** The Admin screen's side of saving settings. Browser only; the Sheet is written by lib/settings.ts. */
import type { SettingKey, Settings } from './settingKeys';

/**
 * Sends only the fields the admin changed, so untouched values in the Sheet are never overwritten.
 * Returns the settings as saved, or null when nothing had changed.
 */
export async function saveChangedSettings(saved: Settings, current: Settings, refresh: () => void): Promise<Settings | null> {
  const values = Object.fromEntries(
    (Object.keys(current) as SettingKey[]).filter(k => current[k] !== saved[k]).map(k => [k, current[k]])
  );
  if (!Object.keys(values).length) return null;

  const res = await fetch('/api/admin/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not save settings.');
  refresh(); // the site name reaches the admin header through the server-rendered layout
  return body.settings;
}
