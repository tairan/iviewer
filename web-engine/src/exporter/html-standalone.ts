import readerCSS from '../reader.css?inline';
import mathCSS from 'katex/dist/katex.min.css?inline';
import { base64, rasterize, styledSVG } from './diagram-rasterizer';
import { escape, sanitize } from '../core/sanitizer';
export async function exportContent(root: HTMLElement) {
  const copy = root.cloneNode(true) as HTMLElement;
  copy.removeAttribute('style');
  const visuals = root.querySelectorAll<SVGSVGElement | HTMLImageElement>('.diagram-block > svg,img');
  const clones = copy.querySelectorAll('.diagram-block > svg,img');
  for (const [i, v] of [...visuals].entries()) {
    if (v instanceof SVGSVGElement) clones[i].outerHTML = styledSVG(v).svg;
    else if (v.hasAttribute('src'))
      clones[i].setAttribute('src', 'data:image/png;base64,' + base64((await rasterize(v, 1)).pngBytes));
  }
  copy.querySelectorAll('button').forEach((el) => el.remove());
  return copy;
}
export async function standalone(root: HTMLElement) {
  const copy = await exportContent(root),
    doc = document.documentElement;
  for (const el of copy.querySelectorAll('a[href]'))
    if (!el.getAttribute('href')!.startsWith('#')) el.removeAttribute('href');
  return `<!doctype html><html lang="${escape(doc.lang || 'en')}" class="${escape(doc.className)}" style="${escape(doc.style.cssText)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'"><title>${escape(root.querySelector('h1')?.textContent ?? 'Document')}</title><style>${readerCSS}\n${mathCSS}</style></head><body>${sanitize(copy.outerHTML, true)}</body></html>`;
}
