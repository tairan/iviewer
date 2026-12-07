import {
  Document,
  Paragraph,
  TextRun,
  Table,
  TableCell,
  TableRow,
  HeadingLevel,
  ExternalHyperlink,
  InternalHyperlink,
  ImageRun,
  ImportedXmlComponent,
  Packer,
  WidthType,
  LevelFormat,
  Bookmark,
  type IParagraphOptions,
  type IRunOptions,
} from 'docx';
import type { ExportOptions } from '../core/bridge';
import type { parseDocument } from '../core/parser';
import { latexToOmml } from './mathml-to-omml';
import { rasterize } from './diagram-rasterizer';
const wordColor = (value: string, fallback: string) => {
  if (/^#[\da-f]{6}$/i.test(value)) return value.slice(1);
  if (/^#[\da-f]{3}$/i.test(value))
    return value
      .slice(1)
      .split('')
      .map((c) => c + c)
      .join('');
  const rgb = value.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  return rgb
    ? rgb
        .slice(1)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
    : fallback;
};
type Run = TextRun | ImageRun | ExternalHyperlink | InternalHyperlink | ImportedXmlComponent;
export async function buildDocx(
  root: HTMLElement,
  tokens: ReturnType<typeof parseDocument>['tokens'],
  options: ExportOptions,
  hydrateAllForExport: () => Promise<void>,
) {
  await hydrateAllForExport();
  const style = getComputedStyle(document.documentElement),
    variable = (n: string) => style.getPropertyValue(`--iv-${n}`).trim();
  const mono = variable('font-mono') || 'Menlo',
    fg = wordColor(variable('fg'), '24292F'),
    panel = wordColor(variable('code-bg'), 'F6F8FA'),
    heading = wordColor(variable('heading'), fg);
  const font = {
    ascii: variable('font-sans') || 'Arial',
    hAnsi: variable('font-sans') || 'Arial',
    eastAsia: variable('font-cjk') || 'PingFang SC',
  };
  const emTwips = 240 * (Number(variable('zoom')) || 1);
  const spacing = {
    after: Math.round(emTwips * (Number(variable('paragraph-gap')) || 1)),
    line: Math.round(240 * (Number(variable('line-height')) || 1.65)),
  };
  const listStep = Math.round(emTwips * (Number(variable('list-indent')) || 2.5));
  const levels = Object.values(HeadingLevel).slice(0, 6);
  const bookmarks = new Map(
    [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((el, i) => [el.id, `Heading_${i + 1}`]),
  );
  const edge = { style: 'single' as const, size: 4, color: wordColor(variable('border'), 'D0D7DE') };
  // Connect each top-level token to its final DOM block. This keeps token order and
  // heading/list semantics while using the actual Shiki spans and hydrated SVGs.
  const topLevel = tokens.filter((t) => t.level === 0 && t.nesting !== -1 && t.map);
  const elements = [...root.children];
  const byLine = new Map<string, number>();
  elements.forEach((el, index) => {
    const line =
      el.getAttribute('data-source-line') ??
      el.querySelector('[data-source-line]')?.getAttribute('data-source-line');
    if (line !== null && line !== undefined) byLine.set(line, index);
  });
  const letter = options.paperSize.toLowerCase() === 'letter',
    width = letter ? 12240 : 11906,
    margin = 1080;
  const maxWidth = (width - 2 * margin) / 15;
  async function inline(node: Node, format: IRunOptions = {}): Promise<Run[]> {
    if (node.nodeType === Node.TEXT_NODE)
      return [new TextRun({ ...format, text: node.textContent ?? '' })];
    if (!(node instanceof Element) || node.matches('button,style')) return [];
    if (node.matches('[data-latex]'))
      return [
        ImportedXmlComponent.fromXmlString(
          latexToOmml(node.getAttribute('data-latex')!, node.tagName === 'DIV'),
        ),
      ];
    if (node instanceof HTMLImageElement || node instanceof SVGSVGElement) {
      if (node instanceof HTMLImageElement && !node.hasAttribute('src')) return [new TextRun(node.alt)];
      const r = await rasterize(node, options.imageScale),
        factor = Math.min(1, maxWidth / r.width);
      return [
        new ImageRun({
          type: 'png',
          data: r.pngBytes,
          transformation: { width: Math.round(r.width * factor), height: Math.round(r.height * factor) },
        }),
      ];
    }
    if (node.matches('input[type=checkbox]'))
      return [new TextRun((node as HTMLInputElement).checked ? '☑ ' : '☐ ')];
    if (node.tagName === 'BR') return [new TextRun({ break: 1 })];
    const next = { ...format };
    if (node.matches('b,strong,th')) next.bold = true;
    if (node.matches('i,em')) next.italics = true;
    if (node.matches('s,del')) next.strike = true;
    if (node.matches('code')) next.font = mono;
    if (node instanceof HTMLElement && node.style.color) next.color = wordColor(node.style.color, fg);
    const contents: Run[] = [];
    for (const n of node.childNodes) contents.push(...(await inline(n, next)));
    if (node.matches('a[href]')) {
      const href = node.getAttribute('href')!,
        children = contents.filter(
          (r): r is TextRun | ImageRun => r instanceof TextRun || r instanceof ImageRun,
        );
      if (href.startsWith('#'))
        return [
          new InternalHyperlink({ anchor: bookmarks.get(href.slice(1)) ?? href.slice(1), children }),
        ];
      return [new ExternalHyperlink({ link: href, children })];
    }
    return contents;
  }
  function para(runs: Run[], opts: IParagraphOptions = {}) {
    const p = new Paragraph(opts);
    for (const run of runs) p.addChildElement(run);
    return p;
  }
  const children: (Paragraph | Table)[] = [];
  let instance = 0;
  async function block(
    el: Element,
    opts: IParagraphOptions = {},
    depth = 0,
    token?: (typeof tokens)[number],
  ) {
    if (el.matches('ul,ol')) {
      const ref = el.tagName === 'OL' ? 'ordered' : 'bullets',
        number = ++instance;
      for (const li of el.children) {
        const runs: Run[] = [],
          nested: Element[] = [];
        for (const n of li.childNodes) {
          if (n instanceof Element && n.matches('ul,ol')) nested.push(n);
          else runs.push(...(await inline(n)));
        }
        children.push(
          para(runs, {
            ...opts,
            numbering: { reference: ref, level: Math.min(8, depth), instance: number },
          }),
        );
        for (const list of nested) await block(list, opts, depth + 1);
      }
      return;
    }
    if (el.matches('.table-scroll')) {
      for (const table of el.children) await block(table);
      return;
    }
    if (el instanceof HTMLTableElement) {
      const rows: TableRow[] = [];
      for (const tr of el.rows) {
        const cells: TableCell[] = [];
        for (const cell of tr.cells) {
          const align = cell.style.textAlign;
          const alignment = align === 'right' || align === 'center' ? align : 'left';
          cells.push(
            new TableCell({
              shading:
                cell.tagName === 'TH' ? { fill: wordColor(variable('table-header'), panel) } : undefined,
              children: [para(await inline(cell), { alignment })],
            }),
          );
        }
        rows.push(new TableRow({ tableHeader: !!tr.closest('thead'), children: cells }));
      }
      children.push(
        new Table({
          rows,
          borders: {
            top: edge,
            bottom: edge,
            left: edge,
            right: edge,
            insideHorizontal: edge,
            insideVertical: edge,
          },
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
      );
      return;
    }
    if (el.matches('blockquote')) {
      for (const child of el.children)
        await block(child, {
          indent: { left: 360 },
          border: {
            left: { style: 'single', size: 12, color: wordColor(variable('accent'), '0969DA') },
          },
        });
      return;
    }
    if (el.matches('.code-block')) {
      const code = el.querySelector('code')!,
        lines = code.querySelectorAll(':scope > .line');
      const codeStyle = {
        shading: { fill: panel }, spacing: { after: 0 },
        border: { top: edge, right: edge, bottom: edge, left: edge },
      };
      if (lines.length)
        for (const line of lines)
          children.push(para(await inline(line, { font: mono }), codeStyle));
      else
        for (const line of (code.textContent ?? '').split('\n'))
          children.push(para([new TextRun({ font: mono, text: line })], codeStyle));
      return;
    }
    if (el.matches('h1,h2,h3,h4,h5,h6')) {
      const level = Number((token?.tag || el.tagName)[1]);
      children.push(
        new Paragraph({
          heading: levels[level - 1],
          children: [
            new Bookmark({
              id: bookmarks.get(el.id)!,
              children: [new TextRun({ text: el.textContent ?? '', bold: true, color: heading })],
            }),
          ],
        }),
      );
      return;
    }
    children.push(para(await inline(el), opts));
  }
  let cursor = 0;
  for (const token of topLevel) {
    const line = token.attrGet('data-source-line');
    const index = line ? byLine.get(line) : undefined;
    if (index === undefined || index < cursor) continue;
    // Unmapped siblings include frontmatter, block math and literal HTML blocks.
    while (cursor < index) await block(elements[cursor++]);
    await block(elements[cursor++], {}, 0, token);
  }
  while (cursor < elements.length) await block(elements[cursor++]);
  const config = ['ordered', 'bullets'].map((ref) => ({
    reference: ref,
    levels: Array.from({ length: 9 }, (_, level) => ({
      level,
      format: ref === 'ordered' ? LevelFormat.DECIMAL : LevelFormat.BULLET,
      text: ref === 'ordered' ? `%${level + 1}.` : '•',
      style: { paragraph: { indent: { left: listStep * (level + 1), hanging: Math.round(emTwips) } } },
    })),
  }));
  const doc = new Document({
    background: options.printBackground ? { color: wordColor(variable('bg'), 'FFFFFF') } : undefined,
    styles: {
      default: {
        document: {
          run: { font, color: fg, size: Math.round(emTwips / 10) },
          paragraph: { spacing },
        },
      },
    },
    numbering: { config },
    sections: [
      {
        properties: {
          page: {
            size: { width, height: letter ? 15840 : 16838 },
            margin: { left: margin, right: margin, top: margin, bottom: margin },
          },
        },
        children,
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
