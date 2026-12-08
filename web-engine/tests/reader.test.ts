import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseDocument } from '../src/core/parser';
import { sanitize } from '../src/core/sanitizer';
import { installBridge, defaults, type Annotation } from '../src/core/bridge';
import { toc } from '../src/core/toc';
import { locate, exportAnnotationsMarkdown } from '../src/features/remark';
import { splitSlides } from '../src/features/slidev';
import { diagramType } from '../src/core/markdown';
import { themes, applyTheme } from '../src/themes';
const fixture = (name: string) => readFileSync('../fixtures/' + name, 'utf8');
function parsed(md: string, options?: Parameters<typeof parseDocument>[1]) {
  const root = document.createElement('main');
  root.append(parseDocument(md, options).fragment);
  return root;
}
it('signals readiness and serializes typed native messages', async () => {
  const send = vi.fn(),
    dispatch = vi.fn();
  installBridge(dispatch, send);
  expect(send).toHaveBeenCalledWith({ type: 'ready' });
  await window.__IVIEWER__.dispatch({ type: 'reloadLocalAssets' });
  expect(dispatch).toHaveBeenCalledWith({ type: 'reloadLocalAssets' });
});
describe('Markdown pipeline', () => {
  it('renders fixture metadata, heading hierarchy, tasks, notes and alerts', () => {
    const r = parsed(fixture('01-gfm-basics.md'));
    expect(r.querySelector('h1')?.dataset.sourceLine).toBe('7');
    expect(toc(r)[0].children[0].slug).toBe('drafts');
    expect(r.querySelectorAll('.alert')).toHaveLength(5);
    expect(r.querySelectorAll('input:checked')).toHaveLength(1);
    expect(r.querySelector('.footnotes')?.textContent).toContain('appendix');
    expect(r.querySelector('details')?.textContent).toContain('reviewers');
  });
  it('localizes generated frontmatter and review headings', () => {
    expect(parsed('---\ntitle: Test\n---\n# A', { language: 'zh-Hans' }).querySelector('summary')?.textContent).toBe('文档元数据');
    expect(exportAnnotationsMarkdown([], 'zh-Hans')).toBe('# 审阅批注');
  });
  it('keeps unique slugs, block anchors and optional frontmatter', () => {
    const r = parsed('---\ntitle: A\n---\n# A\n\n# A\n\n# A-1\n\n> text\n\n---\n\n```ts\nx\n```', {
      showFrontmatter: false,
    });
    expect([...r.querySelectorAll('h1')].map((h) => h.id)).toEqual(['a', 'a-1', 'a-1-1']);
    expect(r.querySelector('details')).toBeNull();
    for (const block of r.querySelectorAll('pre,blockquote,hr,h1,p'))
      expect(block.hasAttribute('data-source-line')).toBe(true);
  });
  it('rewrites only images within document scope', () => {
    const r = parsed(fixture('04-local-assets/index.md') + '\n![outside](%2e%2e/secret)', {
      baseDir: '/docs',
    });
    const imgs = r.querySelectorAll('img');
    expect(imgs[0].getAttribute('src')).toBe('iviewer-local://asset?path=%2Fdocs%2Fimages%2Farch.png');
    expect(imgs[0].dataset.originalSrc).toBe('./images/arch.png');
    expect(imgs[2].hasAttribute('src')).toBe(false);
  });
  it('resolves ordinary parent-relative images from the document directory', () => {
    const root = parsed('![arch](../04-local-assets/images/arch.png)\n![denied](../../../etc/passwd)', { baseDir: '/fixtures/08-edge-cases' });
    expect(root.querySelector('img')?.getAttribute('src')).toBe('iviewer-local://asset?path=%2Ffixtures%2F04-local-assets%2Fimages%2Farch.png');
    expect(root.querySelectorAll('img')[1].hasAttribute('src')).toBe(false);
  });
  it('recognizes all diagram aliases and XML draw.io auto-detection', () => {
    expect(diagramType('plantuml', 'A --> B')).toBe('plantuml');
    expect(diagramType('puml', 'A --> B')).toBe('plantuml');
    expect(diagramType('uml', 'A --> B')).toBe('plantuml');
    expect(diagramType('echarts', '{}')).toBe('echarts');
    expect(diagramType('svg', '<svg/>')).toBe('svg');
    expect(diagramType('xml', '<mxGraphModel/>')).toBe('drawio');
    expect(diagramType('xml', '<root/>')).toBeUndefined();
  });
  it('falls back to highlighted source when each diagram engine is disabled', () => {
    const source = ['plantuml', 'echarts', 'svg', 'vega', 'vega-lite', 'graphviz', 'drawio', 'canvas', 'infographic']
      .map(language => `\`\`\`${language}\n{}\n\`\`\``).join('\n\n');
    const root = parsed(source, { disabled: ['plantuml', 'echarts', 'svg', 'vega', 'graphviz', 'drawio', 'canvas', 'infographic'] });
    expect(root.querySelectorAll('.diagram-block')).toHaveLength(0);
    expect(root.querySelectorAll('.code-block')).toHaveLength(9);
  });
  it('recognizes three nonempty delimiter-only slides', () => {
    expect(parseDocument('# One\n\n---\n\nTwo\n\n---\n\n# Three').hasSlidev).toBe(true);
  });
  it('detects decks while preserving rules inside code fences', () => {
    const source = fixture('05-slidev-deck.md');
    expect(parseDocument(source).hasSlidev).toBe(true);
    expect(splitSlides(source)).toHaveLength(5);
    expect(splitSlides('# page\n```md\n---\n```\n---\nnext')).toHaveLength(2);
    expect(parseDocument('# A\n\n---\n\n---').hasSlidev).toBe(false);
  });
  it('blocks dangerous raw HTML, SVG, URL and event attributes', () => {
    const r = parsed(fixture('06-xss-security.md'));
    expect(
      r.querySelector('[onerror],[onload],script,[href^="javascript:"],img[src*="passwd"]'),
    ).toBeNull();
    const output = sanitize(
      '<svg><foreignObject><p>x</p></foreignObject><script>bad</script><circle r="3"/></svg><iframe></iframe><object></object><embed>',
      true,
    );
    expect(output).toContain('circle');
    expect(output).not.toMatch(/foreignObject|script|iframe|object|embed/i);
  });
});
it('re-anchors duplicate quotations using surrounding text', () => {
  const a: Annotation = {
    id: 'a',
    position: { start: 0, end: 3 },
    quote: { exact: 'cat', prefix: 'second ', suffix: '!' },
    createdAt: 'now',
    comment: 'Keep this',
  };
  expect(locate('cat first, second cat!', a)).toEqual({ start: 18, end: 21 });
  expect(exportAnnotationsMarkdown([a])).toContain('> cat\n\nKeep this');
});
it('registers twelve light and at least eight dark themes with shared tokens', () => {
  const modes = Object.keys(themes).map((theme) => applyTheme({ ...defaults, theme }, false));
  expect(modes.filter(Boolean).length).toBeGreaterThanOrEqual(8);
  expect(modes.filter((m) => !m).length).toBeGreaterThanOrEqual(12);
  expect(document.documentElement.style.getPropertyValue('--iv-code-bg')).toBeTruthy();
});
