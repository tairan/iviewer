import { translated } from '../core/language';
import MarkdownIt from 'markdown-it';
import emoji from 'markdown-it-emoji/lib/data/full.mjs';
import tasks from 'markdown-it-task-lists';
import footnote from 'markdown-it-footnote';
import { frontmatter, metadataCard, applyAlerts, diagramType } from '../core/markdown';
import { mathSyntax } from '../core/math-syntax';
import { mathHTML } from '../renderers/math-katex';
import 'katex/dist/katex.min.css';
import './quicklook.css';
import mathCSS from 'katex/dist/katex.min.css?inline';
import previewCSS from './quicklook.css?inline';

// Only parser-generated tokens can emit markup. Raw HTML is always escaped.
const md = new MarkdownIt({ html: false }).use(tasks).use(footnote).use(mathSyntax, mathHTML);
const escape = md.utils.escapeHtml;
md.renderer.rules.text = (tokens, i) => escape(tokens[i].content.replace(/:([\w+-]+):/g,
  (literal, name: string) => Object.hasOwn(emoji, name) ? emoji[name] : literal));
md.validateLink = (href) => href.startsWith('#');
md.renderer.rules.image = (tokens, i) => escape(tokens[i].content);
md.renderer.rules.table_open = () => '<div class="table-scroll"><table>';
md.renderer.rules.table_close = () => '</table></div>';
md.renderer.rules.fence = (tokens, i, _options, env) => {
  const { content, info } = tokens[i];
  const lang = info.trim().split(/\s+/)[0].toLowerCase();
  const type = diagramType(lang, content);
  if (type) return `<figure class="code-block"><figcaption>${escape(type)} · ${translated('Open in iViewer for the diagram', env.language)}</figcaption><pre>${escape(content)}</pre></figure>`;
  const code = escape(content).replace(/\b(?:const|let|function|def|class|return|import|if|else|int|true|false|SELECT|FROM)\b/g, '<span class="quick-keyword">$&</span>');
  return `<section class="code-block"><header>${escape(lang || 'text')}</header><pre><code>${code}</code></pre></section>`;
};
const banner = 'Document truncated for Quick Look — press Return or open in iViewer for full view & diagrams.';
function renderQuickLookHTML(markdown: string, options: { truncated: boolean; filename: string; locale?: string }) {
  const { meta, body } = frontmatter(markdown.replace(/\r\n?/g, '\n'));
  const env = { language: options.locale === 'zh-Hans' ? 'zh-Hans' : 'en' };
  const tokens = md.parse(body, env);
  applyAlerts(tokens);
  const rendered = metadataCard(meta, env.language) + md.renderer.render(tokens, md.options, env);
  return `<!doctype html><html lang="${env.language}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"><title>${escape(options.filename)}</title><style>${previewCSS}${rendered.includes('class="katex"') ? mathCSS : ''}</style></head><body><main>${rendered}${options.truncated ? `<footer class="truncated">${escape(translated(banner, env.language))}</footer>` : ''}</main></body></html>`;
}
Object.assign(globalThis, { renderQuickLookHTML });
