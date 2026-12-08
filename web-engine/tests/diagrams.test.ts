import { describe, expect, it } from 'vitest';
import { deflateRaw } from 'pako';
import { render as drawio } from '../src/renderers/drawio';
import { render as canvas } from '../src/renderers/canvas';
import { render as graphviz } from '../src/renderers/graphviz';
import { render as plantuml } from '../src/renderers/plantuml';
import { render as echarts } from '../src/renderers/echarts';
import { render as svg } from '../src/renderers/svg';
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
  const output = graphviz(source, false);
  expect(output).toContain('polygon');
  expect(output).toContain('Start');
  expect(output).toContain('ship');
  expect(output.includes('marker-end')).toBe(directed);
});

describe('PlantUML renderer', () => {
  it('renders sequence, class, activity, state, use-case and mindmap diagrams', () => {
    const cases = [
      ['@startuml\nparticipant A\nparticipant B\nA -> B : hello\n@enduml', ['A', 'B', 'hello']],
      ['@startuml\nclass Base {\n+id: Int\n}\nclass Child\nBase <|-- Child\n@enduml', ['Base', 'Child', 'id']],
      ['@startuml\nstart\n:Build;\nif (ready) then (yes)\n:Ship;\nendif\nstop\n@enduml', ['Build', 'Ship']],
      ['@startuml\n[*] --> Draft\nDraft --> Published : approve\nPublished --> [*]\n@enduml', ['Draft', 'Published', 'approve']],
      ['@startuml\nactor User\nusecase "Read report" as Read\nUser --> Read\n@enduml', ['User', 'Read', 'Read report']],
      ['@startmindmap\n* Project\n** Plan\n*** Draft\n** Ship\n@endmindmap', ['Project', 'Plan', 'Draft', 'Ship']],
    ] as const;
    for (const [source, labels] of cases) {
      const output = plantuml(source, false);
      expect(output).toMatch(/^<svg\b/);
      expect(output).toMatch(/width="[1-9]/);
      for (const label of labels) expect(output).toContain(label);
    }
  });
  it('supports dark colors and rejects malformed input', () => {
    expect(plantuml('A --> B : edge', true)).toContain('#e6edf3');
    expect(() => plantuml('@startuml\nclass A', false)).toThrow(/missing its closing/);
    expect(() => plantuml('@startuml\n@enduml', false)).toThrow(/no meaningful/);
    expect(plantuml("A --> B : <script>alert('x')</script>", false)).not.toContain('<script');
  });
});

describe('ECharts and fenced SVG renderers', () => {
  it('renders strict JSON chart options as local SVG', () => {
    const output = echarts(JSON.stringify({
      title: { text: 'Sales' },
      xAxis: { type: 'category', data: ['A', 'B'] },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: [4, 7] }],
    }), false);
    expect(output).toMatch(/^<svg\b/);
    expect(output).toContain('Sales');
    expect(output).toMatch(/width="680"/);
    expect(() => echarts('{broken', false)).toThrow(/Invalid ECharts JSON/);
    expect(() => echarts('[]', false)).toThrow(/configuration/);
    expect(() => echarts(JSON.stringify({ graphic: { image: 'https://example.com/a.png' } }), false)).toThrow(/offline/);
  });
  it('validates and sanitizes fenced SVG dimensions and content', () => {
    const output = svg('<svg viewBox="0 0 100 40"><script>bad()</script><rect onload="bad" width="80" height="20"/><foreignObject>x</foreignObject></svg>');
    expect(output).toContain('width="100"');
    expect(output).toContain('height="40"');
    expect(output).toContain('viewBox="0 0 100 40"');
    expect(output).toContain('<rect');
    expect(output).not.toMatch(/script|onload|foreignObject/i);
    expect(() => svg('<div/>')).toThrow(/root/);
    expect(() => svg('<svg><rect></svg>')).toThrow(/Invalid SVG XML/);
  });
});
