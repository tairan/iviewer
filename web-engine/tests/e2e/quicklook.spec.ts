import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const context: { renderQuickLookHTML?: (source: string, options: { truncated: boolean; filename: string }) => string } = {};
runInNewContext(readFileSync('dist/quicklook/quicklook-ssr.js', 'utf8'), context);
const fixture = (name: string) => readFileSync('../fixtures/' + name, 'utf8');

test('Static Quick Look reply renders offline in dark mode', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => { if (!r.url().startsWith('data:')) requests.push(r.url()); });
  await page.emulateMedia({ colorScheme: 'dark' });
  const render = (name: string, truncated = false) => page.setContent(context.renderQuickLookHTML!(fixture(name), { truncated, filename: name }));
  await render('01-gfm-basics.md');
  await expect(page.locator('details')).toHaveCount(1);
  await expect(page.locator('input:checked')).toHaveCount(1);
  await expect(page.locator('table')).toHaveCount(1);
  await expect(page.locator('.alert')).toHaveCount(5);
  await expect(page.locator('.quick-keyword').first()).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  await render('03-math-latex.md');
  await expect(page.locator('.katex')).toHaveCount(5);
  await expect(page.locator('.math-error')).toHaveCount(1);
  await render('02-diagrams-all.md', true);
  await expect(page.locator('figure figcaption')).toHaveCount(18);
  await expect(page.locator('footer')).toHaveText('Document truncated for Quick Look — press Return or open in iViewer for full view & diagrams.');
  await render('06-xss-security.md');
  await expect(page.locator('script,[href^="javascript:" i],[src^="javascript:" i]')).toHaveCount(0);
  expect(await page.evaluate(() => [...document.querySelectorAll('*')].some(el =>
    el.getAttributeNames().some(name => /^on/i.test(name))))).toBe(false);
  expect(requests).toEqual([]);
});
