/** Districts are typed by hand, so capitals and extra spaces must not make two districts of one. */
export const normalizeDistrict = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
