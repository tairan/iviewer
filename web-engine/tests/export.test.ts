import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { mathmlToOmml, latexToOmml } from '../src/exporter/mathml-to-omml';
import { buildDocx } from '../src/exporter/docx-builder';
import { parseDocument } from '../src/core/parser';
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const a = '<mi>x</mi>',
  b = '<mn>2</mn>',
  c = '<mo>+</mo>';
it.each([
  ['mrow', a + b + c, 'r'],
  ['mtext', 'hello', 't'],
  ['mspace', '', 't'],
  ['mfrac', a + b, 'f'],
  ['msqrt', a, 'rad'],
  ['mroot', a + b, 'deg'],
  ['msup', a + b, 'sSup'],
  ['msub', a + b, 'sSub'],
  ['msubsup', a + b + c, 'sSubSup'],
  ['mover', a + b, 'limUpp'],
  ['munder', a + b, 'limLow'],
  ['munderover', a + b + c, 'limUpp'],
  ['mfenced', a + b, 'd'],
  ['mtable', '<mtr><mtd>' + a + '</mtd></mtr>', 'mr'],
  ['mtd', a, 'e'],
  ['munderover', '<mo>∑</mo>' + a + b, 'nary'],
  ['msubsup', '<mo>∫</mo>' + a + b, 'nary'],
])('converts MathML %s into namespace-valid Word math', (tag, body, expected) => {
  const doc = xml(mathmlToOmml(`<math><${tag}>${body}</${tag}></math>`, true));
  expect(doc.querySelector('parsererror')).toBeNull();
  expect(doc.documentElement.localName).toBe('oMathPara');
  expect(doc.getElementsByTagNameNS('*', expected).length).toBeGreaterThan(0);
});
it('maps F09 code borders, aligned cells and theme metrics into OOXML', async () => {
  const showcase = readFileSync('../fixtures/09-docx-showcase.md', 'utf8');
  const parsed = parseDocument(showcase + '\n\n- first\n  - nested');
  const root = document.createElement('main'); root.append(parsed.fragment);
  root.querySelectorAll('img').forEach(img => img.remove()); // Image bytes are exercised in WebKit.
  const css = document.documentElement.style;
  css.setProperty('--iv-paragraph-gap', '0.75'); css.setProperty('--iv-line-height', '1.5'); css.setProperty('--iv-list-indent', '2');
  try {
    const zip = await JSZip.loadAsync(await buildDocx(root, parsed.tokens, { imageScale: 2, printBackground: true, paperSize: 'A4' }, async () => {}));
    const doc = xml(await zip.file('word/document.xml')!.async('string'));
    const code = [...doc.getElementsByTagName('w:p')].find(p => p.textContent?.includes('const days'))!;
    expect(code.getElementsByTagName('w:pBdr')).toHaveLength(1);
    const cells = [...doc.getElementsByTagName('w:tc')].slice(0,3);
    expect(cells.map(c => c.getElementsByTagName('w:jc')[0].getAttribute('w:val'))).toEqual(['left','center','right']);
    const styles = await zip.file('word/styles.xml')!.async('string');
    expect(styles).toContain('w:after="180"'); expect(styles).toContain('w:line="360"');
    expect(doc.getElementsByTagName('w:ilvl')[1].getAttribute('w:val')).toBe('1');
    expect(await zip.file('word/numbering.xml')!.async('string')).toContain('w:left="960"');
  } finally { for (const key of ['paragraph-gap','line-height','list-indent']) css.removeProperty('--iv-' + key); }
});
it('preserves malformed LaTeX as editable text', () => {
  const doc = xml(latexToOmml('\\invalid{'));
  expect(doc.documentElement.textContent).toContain('\\invalid{');
});
it('builds valid editable paragraphs, headings, tables, lists and math', async () => {
  const parsed = parseDocument(
    '# Title\n\n| X | Y |\n|---|---|\n| a | b |\n\n1. **one**\n2. two\n\n$\\frac{a}{b}$',
  );
  const root = document.createElement('main');
  root.append(parsed.fragment);
  const data = await buildDocx(
    root,
    parsed.tokens,
    { imageScale: 2, printBackground: true, paperSize: 'A4' },
    async () => {},
  );
  const zip = await JSZip.loadAsync(data);
  const content = await zip.file('word/document.xml')!.async('string'),
    doc = xml(content);
  expect(doc.querySelector('parsererror')).toBeNull();
  for (const tag of ['w:tbl', 'm:oMath', 'm:f', 'w:numPr', 'w:b'])
    expect(doc.getElementsByTagName(tag).length).toBeGreaterThan(0);
  expect(content).toContain('Heading1');
});
