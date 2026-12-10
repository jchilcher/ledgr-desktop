import * as zlib from 'zlib';

/**
 * Minimal .xlsx reader (no dependency): unzips the workbook and returns each
 * sheet's cells by column letter. Handles shared strings (including rich
 * text), inline strings and formula strings. Enough for brokerage exports.
 */

export interface XlsxSheet {
  name: string;
  /** Rows in order; each row maps column letters ("A", "AB") to the cell's text or number */
  rows: Array<Record<string, string | number>>;
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readZipEntries(buf: Buffer): Map<string, ZipEntry> {
  // End of central directory record: scan back from the end (comment may follow)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not an .xlsx file (zip directory not found)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt .xlsx file');
    const method = buf.readUInt16LE(p + 10);
    // Sizes come from the central directory: local headers may hold zeros (data descriptors)
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localHeaderOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { name, method, compressedSize, localHeaderOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readEntry(buf: Buffer, entry: ZipEntry): string {
  const p = entry.localHeaderOffset;
  if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error('Corrupt .xlsx file');
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const data = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data.toString('utf8');
  if (entry.method === 8) return zlib.inflateRawSync(data).toString('utf8');
  throw new Error(`Unsupported compression in .xlsx (${entry.method})`);
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

/** All text runs of a string item (<t> directly or inside rich-text <r>) */
const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decodeXml(m[1])).join('');

export function readXlsx(buf: Buffer): XlsxSheet[] {
  const entries = readZipEntries(buf);
  const get = (name: string) => {
    const e = entries.get(name);
    return e ? readEntry(buf, e) : null;
  };

  const sharedXml = get('xl/sharedStrings.xml');
  const shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1])) : [];

  const workbook = get('xl/workbook.xml') ?? '';
  const rels = get('xl/_rels/workbook.xml.rels') ?? '';
  const targets = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => {
    const id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
    const target = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
    return [id, target] as [string, string];
  }));

  const sheets: XlsxSheet[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = decodeXml((m[0].match(/\bname="([^"]*)"/) || [])[1] ?? '');
    const rid = (m[0].match(/\br:id="([^"]+)"/) || [])[1];
    const target = rid ? targets.get(rid) : undefined;
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    const xml = get(path);
    if (!xml) continue;
    const rows: XlsxSheet['rows'] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row: Record<string, string | number> = {};
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const inner = c[2] ?? '';
        const col = (attrs.match(/\br="([A-Z]+)\d+"/) || [])[1];
        if (!col) continue;
        const type = (attrs.match(/\bt="([^"]+)"/) || [])[1];
        const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (type === 's' && v !== undefined) row[col] = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') row[col] = textOf(inner);
        else if (type === 'str' && v !== undefined) row[col] = decodeXml(v);
        else if (type === 'b' && v !== undefined) row[col] = v === '1' ? 1 : 0;
        else if (v !== undefined) row[col] = Number.isFinite(Number(v)) ? Number(v) : decodeXml(v);
      }
      rows.push(row);
    }
    sheets.push({ name, rows });
  }
  return sheets;
}
