import { escape, sanitize } from '../core/sanitizer';
export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  id: string;
  width: number;
  height: number;
  label: string;
  shape?: string;
  fill?: string;
  stroke?: string;
  ink?: string;
  formatLine?: (line: string) => string;
}
export interface Connector {
  points: Point[];
  label?: string;
  labelAt?: Point;
  start?: boolean;
  end?: boolean;
  color?: string;
}
export function port(box: Box, side = 'center'): Point {
  const dx = side === 'left' ? 0 : side === 'right' ? 1 : 0.5;
  const dy = side === 'top' ? 0 : side === 'bottom' ? 1 : 0.5;
  return { x: box.x + dx * box.width, y: box.y + dy * box.height };
}
const color = (value: string | undefined, fallback: string) =>
  value && /^(?:#[a-f\d]{3,8}|[a-z]+)$/i.test(value) ? value : fallback;
function text(label: string, p: Point, ink: string, formatLine = escape) {
  const lines = label.split(/\r?\n/);
  return `<text x="${p.x}" y="${p.y - (lines.length - 1) * 8 + 5}" text-anchor="middle" fill="${ink}" font-family="Arial, sans-serif" font-size="14">${lines.map((line, i) => `<tspan x="${p.x}" dy="${i ? 16 : 0}">${formatLine(line)}</tspan>`).join('')}</text>`;
}
export function vector(boxes: Box[], edges: Connector[], dark: boolean) {
  if (!boxes.length) throw Error('Diagram contains no nodes');
  const ink = dark ? '#e4e9f3' : '#24334a',
    border = dark ? '#8193ae' : '#647a98',
    fill = dark ? '#28384c' : '#edf3fa';
  const points = [
    ...boxes.flatMap((b) => [b, { x: b.x + b.width, y: b.y + b.height }]),
    ...edges.flatMap((e) => e.points),
  ];
  if (points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    throw Error('Invalid diagram coordinates');
  const x = Math.min(...points.map((p) => p.x)) - 15,
    y = Math.min(...points.map((p) => p.y)) - 15;
  const w = Math.max(...points.map((p) => p.x)) - x + 15,
    h = Math.max(...points.map((p) => p.y)) - y + 15;
  const arrow = `arrow-${Math.random().toString(36).slice(2)}`;
  function node(b: Box) {
    const { x, y, width: w, height: h } = b,
      center = port(b);
    let shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${b.shape === 'rounded' ? 9 : 0}"/>`;
    if (['ellipse', 'circle', 'oval'].includes(b.shape ?? ''))
      shape = `<ellipse cx="${center.x}" cy="${center.y}" rx="${w / 2}" ry="${h / 2}"/>`;
    if (b.shape === 'diamond')
      shape = `<polygon points="${center.x},${y} ${x + w},${center.y} ${center.x},${y + h} ${x},${center.y}"/>`;
    if (b.shape === 'cylinder')
      shape = `<path d="M${x} ${y + 8}a${w / 2} 8 0 0 1 ${w} 0v${h - 16}a${w / 2} 8 0 0 1 ${-w} 0z"/><ellipse cx="${center.x}" cy="${y + 8}" rx="${w / 2}" ry="8"/>`;
    if (b.shape === 'swimlane') shape += `<path d="M${x} ${y + 25}h${w}"/>`;
    if (b.shape === 'text') shape = '';
    const labelAt = b.shape === 'group' || b.shape === 'swimlane' ? { x: center.x, y: y + 13 } : center;
    return `<g fill="${color(b.fill, fill)}" stroke="${color(b.stroke, border)}">${shape}</g>${text(b.label, labelAt, color(b.ink, ink), b.formatLine)}`;
  }
  const connectors = edges
    .filter((e) => e.points.length >= 2)
    .map((e) => {
      const first = e.points[0],
        last = e.points[e.points.length - 1];
      const attrs = `${e.start ? `marker-start="url(#${arrow})"` : ''} ${e.end ? `marker-end="url(#${arrow})"` : ''}`;
      return `<polyline points="${e.points.map((p) => `${p.x},${p.y}`).join(' ')}" stroke="${color(e.color, border)}" stroke-width="1.6" fill="none" ${attrs}/>${e.label ? text(e.label, e.labelAt ?? { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 - 8 }, ink) : ''}`;
    });
  const background = (b: Box) => b.shape === 'group' || b.shape === 'swimlane';
  return sanitize(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${border}"/></marker></defs>${boxes.filter(background).map(node).join('')}${connectors.join('')}${boxes
      .filter((b) => !background(b))
      .map(node)
      .join('')}</svg>`,
    true,
  );
}
