import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import {
  defaults,
  type NativeToWebMessage,
  type WebToNativeMessage,
  type TocItem,
} from '../../src/core/bridge';
import { themes } from '../../src/themes';
const fixture = (name: string) => readFileSync('../fixtures/' + name, 'utf8');
const gfm = '01-gfm-basics.md',
  diagrams = '02-diagrams-all.md',
  showcase = '09-docx-showcase.md';
declare global {
  interface Window {
    replies: WebToNativeMessage[];
    previousDiagram?: Element;
  }
}
const dispatch = (p: Page, msg: NativeToWebMessage) =>
  p.evaluate((m) => window.__IVIEWER__.dispatch(m), msg);
async function render(p: Page, file: string, baseDir = '') {
  await dispatch(p, {
    type: 'renderDocument',
    payload: { docId: file, path: file, baseDir, markdown: fixture(file), annotations: [] },
  });
}
async function messages<T extends WebToNativeMessage['type']>(p: Page, type: T) {
  const replies = await p.evaluate(() => window.replies);
  return replies.filter((m): m is Extract<WebToNativeMessage, { type: T }> => m.type === type);
}
async function exported(p: Page, format: 'docx' | 'html', imageScale = 2) {
  await dispatch(p, {
    type: 'exportRequest',
    requestId: 'export',
    payload: { format, options: { imageScale, paperSize: 'A4', printBackground: true } },
  });
  const direct = (await messages(p, 'exportResponse')).at(-1);
  if (direct) {
    expect(direct.payload.ok, direct.payload.error).toBe(true);
    return Buffer.from(direct.payload.base64!, 'base64');
  }
  const complete = (await messages(p, 'exportComplete')).at(-1)!,
    chunks = await messages(p, 'exportChunk');
  expect(chunks.length).toBe(complete.payload.chunkCount);
  return Buffer.concat(
    chunks.map((c, i) => {
      expect(c.payload.index).toBe(i);
      return Buffer.from(c.payload.base64, 'base64');
    }),
  );
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.replies = [];
    Object.defineProperty(window, 'webkit', {
      configurable: true,
      value: {
        messageHandlers: {
          iviewerBridge: { postMessage: (m: WebToNativeMessage) => window.replies.push(m) },
        },
      },
    });
  });
  await page.route('**/04-local-assets/images/arch.png', (r) =>
    r.fulfill({ path: '../fixtures/04-local-assets/images/arch.png', contentType: 'image/png' }),
  );
  await page.goto('/');
  await expect.poll(() => messages(page, 'ready')).toHaveLength(1);
});
test('L2-01 GFM layout, highlighting and copy', async ({ page }) => {
  await render(page, gfm);
  const card = page.locator('details.frontmatter');
  await card.locator('summary').click();
  await expect(card.locator('dl')).toContainText('Editorial handbook');
  await expect(page.locator('table th')).toHaveCount(3);
  await expect(page.locator('input:checked')).toHaveCount(1);
  await expect(page.locator('.alert')).toHaveCount(5);
  await expect(page.locator('.shiki')).toHaveCount(12);
  await expect(page.locator('.shiki span[style]').first()).toBeVisible();
  const block = page.locator('[data-language=swift]');
  await block.hover();
  await block.getByRole('button', { name: 'Copy' }).click();
  expect((await messages(page, 'copyText')).at(-1)?.payload.text).toBe('let pages = 32');
  await expect(block.getByText('Copied')).toBeVisible();
});
test('L2-02 math isolates malformed input', async ({ page }) => {
  await render(page, '03-math-latex.md');
  await expect(page.locator('.katex')).toHaveCount(5);
  await expect(page.locator('.math-error')).toContainText('invalidcommand');
  await expect(page.getByText('The following paragraph must remain readable.')).toBeVisible();
});
test('L2-03 all diagram engines render visible local SVG', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await render(page, diagrams);
  const blocks = page.locator('figure');
  await expect(blocks).toHaveCount(18);
  for (const b of await blocks.all()) {
    await b.scrollIntoViewIfNeeded();
    const svg = b.locator(':scope > svg');
    await expect(svg).toBeVisible();
    const bounds = await svg.boundingBox();
    expect(bounds!.width).toBeGreaterThan(0);
    expect(bounds!.height).toBeGreaterThan(0);
    await expect(svg.locator('path,rect,polygon,circle,ellipse,line,polyline').first()).toBeAttached();
  }
  await expect(page.locator('[data-type="infographic"] svg')).toContainText('Publish');
  await expect(page.locator('[data-type="plantuml"] svg').nth(0)).toContainText('Submission sequence');
  await expect(page.locator('[data-type="plantuml"] svg').nth(1)).toContainText('Document');
  await expect(page.locator('[data-type="plantuml"] svg').nth(2)).toContainText('Prepare draft');
  await expect(page.locator('[data-type="plantuml"] svg').nth(3)).toContainText('Published');
  await expect(page.locator('[data-type="plantuml"] svg').nth(4)).toContainText('Publication');
  await expect(page.locator('[data-type="echarts"] svg')).toContainText('Publication stages');
  await expect(page.locator('[data-type="svg"] svg')).toContainText('Offline SVG');
  expect(errors).toEqual([]);
});
test('L2-04 lightbox zoom, SVG and PNG save', async ({ page }) => {
  await render(page, diagrams);
  await page.locator('figure > svg').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('.lightbox-stage').hover();
  await page.mouse.wheel(0, -160);
  const transform = () => dialog.locator('.lightbox-stage > svg').evaluate((el) => el.style.transform);
  await expect.poll(transform).not.toContain('scale(1)');
  await dialog.getByRole('button', { name: '1:1' }).click();
  expect(await transform()).toContain('scale(1)');
  for (const label of ['SVG', 'PNG']) {
    await dialog.getByRole('button', { name: 'Save ' + label }).click();
    await expect
      .poll(async () => (await messages(page, 'saveImage')).at(-1)?.payload.filename)
      .toMatch(new RegExp('\\.' + label + '$', 'i'));
    const data = Buffer.from((await messages(page, 'saveImage')).at(-1)!.payload.base64, 'base64');
    if (label === 'SVG') expect(data.toString()).toContain('<svg');
    else expect(data.subarray(1, 4).toString()).toBe('PNG');
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});
test('PlantUML lightbox saves SVG and PNG', async ({ page }) => {
  await render(page, diagrams);
  const sequence = page.locator('[data-type="plantuml"]').first();
  await sequence.scrollIntoViewIfNeeded();
  await expect(sequence.locator(':scope > svg')).toBeVisible();
  await sequence.locator(':scope > svg').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const label of ['SVG', 'PNG']) {
    await dialog.getByRole('button', { name: 'Save ' + label }).click();
    await expect.poll(async () => (await messages(page, 'saveImage')).at(-1)?.payload.filename).toMatch(new RegExp('\\.' + label + '$', 'i'));
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});
async function renderText(page: Page, markdown: string) {
  await dispatch(page, { type: 'renderDocument', payload: { docId: 'draft', path: '', baseDir: '', markdown, annotations: [] } });
}
test('Parent-relative images load inside the WebKit preview workspace', async ({ page }) => {
  await page.evaluate(() => history.replaceState(null, '', '/fixtures/08-edge-cases/draft.md'));
  await renderText(page, '![arch](../04-local-assets/images/arch.png)\n![denied](../../../etc/passwd)');
  await expect.poll(() => page.locator('main img').first().evaluate(i => (i as HTMLImageElement).naturalWidth)).toBe(192);
  await expect(page.locator('main img').last()).not.toHaveAttribute('src', /.+/);
});
test('Next hydrates the second DOT diagram before it enters the viewport', async ({ page }) => {
  await renderText(page, '```dot\ngraph { First }\n```\n\n' + 'paragraph\n\n'.repeat(120) + '```dot\ngraph { Second }\n```');
  const last = page.locator('figure').last();
  await expect(last.locator('svg')).toHaveCount(0);
  await page.locator('figure > svg').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.lightbox-stage svg')).toContainText('Second');
  await expect(last.locator('svg')).toContainText('Second');
});
test('Reload restores active case-sensitive search and republishes its count', async ({ page }) => {
  const markdown = 'term Term term';
  await renderText(page, markdown);
  for (const action of ['find','next'] as const) await dispatch(page, { type: 'search', payload: { query: 'term', caseSensitive: true, action } });
  await dispatch(page, { type: 'updateDocument', payload: { docId: 'draft', markdown: markdown + ' term' } });
  await expect(page.locator('mark.iv-search-hit')).toHaveCount(3);
  await expect(page.locator('mark.iv-search-hit').nth(1)).toHaveClass(/iv-search-active/);
  expect((await messages(page, 'searchResult')).at(-1)?.payload).toEqual({ current: 2, total: 3 });
});
for (const trigger of ['scroll', 'next', 'prev'] as const) {
  test(`Deferred Shiki preserves live search after ${trigger} into an offscreen fence`, async ({ page }) => {
    const markdown = 'CheckCase\n\n' + ('paragraph '.repeat(900) + '\n\n').repeat(60)
      + '```js\nconst CheckCase = 1; // checkcase\n```';
    const search = (action: 'find' | 'next' | 'prev') => dispatch(page, {
      type: 'search', payload: { query: 'CheckCase', caseSensitive: true, action },
    });
    await renderText(page, markdown);
    await search('find');
    // Keep the fence last for Previous so navigation wraps directly from the first match.
    const updated = trigger === 'prev' ? 'CheckCase\n\n' + markdown : markdown + '\n\nCheckCase';
    await dispatch(page, { type: 'updateDocument', payload: { docId: 'draft', markdown: updated } });
    const block = page.locator('.code-block');
    const marks = page.locator('main mark.iv-search-hit:visible');
    await expect(block.locator('.shiki')).toHaveCount(0);
    await expect(block.locator('pre mark')).toHaveText('CheckCase');
    await expect(marks).toHaveCount(3);
    const before = (await messages(page, 'searchResult')).length;
    if (trigger === 'scroll') {
      await block.scrollIntoViewIfNeeded();
      await expect(block.locator('.shiki')).toBeVisible();
      await expect.poll(async () => (await messages(page, 'searchResult')).length).toBeGreaterThan(before);
    }
    await search(trigger === 'prev' ? 'prev' : 'next');
    expect(await block.locator('.shiki mark.iv-search-active').allTextContents()).toEqual(['CheckCase']);
    await expect(marks).toHaveText(['CheckCase', 'CheckCase', 'CheckCase']);
    const current = trigger === 'prev' ? 3 : 2;
    expect((await messages(page, 'searchResult')).at(-1)?.payload).toEqual({ current, total: await marks.count() });
    await search('prev');
    await expect(marks.nth(current - 2)).toHaveClass(/iv-search-active/);
  });
}
test('Delimiter-only deck is detected and navigates three pages', async ({ page }) => {
  await renderText(page, '# One\n\n---\n\n# Two\n\n---\n\n# Three');
  expect((await messages(page, 'tocUpdated')).at(-1)?.payload.hasSlidev).toBe(true);
  await dispatch(page, { type: 'setViewMode', payload: { mode: 'slidev' } });
  await expect(page.locator('main h1')).toHaveText('One');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('main h1')).toHaveText('Two');
  await page.keyboard.press('Space');
  await expect(page.locator('.slide-controls output')).toHaveText('3 / 3');
});
test('Chinese diagram errors and metadata use the selected language', async ({ page }) => {
  await dispatch(page, { type: 'setPreferences', payload: { ...defaults, language: 'zh-Hans' } });
  await renderText(page, '---\ntitle: X\n---\n```drawio\ninvalid\n```');
  await expect(page.locator('.diagram-error summary')).toContainText('查看源码');
  await expect(page.locator('.frontmatter summary')).toHaveText('文档元数据');
});
test('Print media honors background preference in WebKit', async ({ page }) => {
  await render(page, gfm);
  await page.emulateMedia({ media: 'print' });
  for (const enabled of [false, true]) {
    await dispatch(page, { type: 'setPreferences', payload: { ...defaults, theme: 'github-dark', printBackground: enabled } });
    await expect(page.locator('html')).toHaveAttribute('data-print-background', String(enabled));
    expect(await page.locator('th').first().evaluate(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)')).toBe(!enabled);
    await expect(page.locator('html')).toHaveCSS('color-scheme', enabled ? 'dark' : 'light');
    if (!enabled) {
      await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      for (const selector of ['h1', '.shiki span[style]']) {
        await expect(page.locator(selector).first()).toHaveCSS('color', 'rgb(17, 24, 39)');
      }
    }
  }
});
test('L2-05 highlighted read-only Markdown source', async ({ page }) => {
  await render(page, gfm);
  await dispatch(page, { type: 'setViewMode', payload: { mode: 'raw' } });
  const raw = page.locator('.raw-view');
  await expect(raw.locator('.line').nth(6)).toContainText('# Editorial');
  expect(
    await raw
      .locator('.line')
      .first()
      .evaluate((el) => getComputedStyle(el, '::before').content),
  ).toContain('counter');
  await expect(raw.locator('[style]').first()).toBeVisible();
  await dispatch(page, { type: 'setViewMode', payload: { mode: 'rendered' } });
  await expect(page.locator('main h1')).toContainText('Editorial handbook');
});
test('L2-06 outline, scroll spy, full-text navigation and collapsed metadata', async ({ page }) => {
  await render(page, gfm);
  let item: TocItem | undefined = (await messages(page, 'tocUpdated')).at(-1)!.payload.items[0];
  for (let level = 1; level <= 6; level++) {
    expect(item?.level).toBe(level);
    item = item?.children[0];
  }
  await page.locator('h6').evaluate((el) => el.scrollIntoView());
  await expect
    .poll(async () => (await messages(page, 'activeHeadingChanged')).at(-1)?.payload.slug)
    .toBe('units');
  const search = (query: string, action: 'next' | 'prev' | 'find' | 'clear', caseSensitive = false) =>
    dispatch(page, { type: 'search', payload: { query, caseSensitive, action } });
  await search('edition', 'find');
  await expect(page.locator('.iv-search-hit')).toHaveCount(4);
  await search('edition', 'next');
  expect((await messages(page, 'searchResult')).at(-1)?.payload).toEqual({ total: 4, current: 2 });
  await search('edition', 'prev');
  expect((await messages(page, 'searchResult')).at(-1)?.payload.current).toBe(1);
  await search('Edition', 'find', true);
  await expect(page.locator('.iv-search-hit')).toHaveCount(1);
  await search('Lin', 'find');
  await expect(page.locator('details.frontmatter')).toHaveAttribute('open', '');
  await search('', 'clear');
  await expect(page.locator('.iv-search-hit')).toHaveCount(0);
});
test('L2-07 live reload preserves the viewport and SVG node identity', async ({ page }) => {
  await render(page, diagrams);
  for (const b of await page.locator('figure').all()) {
    await b.scrollIntoViewIfNeeded();
    await expect(b.locator('svg')).toBeVisible();
  }
  const anchor = page.locator('[data-type=graphviz]').first();
  await anchor.evaluate((el) => {
    el.scrollIntoView();
    window.previousDiagram = el.querySelector('svg')!;
  });
  const before = (await anchor.boundingBox())!.y;
  await dispatch(page, {
    type: 'updateDocument',
    payload: { docId: diagrams, markdown: fixture(diagrams) + '\n\nNew final paragraph.' },
  });
  await expect(page.getByText('New final paragraph.')).toBeAttached();
  expect(Math.abs((await anchor.boundingBox())!.y - before)).toBeLessThan(24);
  expect(await anchor.evaluate((el) => el.querySelector('svg') === window.previousDiagram)).toBe(true);
});
test('L2-08 theme palettes, contrast, widths and zoom', async ({ page }) => {
  await render(page, '08-edge-cases/wide-table.md');
  const widths = [680, 820, 1080, undefined],
    zooms = [0.5, 1, 1.5, 2];
  for (const [i, theme] of Object.keys(themes).entries()) {
    const contentWidth = widths[i % 4],
      zoom = zooms[i % 4];
    await dispatch(page, {
      type: 'setPreferences',
      payload: { ...defaults, theme, contentWidth, zoom },
    });
    const values = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement),
        s = getComputedStyle(document.body);
      return {
        width: css.getPropertyValue('--iv-content-max-width'),
        bg: css.getPropertyValue('--iv-bg'),
        zoom: css.getPropertyValue('--iv-zoom'),
        fg: s.color,
        bgColor: s.backgroundColor,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(values.bg).toBe(themes[theme][0]);
    expect(values.width).toBe(contentWidth ? contentWidth + 'px' : '100%');
    expect(+values.zoom).toBe(zoom);
    expect(values.overflow).toBeLessThanOrEqual(0);
    const luminance = (s: string) =>
      s
        .match(/\d+/g)!
        .slice(0, 3)
        .map(Number)
        .map((n) => n / 255)
        .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
        .reduce((sum, n, j) => sum + n * [0.2126, 0.7152, 0.0722][j], 0);
    const [a, b] = [luminance(values.fg), luminance(values.bgColor)].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});
test('L2-09 DOCX native tables, math, headings and each embedded PNG', async ({ page }) => {
  await render(page, showcase);
  const zip = await JSZip.loadAsync(await exported(page, 'docx')),
    xml = await zip.file('word/document.xml')!.async('string');
  const counts = await page.evaluate((s) => {
    const d = new DOMParser().parseFromString(s, 'application/xml');
    return ['parsererror', 'm:oMath', 'w:tbl', 'w:drawing'].map((t) => d.getElementsByTagName(t).length);
  }, xml);
  expect(counts).toEqual([0, 2, 1, 3]);
  expect(xml).toContain('Heading1');
  expect(xml).toMatch(/<w:pBdr>[\s\S]*?<\/w:pBdr>[^<]*(?:<[^>]+>)*const/);
  const aligned = await page.evaluate(s => Array.from(new DOMParser().parseFromString(s, 'application/xml').getElementsByTagName('w:tc')).map(cell => cell.getElementsByTagName('w:jc')[0]?.getAttribute('w:val')), xml);
  expect(aligned).toEqual(['left','center','right','left','center','right','left','center','right']);
  expect(await zip.file('word/styles.xml')!.async('string')).toMatch(/<w:spacing[^>]+w:line="396"/);
  expect(await zip.file('word/numbering.xml')!.async('string')).toMatch(/<w:ind[^>]+w:hanging="240"/);
  const media = zip.file(/^word\/media\/.*\.png$/);
  expect(media).toHaveLength(3);
  const sizes = [];
  for (const file of media) {
    const b = await file.async('nodebuffer');
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    expect(b.readUInt32BE(16)).toBeGreaterThan(0);
    expect(b.readUInt32BE(20)).toBeGreaterThan(0);
    sizes.push([b.readUInt32BE(16), b.readUInt32BE(20)]);
  }
  expect(sizes).toContainEqual([384, 128]);
  const higher = await JSZip.loadAsync(await exported(page, 'docx', 3));
  const dimensions = await Promise.all(higher.file(/^word\/media\/.*\.png$/).map(async file => {
    const png = await file.async('nodebuffer');
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  }));
  expect(dimensions).toContainEqual([576, 192]);
});
test('Export from source view hydrates every offscreen diagram', async ({ page }) => {
  await render(page, diagrams);
  await dispatch(page, { type: 'setViewMode', payload: { mode: 'raw' } });
  const zip = await JSZip.loadAsync(await exported(page, 'docx'));
  const media = zip.file(/^word\/media\/.*\.png$/);
  expect(media).toHaveLength(18);
  for (const f of media) {
    const b = await f.async('nodebuffer');
    expect(b.readUInt32BE(16)).toBeGreaterThan(1);
    expect(b.readUInt32BE(20)).toBeGreaterThan(1);
  }
  await expect(page.locator('.raw-view')).toBeVisible();
  const html = (await exported(page, 'html')).toString();
  const bounds = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    return doc.querySelector('main')?.style.left;
  }, html);
  expect(bounds).toBe('');
});
test('Large HTML exports reassemble from ordered Swift bridge chunks', async ({ page }) => {
  const markdown = '# Long document\n\n' + '段落 '.repeat(310000) + 'END_OF_DOCUMENT';
  await dispatch(page, {
    type: 'renderDocument',
    payload: { docId: 'large', path: '', baseDir: '', annotations: [], markdown },
  });
  const html = (await exported(page, 'html')).toString('utf8');
  expect(await messages(page, 'exportComplete')).toHaveLength(1);
  expect(html).toContain(markdown.split('\n\n')[1]);
});
test('Rich-text export includes styled HTML, embedded imagery and a plain-text fallback', async ({
  page,
}) => {
  await render(page, showcase);
  await dispatch(page, {
    type: 'exportRequest',
    requestId: 'clipboard',
    payload: {
      format: 'richText',
      options: { imageScale: 2, paperSize: 'Letter', printBackground: false },
    },
  });
  const msg = (await messages(page, 'copyText')).at(-1)!;
  expect(msg.payload.text).toContain('交付范围');
  expect(msg.payload.html).toContain('data:image/png;base64,');
  expect(msg.payload.html).toContain('font-family:');
  expect(msg.payload.html).toContain('<table');
});
test('L2-10 standalone HTML opens with all assets offline', async ({ page, browser }) => {
  await render(page, showcase);
  const html = (await exported(page, 'html')).toString();
  const context = await browser.newContext({ offline: true });
  try {
    const offline = await context.newPage(),
      requests: string[] = [],
      errors: string[] = [];
    offline.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    offline.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await offline.setContent(html);
    await offline.evaluate(() => document.fonts.ready.then(() => true));
    await expect(offline.locator('style')).toBeAttached();
    await expect(offline.locator('figure > svg')).toHaveCount(2);
    await expect(offline.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    expect(await offline.locator('img').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(
      192,
    );
    await expect(offline.locator('.katex')).toHaveCount(2);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
test('L2-11 annotations survive three inserted lines and export review Markdown', async ({ page }) => {
  await render(page, gfm);
  await dispatch(page, { type: 'setRemarkMode', payload: { enabled: true } });
  for (const [selector, comment] of [
    ['h2', 'Expand this section'],
    ['p strong', 'Keep emphasis'],
  ]) {
    await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = getSelection()!;
        sel.removeAllRanges();
        sel.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
    await page.getByRole('textbox', { name: 'Comment' }).fill(comment);
    await page.getByRole('button', { name: 'Add Comment' }).click();
  }
  const original = (await messages(page, 'annotationMutated')).flatMap(m => m.payload.upserts ?? []);
  expect(original).toHaveLength(2);
  await dispatch(page, {
    type: 'updateDocument',
    payload: {
      docId: gfm,
      markdown: fixture(gfm).replace('# Editorial', 'Inserted paragraph.\n\n\n# Editorial'),
    },
  });
  await expect(page.locator('.iv-annotation')).toHaveCount(2);
  const positions = (await messages(page, 'annotationMutated')).at(-1)!.payload.positions!;
  const updated = original.map(note => ({ ...note, position: positions[note.id] }));
  const review = await page.evaluate(() => window.__IVIEWER__.exportAnnotationsMarkdown!());
  for (const [i, a] of updated.entries()) {
    expect(a.position.start).toBeGreaterThan(original[i].position.start);
    expect(await page.locator(`[data-annotation="${a.id}"]`).textContent()).toBe(a.quote.exact);
    expect(review).toContain('> ' + a.quote.exact);
    expect(review).toContain(a.comment);
  }
});
test('L2-12 Slidev deck navigation and rendered slides', async ({ page }) => {
  await render(page, '05-slidev-deck.md');
  expect((await messages(page, 'tocUpdated')).at(-1)?.payload.hasSlidev).toBe(true);
  await dispatch(page, { type: 'setViewMode', payload: { mode: 'slidev' } });
  const counter = page.locator('.slide-controls output');
  for (let i = 1; i <= 5; i++) {
    await expect(counter).toHaveText(`${i} / 5`);
    if (i === 3) await expect(page.locator('.shiki')).toBeVisible();
    if (i === 4) await expect(page.locator('figure svg')).toBeVisible();
    if (i < 5) await page.keyboard.press(i === 2 ? 'Space' : 'ArrowRight');
  }
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText('4 / 5');
  await page.keyboard.press('Escape');
  await expect(counter).toBeHidden();
  await expect(page.locator('main h1')).toHaveCount(5);
});
test('Disabled diagram engines fall back to highlighted source blocks', async ({ page }) => {
  await dispatch(page, { type: 'setPreferences', payload: { ...defaults, disabledDiagrams: ['plantuml', 'echarts', 'svg'] } });
  await renderText(page, '```plantuml\nA --> B\n```\n\n```echarts\n{}\n```\n\n```svg\n<svg/>\n```');
  await expect(page.locator('.diagram-block')).toHaveCount(0);
  await expect(page.locator('.code-block')).toHaveCount(3);
});

test('L2-13 sanitized content, scoped assets, empty documents and isolated failures', async ({
  page,
}) => {
  await render(page, '06-xss-security.md', '/documents');
  expect(await page.evaluate(() => '__xss' in window)).toBe(false);
  await expect(
    page.locator(
      'main script, main [onerror],main [onload],main [href^="javascript:"],main img[src*="passwd"]',
    ),
  ).toHaveCount(0);
  await expect(page.locator('img').last()).not.toHaveAttribute('src', /.+/);
  await render(page, '08-edge-cases/empty.md');
  await expect(page.locator('main')).toContainText('empty');
  await render(page, '08-edge-cases/broken-diagrams.md');
  await expect(page.locator('figure')).toHaveCount(10);
  for (const b of await page.locator('figure').all()) {
    await b.scrollIntoViewIfNeeded();
    await expect(b.locator('.diagram-error summary')).toContainText('View source');
  }
  await expect(page.locator('main')).toContainText('final paragraph survives');
});
