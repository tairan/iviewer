// @vitest-environment node
import { expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { permits } from '../../scripts/audit-licenses.mjs';
import { fontNotices } from '../../scripts/font-notices.mjs';

it('accepts OFL for known font assets and rejects unrecognized output fonts', () => {
  expect(permits('OFL-1.1')).toBe(false);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iv-fonts-'));
  try {
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'dir');
    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist);
    expect(fontNotices(root)).toContain('KaTeX_Size3-Regular');
    const unknown = path.join(dist, 'unknown.otf');
    fs.writeFileSync(unknown, 'unrecognized font');
    expect(() => fontNotices(root)).toThrow(/Unknown font/);
    fs.unlinkSync(unknown);
    fs.writeFileSync(path.join(dist, 'preview.css'), 'src:url(data:font/woff2;base64,VGVzdA==)');
    expect(() => fontNotices(root)).toThrow(/Unknown font/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

it('provides both pixel densities for every required macOS icon size', () => {
  const catalog = '../macOS/iViewer/Resources/Assets.xcassets/AppIcon.appiconset';
  const { images } = JSON.parse(fs.readFileSync(path.join(catalog, 'Contents.json'), 'utf8'));
  expect(images).toHaveLength(10);
  for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) {
    const entry = images.find(e => e.idiom === 'mac' && e.size === `${size}x${size}` && e.scale === `${scale}x`);
    const png = fs.readFileSync(path.join(catalog, entry.filename));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size * scale, size * scale]);
  }
});
