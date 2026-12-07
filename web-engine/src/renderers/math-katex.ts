import katex from 'katex';
import { escape } from '../core/markdown';
export function mathHTML(source: string, block: boolean, nativeMath = false) {
  const tag = block ? 'div' : 'span';
  try {
    return `<${tag} class="iv-math" data-latex="${escape(source)}">${katex.renderToString(source, { displayMode: block, trust: false, throwOnError: true, output: nativeMath ? 'mathml' : 'htmlAndMathml' })}</${tag}>`;
  } catch (error) {
    return `<${tag} class="math-error">${escape(source)} — ${escape(String(error))}</${tag}>`;
  }
}
