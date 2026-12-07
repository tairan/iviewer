import { sanitize } from '../core/sanitizer';
export type Visual = SVGSVGElement | HTMLImageElement;
export function base64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
const properties = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'visibility',
];
export function styledSVG(source: SVGSVGElement) {
  const clone = source.cloneNode(true) as SVGSVGElement;
  const elements = [source, ...source.querySelectorAll('*')],
    copies = [clone, ...clone.querySelectorAll('*')];
  elements.forEach((node, i) => {
    const style = getComputedStyle(node),
      copy = copies[i];
    if (copy instanceof SVGElement)
      for (const prop of properties) {
        const value = style.getPropertyValue(prop);
        if (value)
          copy.style.setProperty(prop, value.replace(/url\(["']?[^)"']*#([^)"']+)["']?\)/g, 'url(#$1)'));
      }
  });
  clone.querySelectorAll('style').forEach((s) => s.remove());
  const bounds = source.getBoundingClientRect(),
    vb = source.viewBox.baseVal;
  const width = Math.max(1, Math.round(vb.width || bounds.width || source.width.baseVal.value)),
    height = Math.max(1, Math.round(vb.height || bounds.height || source.height.baseVal.value));
  clone.removeAttribute('style');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!vb.width) clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const svg = sanitize(clone.outerHTML, true);
  return { svg, width, height };
}
export async function rasterize(visual: Visual, scale = 2) {
  let img: HTMLImageElement, w: number, h: number;
  if (visual instanceof SVGSVGElement) {
    const { svg, width, height } = styledSVG(visual);
    w = width;
    h = height;
    img = new Image();
    img.src = 'data:image/svg+xml;base64,' + base64(new TextEncoder().encode(svg));
  } else {
    img = visual;
    w = 0;
    h = 0;
  }
  await img.decode();
  w ||= img.naturalWidth;
  h ||= img.naturalHeight;
  if (!w || !h) throw Error('Image has no dimensions');
  const factor = Math.min(scale, 8192 / w, 8192 / h, Math.sqrt(16_000_000 / (w * h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * factor));
  canvas.height = Math.max(1, Math.round(h * factor));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Image canvas unavailable');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG encoding failed'))), 'image/png'),
  );
  return {
    pngBytes: new Uint8Array(await blob.arrayBuffer()),
    widthPx: canvas.width,
    heightPx: canvas.height,
    width: w,
    height: h,
  };
}
