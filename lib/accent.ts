/**
 * Calm accent colours cycled by chapter order, so each chapter is recognisable at a glance.
 * Green is deliberately absent: it is reserved for the "read / completed" state (see ChapterCards and chapter styles).
 */
const ACCENTS = [
  '#4F9CF9', // clinical blue
  '#F472B6', // pink
  '#9B59B6', // awareness violet
  '#F39C12', // warm amber
  '#22D3EE', // cyan
  '#FB923C', // orange
  '#7C8CF8', // periwinkle
];

export function accentFor(order: number): string {
  const i = Math.max(0, order - 1) % ACCENTS.length;
  return ACCENTS[i];
}
