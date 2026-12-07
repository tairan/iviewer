import type { TocItem } from './bridge';
export function headings(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]')];
}
const outlines = new WeakMap<HTMLElement, HTMLElement[]>();
export function toc(root: HTMLElement) {
  const items: TocItem[] = [],
    stack: TocItem[] = [];
  const all = headings(root);
  outlines.set(root, all);
  for (const h of all) {
    const item = { slug: h.id, title: h.textContent ?? '', level: Number(h.tagName[1]), children: [] };
    while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
    (stack[stack.length - 1]?.children ?? items).push(item);
    stack.push(item);
  }
  return items;
}
export function activeHeading(root: HTMLElement) {
  const all = outlines.get(root) ?? headings(root);
  let low = 0,
    high = all.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (all[mid].getBoundingClientRect().top <= 32) low = mid + 1;
    else high = mid;
  }
  return all[Math.max(0, low - 1)]?.id;
}
