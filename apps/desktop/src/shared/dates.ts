/**
 * Local-calendar date helpers for <input type="date"> values.
 *
 * Transactions are stored as local-midnight timestamps. `new Date('YYYY-MM-DD')`
 * parses as UTC midnight (the previous day anywhere west of UTC), and
 * `toISOString().split('T')[0]` reports the UTC date (tomorrow, in the evening,
 * west of UTC). These helpers stay in the local calendar instead.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local YYYY-MM-DD for a date-like value (today when omitted). */
export function toDateInputValue(value: Date | string | number = new Date()): string {
  if (typeof value === 'string' && ISO_DATE.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local midnight for a YYYY-MM-DD string; falls back to Date parsing for other formats. */
export function parseDateInput(value: string): Date {
  const m = ISO_DATE.exec(value.trim());
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
}

/** Local end of day (23:59:59.999) for a YYYY-MM-DD string, for inclusive range filters. */
export function endOfDateInput(value: string): Date {
  const d = parseDateInput(value);
  d.setHours(23, 59, 59, 999);
  return d;
}

/** Local midnight today. */
export function startOfToday(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
