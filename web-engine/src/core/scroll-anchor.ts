import type { ScrollAnchor } from './bridge';
const indexes = new WeakMap<HTMLElement, HTMLElement[]>();
export function indexBlocks(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-source-line]')].filter(
    (n) =>
      n.matches('h1,h2,h3,h4,h5,h6,p,pre,blockquote,table,ul,ol,hr,figure') &&
      !n.matches('.diagram-block pre') &&
      n.getClientRects().length,
  );
  indexes.set(root, blocks);
  return blocks;
}
export function captureAnchor(root: HTMLElement): ScrollAnchor {
  const blocks = indexes.get(root) ?? indexBlocks(root);
  let low = 0,
    high = blocks.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (blocks[mid].getBoundingClientRect().top <= 0) low = mid + 1;
    else high = mid;
  }
  const el = blocks[Math.max(0, low - 1)];
  return {
    sourceLine: Number(el?.dataset.sourceLine ?? 1),
    offsetRatio: (el?.getBoundingClientRect().top ?? 0) / Math.max(1, innerHeight),
  };
}
export function restoreAnchor(root: HTMLElement, anchor: ScrollAnchor) {
  const blocks = indexes.get(root) ?? indexBlocks(root);
  const closest = blocks.reduce<HTMLElement | undefined>(
    (best, b) =>
      !best ||
      Math.abs(Number(b.dataset.sourceLine) - anchor.sourceLine) <
        Math.abs(Number(best.dataset.sourceLine) - anchor.sourceLine)
        ? b
        : best,
    undefined,
  );
  if (closest)
    window.scrollBy(0, closest.getBoundingClientRect().top - anchor.offsetRatio * innerHeight);
}
// Lines in the common suffix survive edits made above the viewport.
export function rebaseAnchor(anchor: ScrollAnchor, before: string, after: string) {
  const old = before.split('\n'),
    next = after.split('\n');
  if (old.length === next.length) return anchor;
  let suffix = 0;
  while (
    suffix < Math.min(old.length, next.length) &&
    old[old.length - 1 - suffix] === next[next.length - 1 - suffix]
  )
    suffix++;
  return anchor.sourceLine <= old.length - suffix
    ? anchor
    : { ...anchor, sourceLine: anchor.sourceLine + next.length - old.length };
}
