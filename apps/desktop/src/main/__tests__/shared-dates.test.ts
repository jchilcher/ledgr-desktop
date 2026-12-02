import { toDateInputValue, parseDateInput, endOfDateInput, startOfToday } from '../../shared/dates';

describe('shared date helpers', () => {
  it('parses YYYY-MM-DD as local midnight, not UTC', () => {
    const d = parseDateInput('2026-02-09');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 1, 9, 0]);
  });

  it('formats the local calendar date, even late in the evening', () => {
    expect(toDateInputValue(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
    expect(toDateInputValue('2026-03-04')).toBe('2026-03-04');
    expect(toDateInputValue('not a date')).toBe('');
  });

  it('round-trips through parse and format', () => {
    expect(toDateInputValue(parseDateInput('2024-02-29'))).toBe('2024-02-29');
  });

  it('gives an inclusive end of day for range filters', () => {
    const end = endOfDateInput('2026-01-31');
    expect(end.getTime()).toBe(new Date(2026, 0, 31, 23, 59, 59, 999).getTime());
    expect(new Date(2026, 0, 31, 15).getTime()).toBeLessThanOrEqual(end.getTime());
  });

  it('startOfToday is local midnight', () => {
    const t = startOfToday();
    expect([t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds()]).toEqual([0, 0, 0, 0]);
  });
});
