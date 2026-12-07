import { expect, it } from 'vitest';
import { deflateRaw } from 'pako';
import { render as drawio } from '../src/renderers/drawio';
import { render as canvas } from '../src/renderers/canvas';
import { render as graphviz } from '../src/renderers/graphviz';
const xml =
  '<mxGraphModel><root><mxCell id="a" vertex="1" value="First" style="ellipse;"><mxGeometry x="-12" width="80" height="40"/></mxCell><mxCell id="b" vertex="1" value="Second" style="rhombus;"><mxGeometry x="170" width="100" height="60"/></mxCell><mxCell edge="1" source="a" target="b" value="Ship" style="edgeStyle=orthogonalEdgeStyle;"/></root></mxGraphModel>';
it.each([
  xml,
  `<mxfile><diagram>${Buffer.from(deflateRaw(encodeURIComponent(xml))).toString('base64')}</diagram></mxfile>`,
])('renders draw.io shapes, edge labels and arrows', (source) => {
  const svg = drawio(source, false);
  expect(svg).toMatch(/ellipse/);
  expect(svg).toContain('polygon');
  expect(svg).toContain('Ship');
  expect(svg).toContain('marker-end');
});
it('styles Canvas Markdown as SVG text runs', () => {
  const svg = canvas(JSON.stringify({ nodes: [{ type: 'text', id: 'a', x: 0, y: 0, width: 240, height: 90, text: '# Plan\n**bold** *italic* `code` [link](https://example.org)' }] }), false);
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml');
  for (const [selector, value] of [['[font-size="16"]','Plan'], ['[font-weight="bold"]','bold'], ['[font-style="italic"]','italic'], ['[font-family="monospace"]','code'], ['[text-decoration="underline"]','link']])
    expect([...root.querySelectorAll('tspan' + selector)].some(el => el.textContent === value)).toBe(true);
  expect(root.documentElement.textContent).not.toMatch(/\*|`|https:/);
});
it('offers localized source for simplified draw.io shapes', () => {
  const source = xml.replace('ellipse;', 'shape=custom.example;');
  for (const [language, label] of [['en','Unsupported shape(s) simplified — View source'], ['zh-Hans','部分自定义图形已简化显示 — 查看源码']]) {
    const root = document.createElement('div'); root.innerHTML = drawio(source, false, 'drawio', language);
    expect(root.querySelector('svg rect')).toBeTruthy();
    expect(root.querySelector('details summary')?.textContent).toBe(label);
    expect(root.querySelector('details pre')?.textContent).toBe(source);
    expect(drawio(xml, false)).not.toContain('<details');
  }
});
it('renders JSON Canvas group, file, link and text with labeled directional edges', () => {
  const nodes = ['group', 'file', 'link', 'text'].map((type, i) => ({
    type,
    id: String(i),
    x: 100 * i,
    y: 0,
    width: 80,
    height: 60,
    [type === 'group' ? 'label' : type === 'link' ? 'url' : type]: type,
  }));
  const svg = canvas(
    JSON.stringify({
      nodes,
      edges: [{ fromNode: '0', toNode: '1', fromEnd: 'arrow', label: 'next', color: '1' }],
    }),
    true,
  );
  for (const value of ['group', 'file', 'link', 'text', 'next', 'marker-start', '#e46767'])
    expect(svg).toContain(value);
});
it.each([
  ['digraph { a [shape=diamond,label="Start"]; a -> b [label="ship"]; }', true],
  ['graph { a [shape=diamond,label="Start"]; a -- b [label="ship"]; }', false],
] as const)('lays out directed and undirected DOT', (source, directed) => {
  const svg = graphviz(source, false);
  expect(svg).toContain('polygon');
  expect(svg).toContain('Start');
  expect(svg).toContain('ship');
  expect(svg.includes('marker-end')).toBe(directed);
});
