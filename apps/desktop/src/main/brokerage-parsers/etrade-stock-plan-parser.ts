import type { RsuSchedule, RsuGrant, RsuVest } from '@ledgr/core';
import type { XlsxSheet } from '../xlsx-reader';

/**
 * E*TRADE Stock Plan "By Benefit Type" expanded export (Restricted Stock sheet).
 *
 * One sheet, rows typed by column A:
 *   Grant           - symbol, grant date (16-MAY-2016), quantities, grant number
 *   Vest Schedule   - one per vest: date (06/01/2026), shares, shares sold for
 *                     taxes, "Paid at Vest" / "Due at Vest"
 *   Tax Withholding - per vest and tax: taxable gain, rate, amount
 *   Totals
 *
 * Several header names repeat ("Granted Qty.", "Vested Qty.", "Tax Status"
 * appear once for grant rows and again for vest rows), so columns are found
 * by position within the right group, not by name alone. The release price
 * sits under a misleading "Dividend Market Value at Release" header; it is
 * taken from the tax rows instead (taxable gain / shares).
 */

const MONTHS: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

/** "16-MAY-2016" or "06/01/2026" -> local midnight (never via new Date(string)) */
export function parseEtradeDate(value: unknown): Date | null {
  const s = String(value ?? '').trim();
  let m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m && MONTHS[m[2].toUpperCase()] !== undefined) return new Date(Number(m[3]), MONTHS[m[2].toUpperCase()], Number(m[1]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
  return null;
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Column letter of the n-th (0-based) header cell with this text */
function columnOf(header: Record<string, string | number>, text: string, occurrence = 0): string | undefined {
  const matches = Object.entries(header)
    .filter(([, v]) => String(v).trim().toLowerCase() === text.toLowerCase())
    .map(([col]) => col)
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return matches[occurrence];
}

export function isEtradeStockPlanExport(sheets: XlsxSheet[]): boolean {
  const header = sheets.find(s => /restricted stock/i.test(s.name))?.rows[0] ?? sheets[0]?.rows[0];
  return !!header && String(header.A ?? '').trim() === 'Record Type' && !!columnOf(header, 'Vest Date') && !!columnOf(header, 'Grant Number');
}

export function parseEtradeStockPlan(sheets: XlsxSheet[]): RsuSchedule {
  const sheet = sheets.find(s => /restricted stock/i.test(s.name)) ?? sheets[0];
  if (!sheet || !isEtradeStockPlanExport([sheet])) {
    throw new Error('This doesn’t look like an E*TRADE Stock Plan “By Benefit Type” expanded export');
  }
  const [header, ...rows] = sheet.rows;
  const col = {
    symbol: columnOf(header, 'Symbol'),
    grantDate: columnOf(header, 'Grant Date'),
    grantGranted: columnOf(header, 'Granted Qty.', 0),
    grantVested: columnOf(header, 'Vested Qty.', 0),
    grantUnvested: columnOf(header, 'Unvested Qty.'),
    estValue: columnOf(header, 'Est. Market Value'),
    grantNumber: columnOf(header, 'Grant Number'),
    type: columnOf(header, 'Type'),
    vestDate: columnOf(header, 'Vest Date'),
    vestShares: columnOf(header, 'Granted Qty.', 1),
    vestVested: columnOf(header, 'Vested Qty.', 1),
    withheld: columnOf(header, 'Shares Traded for taxes'),
    taxStatus: columnOf(header, 'Tax Status', 1) ?? columnOf(header, 'Tax Status', 0),
    period: columnOf(header, 'Vest Period'),
    taxableGain: columnOf(header, 'Taxable Gain'),
    releaseValue: columnOf(header, 'Dividend Market Value at Release'),
  };
  for (const [k, v] of Object.entries(col)) {
    if (!v && !['releaseValue', 'type', 'estValue', 'taxStatus'].includes(k)) throw new Error(`E*TRADE export is missing the “${k}” column`);
  }
  const get = (row: Record<string, string | number>, c?: string) => (c ? row[c] : undefined);

  const grants: RsuGrant[] = [];
  const vests: RsuVest[] = [];
  const vestByKey = new Map<string, RsuVest>();
  const taxableByVest = new Map<string, number>();
  let estValue = 0;
  let unvestedTotal = 0;

  for (const row of rows) {
    const kind = String(row.A ?? '').trim();
    const grantNumber = String(get(row, col.grantNumber) ?? '').trim();
    if (kind === 'Grant') {
      const grantDate = parseEtradeDate(get(row, col.grantDate));
      if (!grantDate || !grantNumber) continue;
      const type = String(get(row, col.type) ?? 'RSU');
      if (type && !/RSU|RS|PSU|RESTRICTED/i.test(type)) continue;
      grants.push({
        grantNumber,
        symbol: String(get(row, col.symbol) ?? '').trim().toUpperCase(),
        grantDate,
        granted: num(get(row, col.grantGranted)),
        vested: num(get(row, col.grantVested)),
        unvested: num(get(row, col.grantUnvested)),
      });
      estValue += num(get(row, col.estValue));
      unvestedTotal += num(get(row, col.grantUnvested));
    } else if (kind === 'Vest Schedule') {
      const date = parseEtradeDate(get(row, col.vestDate));
      if (!date || !grantNumber) continue;
      const status = String(get(row, col.taxStatus) ?? '');
      const vested = num(get(row, col.vestVested));
      const vest: RsuVest = {
        grantNumber,
        date,
        shares: num(get(row, col.vestShares)),
        sharesWithheld: num(get(row, col.withheld)),
        releasePrice: null,
        paid: /paid/i.test(status) || (vested > 0 && !/due/i.test(status)),
      };
      vests.push(vest);
      vestByKey.set(`${grantNumber}|${num(get(row, col.period))}`, vest);
    } else if (kind === 'Tax Withholding') {
      const key = `${grantNumber}|${num(get(row, col.period))}`;
      // Every tax line repeats the same taxable gain for the vest
      if (!taxableByVest.has(key)) taxableByVest.set(key, num(get(row, col.taxableGain)));
    }
  }

  // Release price = taxable gain / shares, matched to each vest by its period
  for (const [key, gain] of taxableByVest) {
    const v = vestByKey.get(key);
    if (v && v.paid && gain > 0 && v.shares > 0) v.releasePrice = Math.round((gain / v.shares) * 100) / 100;
  }

  return {
    grants,
    vests: vests.sort((a, b) => a.date.getTime() - b.date.getTime()),
    exportPrice: unvestedTotal > 0 ? Math.round((estValue / unvestedTotal) * 100) / 100 : null,
  };
}
