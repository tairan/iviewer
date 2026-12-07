import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { brotliDecompressSync, inflateSync } from 'node:zlib';

// Only the name table is needed. WOFF2 keeps its untransformed bytes in a
// shared Brotli stream, following the variable-length table directory.
function nameTable(bytes) {
  const signature = bytes.toString('ascii', 0, 4);
  if (signature === 'wOF2') {
    let cursor = 48, offset = 0, nameOffset;
    function base128() {
      let value = 0;
      for (let i = 0; i < 5; i++) {
        const byte = bytes.readUInt8(cursor++);
        value = value * 128 + (byte & 127);
        if (!(byte & 128)) return value;
      }
      throw Error('Invalid WOFF2 table length');
    }
    for (let i = 0; i < bytes.readUInt16BE(12); i++) {
      const flags = bytes.readUInt8(cursor++), tag = flags & 63, transform = flags >>> 6;
      const custom = tag === 63 ? bytes.toString('ascii', cursor, cursor + 4) : '';
      if (tag === 63) cursor += 4;
      const length = base128();
      if (tag === 5 || custom === 'name') nameOffset = offset;
      const transformed = (tag === 10 || tag === 11) ? transform !== 3 : transform !== 0;
      offset += transformed ? base128() : length;
    }
    if (nameOffset !== undefined) return brotliDecompressSync(bytes.subarray(cursor, cursor + bytes.readUInt32BE(20))).subarray(nameOffset);
  } else {
    const woff = signature === 'wOFF';
    for (let i = 0; i < bytes.readUInt16BE(woff ? 12 : 4); i++) {
      const p = woff ? 44 + 20 * i : 12 + 16 * i;
      if (bytes.toString('ascii', p, p + 4) !== 'name') continue;
      const offset = bytes.readUInt32BE(p + (woff ? 4 : 8));
      if (!woff) return bytes.subarray(offset);
      const length = bytes.readUInt32BE(p + 8), table = bytes.subarray(offset, offset + length);
      return length === bytes.readUInt32BE(p + 12) ? table : inflateSync(table);
    }
  }
  throw Error('Missing font name table');
}
function licenseRecord(bytes) {
  const table = nameTable(bytes);
  for (let i = 0; i < table.readUInt16BE(2); i++) {
    const p = 6 + 12 * i;
    if (table.readUInt16BE(p) !== 3 || table.readUInt16BE(p + 6) !== 13) continue;
    const start = table.readUInt16BE(4) + table.readUInt16BE(p + 10);
    return new TextDecoder('utf-16be').decode(table.subarray(start, start + table.readUInt16BE(p + 8))).trim();
  }
  throw Error('Missing font license record');
}
export function fontNotices(engine) {
  const faces = new Map(), known = new Set();
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const fontDir = path.join(engine, 'node_modules/katex/dist/fonts');
  const font = /\.(?:otf|ttf|woff2?)$/i;
  for (const file of fs.readdirSync(fontDir).filter(f => font.test(f)).sort()) {
    const bytes = fs.readFileSync(path.join(fontDir, file)), record = licenseRecord(bytes);
    const face = path.parse(file).name;
    if (!/^KaTeX_/.test(face) || !record.includes('SIL Open Font License, Version 1.1') || (faces.has(face) && faces.get(face) !== record)) throw Error(`Unapproved font license in ${file}`);
    faces.set(face, record);
    known.add(hash(bytes));
  }
  if (faces.size !== 20) throw Error(`Expected 20 licensed KaTeX faces, found ${faces.size}`);
  let external = 0, embedded = 0;
  function check(bytes, file) {
    if (!known.has(hash(bytes))) throw Error(`Unknown font in ${file}`);
  }
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (font.test(file)) { check(fs.readFileSync(file), file); external++; }
      else if (/\.(?:css|html|js)$/.test(file)) {
        for (const match of fs.readFileSync(file, 'utf8').matchAll(/data:(?:font\/[\w.-]+|application\/(?:font-[\w-]+|x-font-[\w-]+));base64,([A-Za-z0-9+/=]+)/gi)) {
          check(Buffer.from(match[1], 'base64'), file); embedded++;
        }
      }
    }
  }
  const dist = path.join(engine, 'dist');
  if (fs.existsSync(dist)) walk(dist);
  console.log(`Audited ${known.size} font assets across ${faces.size} KaTeX faces, ${external} emitted files and ${embedded} inline fonts.`);
  return [...faces].map(([name, record]) => `${name}\n${record}`).join('\n\n');
}
