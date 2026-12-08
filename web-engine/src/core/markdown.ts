import { translated } from './language';
import { parse } from 'yaml';
import type Token from 'markdown-it/lib/token.mjs';

export const escape = (text: string) => text.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function frontmatter(source: string) {
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(source);
  if (match) {
    try {
      const meta = parse(match[1], { maxAliasCount: 20 });
      if (meta && typeof meta === 'object' && !Array.isArray(meta))
        return { meta, body: source.slice(match[0].length), offset: match[0].split('\n').length - 1 };
    } catch { /* Display invalid YAML as Markdown. */ }
  }
  return { meta: {}, body: source, offset: 0 };
}
export function metadataCard(meta: Record<string, unknown>, language?: string) {
  const fields = Object.entries(meta).map(([key, value]) => {
    let text: string;
    try { text = typeof value === 'object' ? JSON.stringify(value) : String(value); }
    catch { text = '[recursive YAML reference]'; }
    return `<dt>${escape(key)}</dt><dd>${escape(text)}</dd>`;
  });
  return fields.length ? `<details class="frontmatter"><summary>${translated('Document metadata', language)}</summary><dl>${fields.join('')}</dl></details>` : '';
}
export function diagramType(language: string, code: string) {
  if (language === 'dot') return 'graphviz';
  if (language === 'xml' && /<(?:mxfile|mxGraphModel)\b/.test(code)) return 'drawio';
  if (['plantuml', 'puml', 'uml'].includes(language)) return 'plantuml';
  return ['mermaid', 'vega', 'vega-lite', 'graphviz', 'drawio', 'canvas', 'infographic', 'echarts', 'svg'].includes(language) ? language : undefined;
}
export function applyAlerts(tokens: Token[]) {
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'blockquote_open') continue;
    const first = tokens[index + 2]?.children?.[0];
    const alert = first?.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
    if (first && alert) {
      token.attrSet('class', 'alert');
      token.attrSet('data-alert', alert[1].toLowerCase());
      first.content = first.content.replace(alert[0], alert[1]);
    }
  }
}
