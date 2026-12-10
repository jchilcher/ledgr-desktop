import * as zlib from 'zlib'
import { readXlsx } from '../xlsx-reader'
import { parseEtradeStockPlan, isEtradeStockPlanExport, parseEtradeDate } from '../brokerage-parsers/etrade-stock-plan-parser'

/** Build a minimal .xlsx (zip) in memory: deflated entries, shared strings, one sheet */
function buildXlsx(sheetName: string, rows: Array<Record<string, string | number>>): Buffer {
  const strings: string[] = []
  const si = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1 } return i }
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const sheetRows = rows.map((r, i) => `<row r="${i + 1}">${Object.entries(r).map(([col, v]) =>
    typeof v === 'number' ? `<c r="${col}${i + 1}"><v>${v}</v></c>` : `<c r="${col}${i + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')
  const files: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns:r="r"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1" /></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`,
    'xl/sharedStrings.xml': `<sst>${strings.map(s => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
  }
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content, 'utf8')
    const data = zlib.deflateRawSync(raw)
    const nameBuf = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8)
    // sizes left as zero in the local header (data-descriptor style), as some exporters do
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10)
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}

// Header row laid out like the real export, including repeated names
const HEADER: Record<string, string> = {
  A: 'Record Type', B: 'Symbol', C: 'Grant Date', E: 'Granted Qty.', G: 'Vested Qty.', H: 'Unvested Qty.',
  K: 'Est. Market Value', L: 'Grant Number', P: 'Type', R: 'Status', S: 'Vest Period', T: 'Vest Date',
  V: 'Granted Qty.', Z: 'Vested Qty.', AL: 'Tax Status', AM: 'Shares Traded for taxes', AN: 'Tax Status',
  AO: 'Tax Description', AP: 'Taxable Gain', AQ: 'Effective Tax Rate', AR: 'Withholding Amount', BF: 'Dividend Market Value at Release',
}

// Synthetic grant: 120 shares over 12 quarters; two paid vests, two upcoming
const ROWS = [
  HEADER,
  { A: 'Grant', B: 'XYZ', C: '03-MAR-2026', E: 120, G: 20, H: 100, K: 5000, L: '900001', P: 'RSU', R: 'ACCEPTED' },
  { A: 'Vest Schedule', L: '900001', S: 1, T: '06/01/2026', V: 10, Z: 10, AM: 4, AN: 'Paid at Vest', BF: 45.5 },
  { A: 'Tax Withholding', L: '900001', S: 1, AO: 'Federal', AP: 455, AQ: '22%', AR: 100.1 },
  { A: 'Tax Withholding', L: '900001', S: 1, AO: 'State', AP: 455, AQ: '3%', AR: 13.65 },
  { A: 'Vest Schedule', L: '900001', S: 2, T: '09/01/2026', V: 10, Z: 10, AM: 4, AN: 'Paid at Vest', BF: 52 },
  { A: 'Tax Withholding', L: '900001', S: 2, AO: 'Federal', AP: 520, AQ: '22%', AR: 114.4 },
  { A: 'Vest Schedule', L: '900001', S: 3, T: '12/01/2026', V: 10, Z: 0, AM: 0, AN: 'Due at Vest', BF: 0 },
  { A: 'Vest Schedule', L: '900001', S: 4, T: '03/01/2027', V: 10, Z: 0, AM: 0, AN: 'Due at Vest', BF: 0 },
  { A: 'Totals', H: 100, K: 5000 },
]

describe('E*TRADE stock plan export', () => {
  it('reads an .xlsx whose local headers carry no sizes', () => {
    const sheets = readXlsx(buildXlsx('Restricted Stock', ROWS))
    expect(sheets).toHaveLength(1)
    expect(sheets[0].name).toBe('Restricted Stock')
    expect(sheets[0].rows[0].AM).toBe('Shares Traded for taxes')
    expect(sheets[0].rows[2].T).toBe('06/01/2026')
  })

  it('parses grants and vests by position despite repeated header names', () => {
    const sheets = readXlsx(buildXlsx('Restricted Stock', ROWS))
    expect(isEtradeStockPlanExport(sheets)).toBe(true)
    const s = parseEtradeStockPlan(sheets)
    expect(s.grants).toEqual([{ grantNumber: '900001', symbol: 'XYZ', grantDate: new Date(2026, 2, 3), granted: 120, vested: 20, unvested: 100 }])
    expect(s.vests.map(v => [v.date, v.shares, v.sharesWithheld, v.paid])).toEqual([
      [new Date(2026, 5, 1), 10, 4, true],
      [new Date(2026, 8, 1), 10, 4, true],
      [new Date(2026, 11, 1), 10, 0, false],
      [new Date(2027, 2, 1), 10, 0, false],
    ])
    // release price from taxable gain / shares, matching the mislabeled column
    expect(s.vests[0].releasePrice).toBe(45.5)
    expect(s.vests[1].releasePrice).toBe(52)
    expect(s.exportPrice).toBe(50)
  })

  it('parses both date styles as local dates', () => {
    expect(parseEtradeDate('16-MAY-2016')).toEqual(new Date(2016, 4, 16))
    expect(parseEtradeDate('06/01/2026')).toEqual(new Date(2026, 5, 1))
    expect(parseEtradeDate('2026-06-01')).toBeNull()
  })

  it('rejects other spreadsheets', () => {
    const other = readXlsx(buildXlsx('Sheet1', [{ A: 'Date', B: 'Amount' }, { A: '01/01/2026', B: 5 }]))
    expect(isEtradeStockPlanExport(other)).toBe(false)
    expect(() => parseEtradeStockPlan(other)).toThrow(/E\*TRADE/)
  })
})
