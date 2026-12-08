import { graphlib, layout } from '@dagrejs/dagre';
import { escape, sanitize } from '../core/sanitizer';

type Shape = 'class' | 'interface' | 'enum' | 'object' | 'actor' | 'usecase' | 'component' | 'database' | 'node' | 'cloud' | 'folder' | 'state' | 'action' | 'diamond' | 'circle' | 'rounded' | 'text';
interface NodeSpec { id: string; label: string; shape: Shape; members: string[]; stereotype?: string; }
interface EdgeSpec { from: string; to: string; label?: string; operator: string; }
interface Prepared { lines: string[]; title?: string; mindmap: boolean; }

const ink = (dark: boolean) => dark ? '#e6edf3' : '#24334a';
const border = (dark: boolean) => dark ? '#91a4c0' : '#627895';
const fill = (dark: boolean) => dark ? '#26384e' : '#eef4fb';
const accent = (dark: boolean) => dark ? '#6bb6e8' : '#2f6f9f';
const textLines = (value: string, x: number, y: number, color: string, anchor = 'middle', size = 14) =>
  value.split(/\\n|\n/).map((line, i) => `<text x="${x}" y="${y + i * (size + 3)}" text-anchor="${anchor}" fill="${color}" font-family="Arial, sans-serif" font-size="${size}">${escape(line)}</text>`).join('');

function prepare(source: string): Prepared {
  if (!source.trim()) throw Error('PlantUML source is empty');
  const hasStart = /@start(?:uml|mindmap)\b/i.test(source);
  const mindmap = /@startmindmap\b/i.test(source);
  if (hasStart && !/@end(?:uml|mindmap)\b/i.test(source)) throw Error('PlantUML block is missing its closing @enduml or @endmindmap');
  const withoutBlocks = source.replace(/\/'[\s\S]*?'\//g, '');
  const raw = withoutBlocks.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^'/ .test(line));
  const title = raw.find(line => /^title\s+/i.test(line))?.replace(/^title\s+/i, '').trim();
  const lines = raw.filter(line =>
    !/^@start(?:uml|mindmap)\b/i.test(line) && !/^@end(?:uml|mindmap)\b/i.test(line) &&
    !/^(?:skinparam|!theme|hide|show|left to right direction|top to bottom direction)\b/i.test(line) &&
    !/^title\s+/i.test(line));
  if (!lines.length) throw Error('PlantUML diagram contains no meaningful statements');
  return { lines, title, mindmap };
}

function arrowFor(operator: string) {
  return /(?:>|<)/.test(operator) ? 'marker-end="url(#plantuml-arrow)"' : '';
}
function graphSvg(nodes: NodeSpec[], edges: EdgeSpec[], dark: boolean, title?: string): string {
  if (!nodes.length) throw Error('PlantUML diagram contains no nodes');
  const graph = new graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: 'TB', ranksep: 56, nodesep: 34, marginx: 20, marginy: 20 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) {
    const lines = node.members.length ? node.members : [node.label];
    const width = Math.max(86, ...lines.map(line => line.length * 8 + 30), node.label.length * 8 + 30);
    const height = node.members.length ? 58 + node.members.length * 20 : node.shape === 'actor' ? 72 : 48;
    graph.setNode(node.id, { ...node, width, height });
  }
  for (const [i, edge] of edges.entries()) {
    if (!graph.hasNode(edge.from)) graph.setNode(edge.from, { id: edge.from, label: edge.from, shape: 'rounded', members: [], width: 110, height: 48 });
    if (!graph.hasNode(edge.to)) graph.setNode(edge.to, { id: edge.to, label: edge.to, shape: 'rounded', members: [], width: 110, height: 48 });
    graph.setEdge(edge.from, edge.to, { label: edge.label, width: (edge.label?.length ?? 0) * 7, height: edge.label ? 18 : 0 }, `edge-${i}`);
  }
  layout(graph);
  const graphWidth = Math.max(220, (graph.graph().width ?? 180) + 40), graphHeight = Math.max(100, (graph.graph().height ?? 80) + 40);
  const xOffset = 20, yOffset = 20, color = ink(dark), line = border(dark), body = fill(dark), hi = accent(dark);
  const shape = (node: NodeSpec & { x: number; y: number; width: number; height: number }) => {
    const x = node.x - node.width / 2 + xOffset, y = node.y - node.height / 2 + yOffset, w = node.width, h = node.height;
    const cx = x + w / 2, cy = y + h / 2;
    let graphic = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${node.shape === 'rounded' || node.shape === 'state' ? 10 : 2}" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'diamond') graphic = `<polygon points="${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'circle') graphic = `<circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) / 2}" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'usecase') graphic = `<ellipse cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'database') graphic = `<path d="M${x} ${y + 10}a${w / 2} 10 0 0 1 ${w} 0v${h - 20}a${w / 2} 10 0 0 1 ${-w} 0z" fill="${body}" stroke="${line}"/><ellipse cx="${cx}" cy="${y + 10}" rx="${w / 2}" ry="10" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'component') graphic = `<path d="M${x} ${y + 7}h16v10h-16zm0 18h16v10h-16z" fill="${body}" stroke="${line}"/><rect x="${x + 10}" y="${y}" width="${w - 10}" height="${h}" rx="2" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'folder') graphic = `<path d="M${x} ${y + 8}h${w * .38}l8 8h${w - w * .38 - 8}v${h - 16}h-${w}z" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'cloud') graphic = `<path d="M${x + 12} ${cy + 12}c-22 0-22-28 0-30 8-26 45-25 53-2 30-9 42 32 15 32z" fill="${body}" stroke="${line}"/>`;
    if (node.shape === 'actor') graphic = `<circle cx="${cx}" cy="${y + 13}" r="7" fill="${body}" stroke="${line}"/><path d="M${cx} ${y + 20}v20m-14-10h28m-19 25 5-15 5 15" fill="none" stroke="${line}" stroke-width="1.6"/>`;
    const labelY = node.shape === 'actor' ? y + h - 5 : cy + (node.members.length ? -h / 2 + 21 : 5);
    const heading = node.stereotype ? `<text x="${cx}" y="${y + 15}" text-anchor="middle" fill="${hi}" font-family="Arial, sans-serif" font-size="11">&lt;&lt;${escape(node.stereotype)}&gt;&gt;</text>` : '';
    const name = textLines(node.label, cx, node.stereotype ? y + 31 : labelY, color, 'middle', 14);
    const members = node.members.length ? `<path d="M${x} ${y + 39}h${w}" stroke="${line}"/>${node.members.map((m, i) => textLines(m, x + 8, y + 57 + i * 20, color, 'start', 12)).join('')}` : '';
    return `<g data-node="${escape(node.id)}">${graphic}${heading}${name}${members}</g>`;
  };
  const edgeSvg = graph.edges().map(edge => {
    const value = graph.edge(edge), points = value.points ?? [];
    if (points.length < 2) return '';
    const pointsText = points.map((p: { x: number; y: number }) => `${p.x + xOffset},${p.y + yOffset}`).join(' ');
    const middle = points[Math.floor(points.length / 2)];
    const dashed = /\.\.|\.\//.test(edge.name ?? '') || /\.\./.test(String(value.label ?? ''));
    const spec = edges.find(e => e.from === edge.v && e.to === edge.w && (e.label ?? '') === (value.label ?? ''));
    return `<polyline points="${pointsText}" fill="none" stroke="${line}" stroke-width="1.6" ${dashed ? 'stroke-dasharray="5 4"' : ''} ${arrowFor(spec?.operator ?? '--')}/>${value.label ? textLines(String(value.label), middle.x + xOffset, middle.y + yOffset - 7, color, 'middle', 12) : ''}`;
  }).join('');
  const nodeSvg = graph.nodes().map(id => shape({ ...graph.node(id), id })).join('');
  return sanitize(`<svg xmlns="http://www.w3.org/2000/svg" width="${graphWidth}" height="${graphHeight}" viewBox="0 0 ${graphWidth} ${graphHeight}"><defs><marker id="plantuml-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${line}"/></marker></defs>${title ? textLines(title, graphWidth / 2, 18, hi, 'middle', 16) : ''}${edgeSvg}${nodeSvg}</svg>`, true);
}

function nodeMap() { return new Map<string, NodeSpec>(); }
function cleanName(value: string) {
  const text = value.trim().replace(/^['"]|['"]$/g, '');
  if (text === '[*]') return text;
  return text.replace(/^\[|\]$|^\(|\)$/g, '').trim();
}
function parseGraph(lines: string[], mode: 'class' | 'state' | 'usecase' | 'generic', dark: boolean, title?: string): string {
  const nodes = nodeMap(), edges: EdgeSpec[] = [];
  let braceDepth = 0;
  const add = (id: string, label = id, shape: Shape = mode === 'class' ? 'class' : mode === 'state' ? 'state' : 'rounded', stereotype?: string) => {
    id = cleanName(id);
    if (!id || id === '[*]') return;
    if (!nodes.has(id)) nodes.set(id, { id, label: cleanName(label) || id, shape, members: [], stereotype });
    else if (stereotype) nodes.get(id)!.stereotype = stereotype;
    return nodes.get(id)!;
  };
  let current: NodeSpec | undefined;
  for (const original of lines) {
    const line = original.trim();
    if (line === '{') { braceDepth++; continue; }
    if (line === '}') {
      braceDepth--;
      if (braceDepth < 0) throw Error('PlantUML has an unmatched closing brace');
      current = undefined;
      continue;
    }
    const declaration = line.match(/^(?:(abstract)\s+)?(class|interface|enum|object)\s+([\w.$-]+)(?:\s+as\s+([^\s{]+))?/i);
    if (declaration) {
      current = add(declaration[3], declaration[4] ?? declaration[3], declaration[2].toLowerCase() as Shape, declaration[1] ? 'abstract' : declaration[2].toLowerCase());
      if (line.includes('{')) braceDepth++;
      continue;
    }
    const stateAlias = line.match(/^state\s+(?:"([^"]+)"\s+as\s+([\w.$-]+)|([\w.$-]+))/i);
    if (stateAlias) {
      add(stateAlias[2] ?? stateAlias[3], stateAlias[1] ?? stateAlias[3], 'state');
      if (line.includes('{')) braceDepth++;
      current = line.includes('{') ? nodes.get(stateAlias[2] ?? stateAlias[3]) : undefined;
      continue;
    }
    const special = line.match(/^(actor|usecase|database|node|cloud|folder|component|rectangle|interface|package|namespace)\s+(?:"([^"]+)"\s+as\s+)?(.+?)(?:\s*\{)?$/i);
    if (special) {
      const shape = special[1].toLowerCase() === 'usecase' ? 'usecase' : special[1].toLowerCase() as Shape;
      const id = cleanName(special[3]); add(id, special[2] ?? id, shape);
      if (line.includes('{')) braceDepth++;
      current = line.includes('{') ? nodes.get(id) : undefined;
      continue;
    }
    const inline = line.match(/^([\w.$-]+)\s*:\s*(.+)$/);
    if (inline) { const n = add(inline[1]); n!.members.push(inline[2].trim()); continue; }
    if (current && /^(?:[+\-#~*]|[\w])/.test(line) && !line.includes('--')) { current.members.push(line.replace(/[{}]/g, '').trim()); continue; }
    const relation = line.match(/^(?:"([^"]+)"|([\w.$*\[\]() -]+?))\s*(<\|--|--\|>|\*--|--\*|o--|--o|\.\.\|>|<\|\.\.|\.\.>|<\.\.|-->|<--|->|<-|--|\.\.)\s*(?:"([^"]+)"|([\w.$*\[\]() -]+?))(?:\s*:\s*(.+))?$/);
    if (relation) {
      const from = cleanName(relation[1] ?? relation[2]), to = cleanName(relation[4] ?? relation[5]);
      if (from !== '[*]') add(from, from, mode === 'usecase' && from.startsWith('(') ? 'usecase' : mode === 'state' ? 'state' : 'rounded');
      if (to !== '[*]') add(to, to, mode === 'usecase' && to.startsWith('(') ? 'usecase' : mode === 'state' ? 'state' : 'rounded');
      if (from !== '[*]' && to !== '[*]') edges.push({ from, to, operator: relation[3], label: relation[6]?.trim() });
      continue;
    }
    if (/^(?:package|namespace)\s+/i.test(line)) continue;
    if (line !== '{' && line !== '}' && !/^end\b/i.test(line) && !/^note\b/i.test(line)) throw Error(`PlantUML statement is not understood: ${line}`);
  }
  if (braceDepth !== 0) throw Error('PlantUML has an unclosed brace');
  if (mode === 'state') {
    for (const edge of edges) {
      if (edge.from === '[*]') add(edge.to);
      if (edge.to === '[*]') add(edge.from);
    }
  }
  return graphSvg([...nodes.values()], edges, dark, title);
}

function renderMindmap(lines: string[], dark: boolean, title?: string): string {
  const items: { label: string; level: number; id: string }[] = [];
  for (const line of lines) {
    const match = line.match(/^(\*+|[+-]+)\s+(.+)$/);
    if (!match) throw Error(`Invalid mindmap statement: ${line}`);
    const prefix = match[1], level = prefix[0] === '*' ? prefix.length : prefix.length;
    items.push({ label: match[2].trim(), level, id: `m${items.length}` });
  }
  if (!items.length) throw Error('Mindmap contains no nodes');
  const nodes: NodeSpec[] = items.map(item => ({ id: item.id, label: item.label, shape: 'rounded', members: [] }));
  const edges: EdgeSpec[] = [];
  for (let i = 1; i < items.length; i++) {
    let parent = i - 1;
    while (parent >= 0 && items[parent].level >= items[i].level) parent--;
    if (parent < 0) parent = 0;
    edges.push({ from: items[parent].id, to: items[i].id, operator: '--' });
  }
  return graphSvg(nodes, edges, dark, title);
}

function renderActivity(lines: string[], dark: boolean, title?: string): string {
  const nodes: NodeSpec[] = [], edges: EdgeSpec[] = [];
  let previous: string | undefined, count = 0;
  const branches: { decision: string; ends: string[] }[] = [];
  let pending: string[] = [];
  const add = (label: string, shape: Shape = 'action') => {
    const id = `activity-${count++}`;
    nodes.push({ id, label, shape, members: [] });
    const sources = pending.length ? pending.splice(0) : previous ? [previous] : [];
    for (const from of sources) edges.push({ from, to: id, operator: '--' });
    previous = id;
  };
  for (const line of lines) {
    if (/^start$/i.test(line) || /^\(\*\)$/i.test(line)) add('Start', 'circle');
    else if (/^(?:stop|end)$/i.test(line)) add('Stop', 'circle');
    else if (/^fork(?: again)?$/i.test(line)) add(line, 'rounded');
    else if (/^(?:if|while)\s*\(([^)]*)\)(?:\s+then(?:\s*\([^)]*\))?)?$/i.test(line)) {
      const decision = `activity-${count++}`;
      nodes.push({ id: decision, label: RegExp.$1, shape: 'diamond', members: [] });
      if (previous) edges.push({ from: previous, to: decision, operator: '--' });
      previous = decision;
      branches.push({ decision, ends: [] });
    } else if (/^then(?:\s*\([^)]*\))?$/i.test(line)) {
      if (!branches.length) throw Error('Activity then has no decision');
      previous = branches.at(-1)!.decision;
    } else if (/^else(?:\s*\([^)]*\))?$/i.test(line)) {
      const branch = branches.at(-1);
      if (!branch) throw Error('Activity else has no decision');
      if (previous && previous !== branch.decision) branch.ends.push(previous);
      previous = branch.decision;
    } else if (/^endif$/i.test(line)) {
      const branch = branches.pop();
      if (!branch) throw Error('Activity endif has no decision');
      if (previous && previous !== branch.decision) branch.ends.push(previous);
      pending = [...new Set(branch.ends)];
      previous = undefined;
    } else if (/^(?:endwhile|end fork)$/i.test(line)) {
      // Structural markers do not need visible boxes.
    } else if (/^repeat(?: while)?/i.test(line)) add(line.replace(/;$/, ''), 'diamond');
    else if (/^:\s*(.+);$/.test(line)) add(line.slice(1, -1).trim());
    else if (/^\(\*\)\s*-->/i.test(line)) add(line.replace(/^\(\*\)\s*-->/i, '').replace(/^"|"$/g, '').trim());
    else if (/^".+"\s*-->/i.test(line)) add(line.replace(/^"|"$/g, '').split(/"\s*-->/)[0]);
    else throw Error(`Activity statement is not understood: ${line}`);
  }
  if (branches.length) throw Error('Activity block is missing endif');
  return graphSvg(nodes, edges, dark, title);
}

function renderSequence(lines: string[], dark: boolean, title?: string): string {
  const participants: { id: string; label: string; kind: string }[] = [], messages: { from: string; to: string; label: string; arrow: string }[] = [], notes: { at: string; label: string }[] = [], dividers: string[] = [];
  const add = (id: string, label = id, kind = 'participant') => { if (!participants.some(p => p.id === id)) participants.push({ id, label, kind }); };
  for (const line of lines) {
    const declaration = line.match(/^(participant|actor|boundary|control|entity|database|collections|queue)\s+(?:"([^"]+)"\s+as\s+)?(.+)$/i);
    if (declaration) { add(declaration[3].trim(), declaration[2] ?? declaration[3].trim(), declaration[1].toLowerCase()); continue; }
    const divider = line.match(/^==\s*(.*?)\s*==$/); if (divider) { dividers.push(divider[1]); continue; }
    const note = line.match(/^note\s+(?:left|right|over)\s+(?:of\s+)?(.+?)\s*:\s*(.+)$/i); if (note) { notes.push({ at: cleanName(note[1]), label: note[2] }); continue; }
    const message = line.match(/^(.+?)\s*(-->>|->>|-->|->x|->|<--|<-|o->|->o|--x|<-x)\s*(.+?)(?:\s*:\s*(.*))?$/);
    if (message) { const from = cleanName(message[1]), to = cleanName(message[3]); add(from); add(to); messages.push({ from, to, arrow: message[2], label: message[4] ?? '' }); continue; }
    if (/^(?:activate|deactivate|alt|else|opt|loop|group|par|break|critical|end|usecase|node|cloud|folder|component|rectangle|package|state)\b/i.test(line)) continue;
    throw Error(`Sequence statement is not understood: ${line}`);
  }
  if (!participants.length || !messages.length) throw Error('Sequence diagram needs participants and messages');
  const width = Math.max(360, participants.length * 170 + 80), top = title ? 46 : 24, row = 54, bottom = top + 72 + messages.length * row + 42;
  const color = ink(dark), line = border(dark), body = fill(dark), hi = accent(dark), x = new Map(participants.map((p, i) => [p.id, 55 + i * 170]));
  const marker = '<defs><marker id="plantuml-sequence-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="' + line + '"/></marker></defs>';
  let bodySvg = title ? textLines(title, width / 2, 20, hi, 'middle', 16) : '';
  participants.forEach(p => { const px = x.get(p.id)!; bodySvg += `<line x1="${px}" y1="${top + 45}" x2="${px}" y2="${bottom - 32}" stroke="${line}" stroke-dasharray="5 5"/>`; bodySvg += p.kind === 'actor' ? `<circle cx="${px}" cy="${top + 7}" r="7" fill="${body}" stroke="${line}"/><path d="M${px} ${top + 14}v18m-13-9h26m-17 23 4-14 5 14" fill="none" stroke="${line}"/>` : `<rect x="${px - 49}" y="${top}" width="98" height="38" rx="4" fill="${body}" stroke="${line}"/>`; bodySvg += textLines(p.label, px, top + (p.kind === 'actor' ? 51 : 24), color, 'middle', 12); });
  messages.forEach((m, i) => { const from = x.get(m.from)!, to = x.get(m.to)!, y = top + 80 + i * row; const self = from === to; const d = self ? `M${from} ${y}h30v22h-30` : `M${from} ${y}H${to}`; const direction = 'marker-end="url(#plantuml-sequence-arrow)"'; bodySvg += `<path d="${d}" fill="none" stroke="${line}" ${direction} ${m.arrow.includes('--') ? 'stroke-dasharray="6 4"' : ''}/>${m.label ? textLines(m.label, self ? from + 16 : (from + to) / 2, y - 8, color, 'middle', 12) : ''}`; });
  dividers.forEach((d, i) => { const y = top + 65 + i * row; bodySvg += `<path d="M20 ${y}H${width - 20}" stroke="${hi}"/><text x="${width / 2}" y="${y - 5}" text-anchor="middle" fill="${hi}" font-family="Arial" font-size="12">${escape(d)}</text>`; });
  notes.forEach((n, i) => { const px = x.get(n.at) ?? width / 2, y = top + 62 + i * 28; bodySvg += `<rect x="${px - 52}" y="${y}" width="104" height="28" fill="${dark ? '#4c4930' : '#fff5bd'}" stroke="${line}"/><text x="${px}" y="${y + 18}" text-anchor="middle" fill="${color}" font-family="Arial" font-size="11">${escape(n.label)}</text>`; });
  return sanitize(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${bottom}" viewBox="0 0 ${width} ${bottom}">${marker}${bodySvg}</svg>`, true);
}

export function render(source: string, dark: boolean): string {
  const prepared = prepare(source);
  if (prepared.mindmap) return renderMindmap(prepared.lines, dark, prepared.title);
  const joined = prepared.lines.join('\n');
  if (/^(?:class|interface|abstract\s+class|enum|object|package|namespace)\b/im.test(joined) || /<\|--|--\|>|\*--|--\*|o--|--o|\.\.\|>|<\|\.\./.test(joined)) return parseGraph(prepared.lines, 'class', dark, prepared.title);
  if (/\[\*\]|^state\s+/im.test(joined)) return parseGraph(prepared.lines, 'state', dark, prepared.title);
  if (/^(?:usecase|node|cloud|folder|component|rectangle)\b/im.test(joined) || /\([^)]*\).*--/.test(joined)) return parseGraph(prepared.lines, 'usecase', dark, prepared.title);
  if (/^(?:participant|actor|boundary|control|entity|database|collections|queue)\b/im.test(joined) && /(?:->|<-)/.test(joined)) return renderSequence(prepared.lines, dark, prepared.title);
  if (/^(?:start|stop|end|\*\)|:\s*|if\s*\(|while\s*\(|repeat|fork)\b/im.test(joined) || /\(\*\)\s*-->/.test(joined)) return renderActivity(prepared.lines, dark, prepared.title);
  if (/^(?:usecase|actor|node|cloud|database|folder|component|rectangle|package)\b/im.test(joined) || /\([^)]*\).*--/.test(joined)) return parseGraph(prepared.lines, 'usecase', dark, prepared.title);
  return parseGraph(prepared.lines, 'generic', dark, prepared.title);
}
