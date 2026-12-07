import { read } from '@dagrejs/graphlib-dot';
import { graphlib, layout } from '@dagrejs/dagre';
import { vector } from './vector';
export function render(source: string, dark: boolean) {
  const dot = read(source);
  const graph = new graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: dot.graph()?.rankdir ?? 'TB', ranksep: 48 });
  for (const id of dot.nodes()) {
    const n = dot.node(id),
      label = String(n.label ?? id).replace(/\\n/g, '\n');
    graph.setNode(id, {
      ...n,
      label,
      width: Math.max(64, ...label.split('\n').map((l) => l.length * 9 + 22)),
      height: 30 + label.split('\n').length * 12,
    });
  }
  for (const e of dot.edges()) {
    const label = dot.edge(e)?.label ?? '';
    graph.setEdge(e, { label, width: label.length * 8, height: label ? 18 : 0 });
  }
  layout(graph);
  return vector(
    graph.nodes().map((id) => {
      const n = graph.node(id);
      return {
        id,
        ...n,
        x: n.x - n.width / 2,
        y: n.y - n.height / 2,
        shape: n.shape ?? 'ellipse',
        fill: n.fillcolor,
        stroke: n.color,
      };
    }),
    graph.edges().map((e) => {
      const edge = graph.edge(e);
      return {
        points: edge.points,
        label: edge.label,
        labelAt: { x: edge.x, y: edge.y },
        end: dot.isDirected(),
      };
    }),
    dark,
  );
}
