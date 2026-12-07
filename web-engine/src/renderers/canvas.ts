import MarkdownIt from 'markdown-it';
import { escape } from '../core/markdown';
import { port, vector, type Box } from './vector';
interface CanvasNode extends Box {
  type: string;
  text?: string;
  file?: string;
  url?: string;
  color?: string;
}
interface CanvasEdge {
  fromNode: string;
  toNode: string;
  fromSide?: string;
  toSide?: string;
  fromEnd?: string;
  toEnd?: string;
  label?: string;
  color?: string;
}
const colors: Record<string, string> = {
  1: '#e46767',
  2: '#e89750',
  3: '#cfad39',
  4: '#57a971',
  5: '#4ca8bd',
  6: '#a383ce',
};
const markdown = new MarkdownIt();
function formatLine(line: string) {
  const heading = /^#{1,6}\s+/.exec(line);
  const tokens = markdown.parseInline(line.slice(heading?.[0].length ?? 0), {})[0].children ?? [];
  const runs = tokens.map(token => {
    switch (token.type) {
      case 'strong_open': return '<tspan font-weight="bold">';
      case 'em_open': return '<tspan font-style="italic">';
      case 'link_open': return '<tspan text-decoration="underline">';
      case 'strong_close': case 'em_close': case 'link_close': return '</tspan>';
      case 'code_inline': return `<tspan font-family="monospace">${escape(token.content)}</tspan>`;
      default: return escape(token.content);
    }
  }).join('');
  return heading ? `<tspan font-weight="bold" font-size="16">${runs}</tspan>` : runs;
}
export function render(source: string, dark: boolean) {
  const data: { nodes: CanvasNode[]; edges?: CanvasEdge[] } = JSON.parse(source);
  const boxes = data.nodes.map((n) => ({
    ...n,
    formatLine: n.type === 'text' ? formatLine : undefined,
    shape: n.type === 'group' ? 'group' : 'rounded',
    label: String(n.text ?? n.file ?? n.url ?? n.label ?? ''),
    stroke: colors[n.color ?? ''] ?? n.color,
  }));
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const edges = (data.edges ?? []).flatMap((e) => {
    const from = byId.get(e.fromNode),
      to = byId.get(e.toNode);
    if (!from || !to) return [];
    return [
      {
        points: [port(from, e.fromSide ?? 'right'), port(to, e.toSide ?? 'left')],
        label: e.label,
        color: colors[e.color ?? ''] ?? e.color,
        start: e.fromEnd === 'arrow',
        end: e.toEnd !== 'none',
      },
    ];
  });
  return vector(boxes, edges, dark);
}
