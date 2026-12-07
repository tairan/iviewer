import { exportContent } from './html-standalone';
import { sanitize } from '../core/sanitizer';
export async function richText(root: HTMLElement) {
  const copy = await exportContent(root);
  const originals = [root, ...root.querySelectorAll('*')].filter((el) => !el.closest('button,svg'));
  const clones = [copy, ...copy.querySelectorAll('*')].filter((el) => !el.closest('svg'));
  originals.forEach((el, i) => {
    const target = clones[i],
      style = getComputedStyle(el);
    if (target instanceof HTMLElement)
      for (const prop of [
        'color',
        'background-color',
        'font-family',
        'font-size',
        'font-style',
        'font-weight',
        'text-decoration',
        'border',
        'padding',
        'text-align',
        'white-space',
      ])
        target.style.setProperty(prop, style.getPropertyValue(prop));
  });
  const html = sanitize(copy.outerHTML, true);
  for (const math of copy.querySelectorAll<HTMLElement>('[data-latex]'))
    math.replaceWith(math.dataset.latex!);
  for (const img of copy.querySelectorAll('img')) img.replaceWith(img.alt);
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
  for (const block of copy.querySelectorAll('p,li,tr,pre,h1,h2,h3,h4,h5,h6,figure')) block.append('\n');
  return { html, text: (copy.textContent ?? '').trim() };
}
