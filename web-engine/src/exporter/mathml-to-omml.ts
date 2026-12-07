import temml from 'temml';
import { escape } from '../core/sanitizer';
const ns = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const tag = (name: string, body: string) => `<m:${name}>${body}</m:${name}>`;
const value = (name: string, v: string) => `<m:${name} m:val="${escape(v)}"/>`;
const run = (text: string) => tag('r', `<m:t xml:space="preserve">${escape(text)}</m:t>`);
const scriptTags = ['munder', 'mover', 'munderover', 'msub', 'msup', 'msubsup'];
function largeOperator(node: Element): Element | undefined {
  if (node.localName === 'mrow' && node.children.length === 1) return largeOperator(node.children[0]);
  if (
    scriptTags.includes(node.localName) &&
    /^[∫∬∭∮∑∏⋃⋂]$/.test(node.firstElementChild?.textContent ?? '')
  )
    return node;
}
function convert(el: Element, operand = ''): string {
  const nodes = [...el.children],
    sub = (i: number) => (nodes[i] ? convert(nodes[i]) : ''),
    all = () => nodes.map((n) => convert(n)).join('');
  const kind = el.localName,
    base = nodes[0]?.textContent ?? '';
  if (scriptTags.includes(kind) && /^[∫∬∭∮∑∏⋃⋂]$/.test(base)) {
    const lower = !['mover', 'msup'].includes(kind),
      upper = !['munder', 'msub'].includes(kind);
    return tag(
      'nary',
      tag(
        'naryPr',
        value('chr', base) +
          value('limLoc', kind.includes('under') || kind === 'mover' ? 'undOvr' : 'subSup') +
          value('subHide', lower ? '0' : '1') +
          value('supHide', upper ? '0' : '1'),
      ) +
        tag('sub', lower ? sub(1) : '') +
        tag('sup', upper ? sub(lower ? 2 : 1) : '') +
        tag('e', operand),
    );
  }
  switch (kind) {
    case 'math':
    case 'mrow': {
      const parts: string[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const op = largeOperator(nodes[i]);
        if (!op) {
          parts.push(convert(nodes[i]));
          continue;
        }
        let body = '';
        while (
          i + 1 < nodes.length &&
          !(nodes[i + 1].localName === 'mo' && /^[=+−,;]$/.test(nodes[i + 1].textContent ?? '')) &&
          !largeOperator(nodes[i + 1])
        )
          body += convert(nodes[++i]);
        parts.push(convert(op, body));
      }
      return parts.join('');
    }
    case 'mi':
    case 'mn':
    case 'mo':
    case 'mtext':
    case 'ms':
      return run(el.textContent ?? '');
    case 'mspace':
      return run(' ');
    case 'mfrac':
      return tag('f', tag('num', sub(0)) + tag('den', sub(1)));
    case 'mroot':
    case 'msqrt':
      return tag(
        'rad',
        tag('radPr', value('degHide', kind === 'msqrt' ? '1' : '0')) +
          tag('deg', kind === 'msqrt' ? '' : sub(1)) +
          tag('e', kind === 'msqrt' ? all() : sub(0)),
      );
    case 'msub':
      return tag('sSub', tag('e', sub(0)) + tag('sub', sub(1)));
    case 'msup':
      return tag('sSup', tag('e', sub(0)) + tag('sup', sub(1)));
    case 'msubsup':
      return tag('sSubSup', tag('e', sub(0)) + tag('sub', sub(1)) + tag('sup', sub(2)));
    case 'mover':
      return tag('limUpp', tag('e', sub(0)) + tag('lim', sub(1)));
    case 'munder':
      return tag('limLow', tag('e', sub(0)) + tag('lim', sub(1)));
    case 'munderover':
      return tag(
        'limUpp',
        tag('e', tag('limLow', tag('e', sub(0)) + tag('lim', sub(1)))) + tag('lim', sub(2)),
      );
    case 'mfenced':
      return tag(
        'd',
        tag(
          'dPr',
          value('begChr', el.getAttribute('open') ?? '(') +
            value('endChr', el.getAttribute('close') ?? ')') +
            value('sepChr', (el.getAttribute('separators') ?? ',').slice(0, 1)),
        ) + nodes.map((n) => tag('e', convert(n))).join(''),
      );
    case 'mtable':
      return tag('m', all());
    case 'mtr':
      return tag('mr', all());
    case 'mtd':
      return tag('e', all());
    case 'semantics':
      return sub(0);
    case 'annotation':
      return '';
    default:
      return nodes.length ? all() : run(el.textContent ?? '');
  }
}
export function mathmlToOmml(xml: string, display = false) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (root.localName !== 'math') throw Error('Invalid MathML');
  const math = `<m:oMath xmlns:m="${ns}">${convert(root)}</m:oMath>`;
  return display ? `<m:oMathPara xmlns:m="${ns}">${math}</m:oMathPara>` : math;
}
export function latexToOmml(source: string, display = false) {
  try {
    return mathmlToOmml(
      temml.renderToString(source, { xml: true, displayMode: display, throwOnError: true }),
      display,
    );
  } catch {
    return `<m:oMath xmlns:m="${ns}">${run(source)}</m:oMath>`;
  }
}
