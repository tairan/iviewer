import MarkdownIt from 'markdown-it';
import { full as emoji } from 'markdown-it-emoji';
import footnote from 'markdown-it-footnote';
import tasks from 'markdown-it-task-lists';
import { frontmatter, metadataCard, diagramType, applyAlerts } from './markdown';
export { frontmatter } from './markdown';
import { escape, localImages, rawHTML, sanitizedFragment } from './sanitizer';
import { splitSlides } from '../features/slidev';
import { mathHTML } from '../renderers/math-katex';
import { mathSyntax } from './math-syntax';

const md = new MarkdownIt({ html: true, linkify: true })
  .use(emoji)
  .use(footnote)
  .use(tasks)
  .use(mathSyntax, mathHTML);
md.renderer.rules.html_block = (tokens, i) => {
  const html = tokens[i].content;
  // Markdown inside a details block is often separated from its summary by a blank line.
  if (/^\s*<\/details>\s*$/i.test(html)) return '</details>';
  const cleaned = rawHTML(html);
  if (/^\s*<details\b/i.test(html) && !/<\/details>/i.test(html))
    return cleaned.replace(/<\/details>\s*$/i, '');
  return cleaned;
};
md.block.ruler.before('paragraph', 'definition_list', (state, start, end, silent) => {
  const line = (i: number) => state.src.slice(state.bMarks[i] + state.tShift[i], state.eMarks[i]);
  if (start + 1 >= end || !/^:\s+/.test(line(start + 1))) return false;
  if (silent) return true;
  const list = state.push('dl_open', 'dl', 1);
  state.push('dt_open', 'dt', 1);
  const term = state.push('inline', '', 0);
  term.content = line(start);
  term.children = [];
  state.push('dt_close', 'dt', -1);
  let next = start + 1;
  while (next < end && /^:\s+/.test(line(next))) {
    state.push('dd_open', 'dd', 1);
    const def = state.push('inline', '', 0);
    def.children = [];
    def.content = line(next++).replace(/^:\s+/, '');
    while (next < end && state.sCount[next] > state.blkIndent && line(next).trim())
      def.content += '\n' + line(next++);
    state.push('dd_close', 'dd', -1);
  }
  state.push('dl_close', 'dl', -1);
  list.map = [start, next];
  state.line = next;
  return true;
});
md.renderer.rules.html_inline = (tokens, i) => {
  const html = tokens[i].content;
  if (/^<input class="task-list-item-checkbox"(?: checked="")? disabled="" type="checkbox">$/.test(html))
    return html;
  if (/^<\/?(?:details|summary|strong|em|b|i|s|kbd|sup|sub|span)>$/i.test(html)) return html;
  return rawHTML(html);
};
md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, i, _options, env) => {
  const token = tokens[i];
  const lang = token.info.trim().split(/\s+/)[0].toLowerCase() || 'text';
  const type = diagramType(lang, token.content);
  const line = (token.map?.[0] ?? 0) + env.offset + 1;
  const source = escape(token.content.replace(/\n$/, ''));
  if (type && !env.disabled.includes(type) && !(type === 'vega-lite' && env.disabled.includes('vega')))
    return `<figure class="diagram-block" data-source-line="${line}" data-type="${type}"><pre>${source}</pre></figure>`;
  return `<section class="code-block" data-language="${escape(lang)}"><header><span>${escape(lang)}</span><button type="button" class="copy-code">Copy</button></header><pre data-source-line="${line}"><code>${source}</code></pre></section>`;
};
export function parseDocument(
  source: string,
  options: { language?: string; baseDir?: string; showFrontmatter?: boolean; disabled?: string[] } = {},
) {
  const { meta, body, offset } = frontmatter(source.replace(/\r\n?/g, '\n'));
  const env = { offset, disabled: options.disabled ?? [] };
  const tokens = md.parse(body, env);
  const used = new Set<string>();
  for (const [i, t] of tokens.entries()) {
    if (t.map && t.block && t.nesting >= 0) t.attrSet('data-source-line', String(t.map[0] + offset + 1));
    if (t.type === 'heading_open') {
      const title = tokens[i + 1].children?.map((c) => c.content).join('') || tokens[i + 1].content;
      const base =
        title
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{N}\s_-]/gu, '')
          .trim()
          .replace(/\s+/g, '-') || 'heading';
      let id = base;
      for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      t.attrSet('id', id);
    }
  }
  applyAlerts(tokens);
  const card = options.showFrontmatter === false ? '' : metadataCard(meta, options.language);
  const fragment = sanitizedFragment(
    card +
      (md.renderer.render(tokens, md.options, env) || '<p class="empty">This document is empty.</p>'),
  );
  localImages(fragment, options.baseDir ?? '');
  for (const table of fragment.querySelectorAll('table')) {
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.replaceWith(wrapper);
    wrapper.append(table);
  }
  const hasSlidev =
    ['theme', 'layout', 'slides'].some((k) => Object.hasOwn(meta, k)) ||
    (tokens.filter((t) => t.type === 'hr' && t.markup === '---').length >= 2 &&
      (/^(?:layout|transition|class|clicks):/m.test(body) || splitSlides(source).filter(page => page.trim()).length >= 3));
  return { tokens, fragment, hasSlidev };
}
