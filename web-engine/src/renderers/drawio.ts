import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { translated } from '../core/language';
import { escape } from '../core/markdown';
import { inflateRaw } from 'pako';
import { port, vector, type Box, type Point } from './vector';
type Geometry = {
  x?: string;
  y?: string;
  width?: string;
  height?: string;
  mxPoint?: (Point & { as: string })[];
  Array?: { mxPoint: Point[] };
};
interface Cell {
  id: string;
  parent?: string;
  vertex?: string;
  edge?: string;
  source?: string;
  target?: string;
  value?: string;
  style?: string;
  mxGeometry?: Geometry;
}
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  processEntities: false,
  isArray: (name) => name === 'mxCell' || name === 'diagram' || name === 'mxPoint',
});
function parse(source: string) {
  if (/<!DOCTYPE/i.test(source) || XMLValidator.validate(source) !== true)
    throw Error('Invalid draw.io XML');
  return parser.parse(source);
}
function label(value = '') {
  const decoded = value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
  return decoded.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '');
}
function diagram(source: string, dark: boolean) {
  let simplified = false;
  const file = parse(source),
    page = file.mxfile?.diagram?.[0] ?? file.diagram?.[0];
  let model = file.mxGraphModel ?? page?.mxGraphModel;
  if (!model && page) {
    const payload = typeof page === 'string' ? page : page['#text'];
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    model = parse(decodeURIComponent(inflateRaw(bytes, { to: 'string' }))).mxGraphModel;
  }
  const cells: Cell[] = model?.root?.mxCell ?? [];
  const byId = new Map(cells.map((c) => [c.id, c]));
  const boxes = new Map<string, Box>();
  for (const c of cells.filter((c) => c.vertex === '1')) {
    const g = c.mxGeometry ?? {},
      style = Object.fromEntries((c.style ?? '').split(';').map((s) => s.split('=')));
    let x = Number(g.x ?? 0),
      y = Number(g.y ?? 0),
      parent = byId.get(c.parent ?? '');
    const seen = new Set([c.id]);
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id);
      x += Number(parent.mxGeometry?.x ?? 0);
      y += Number(parent.mxGeometry?.y ?? 0);
      parent = byId.get(parent.parent ?? '');
    }
    const shape = style.shape ?? c.style?.split(';').find(part => part && !part.includes('=')) ?? 'rectangle';
    if (!['rectangle','rect','ellipse','circle','oval','diamond','rhombus','cylinder','swimlane','text','group','rounded'].includes(shape)) simplified = true;
    boxes.set(c.id, {
      id: c.id,
      x,
      y,
      width: Number(g.width ?? 100),
      height: Number(g.height ?? 50),
      label: label(c.value),
      shape: shape === 'rhombus' ? 'diamond' : style.rounded === '1' ? 'rounded' : shape,
      fill: style.fillColor,
      stroke: style.strokeColor,
      ink: style.fontColor,
    });
  }
  const edges = cells
    .filter((c) => c.edge === '1')
    .flatMap((c) => {
      const from = boxes.get(c.source ?? ''),
        to = boxes.get(c.target ?? '');
      const points = c.mxGeometry?.mxPoint ?? [];
      const leftToRight = !from || !to || port(from).x <= port(to).x;
      const a = from
        ? port(from, leftToRight ? 'right' : 'left')
        : points.find((p) => p.as === 'sourcePoint');
      const b = to
        ? port(to, leftToRight ? 'left' : 'right')
        : points.find((p) => p.as === 'targetPoint');
      if (!a || !b) return [];
      const bends =
        c.mxGeometry?.Array?.mxPoint ??
        (/orthogonal/i.test(c.style ?? '')
          ? [
              { x: (a.x + b.x) / 2, y: a.y },
              { x: (a.x + b.x) / 2, y: b.y },
            ]
          : []);
      return [
        {
          points: [a, ...bends, b].map((p) => ({ x: Number(p.x), y: Number(p.y) })),
          label: label(c.value),
          end: !c.style?.includes('endArrow=none'),
          start: /startArrow=(?!none)\w+/.test(c.style ?? ''),
        },
      ];
    });
  return { svg: vector([...boxes.values()], edges, dark), simplified };
}
function sourceNotice(source: string, language: string) {
  return `<details class="diagram-notice"><summary>${translated('Unsupported shape(s) simplified — View source', language)}</summary><pre>${escape(source)}</pre></details>`;
}
export function renderImage(source: string, dark: boolean, assetURL: string, language: string) {
  const { svg, simplified } = diagram(source, dark);
  // An SVG served as an img cannot host an interactive HTML disclosure.
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-original-src]')) {
    if (img.src !== assetURL) continue;
    const anchor = img.closest('a') ?? img;
    if (anchor.nextElementSibling?.matches('.diagram-notice')) anchor.nextElementSibling.remove();
    if (simplified) anchor.insertAdjacentHTML('afterend', sourceNotice(source, language));
  }
  return svg;
}
export function render(source: string, dark: boolean, _type = 'drawio', language = 'en') {
  const { svg, simplified } = diagram(source, dark);
  return simplified ? svg + sourceNotice(source, language) : svg;
}
