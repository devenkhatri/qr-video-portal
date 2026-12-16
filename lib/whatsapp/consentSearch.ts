/** The search box on the admin consent list (DRNT-36). No server imports: it runs in the browser. */

/** By name, or by mobile. The list only holds the last 4 digits, so a full number is matched on those. */
export function matchesSearch(person: { name: string; maskedMobile: string }, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (/^\+?[\d\s-]{4,}$/.test(needle)) return person.maskedMobile.endsWith(needle.replace(/\D/g, '').slice(-4));
  return person.name.toLowerCase().includes(needle);
}
