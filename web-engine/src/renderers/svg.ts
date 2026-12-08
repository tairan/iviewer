import { XMLValidator } from 'fast-xml-parser';
import { sanitize } from '../core/sanitizer';

const numeric = (value: string | null) => {
  const match = value?.trim().match(/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/i);
  return match ? Number(match[0]) : undefined;
};

export function render(source: string): string {
  if (!source.trim()) throw Error('SVG source is empty');
  if (/<!DOCTYPE\b/i.test(source)) throw Error('SVG DOCTYPE is not allowed');
  const validation = XMLValidator.validate(source);
  if (validation !== true) throw Error(`Invalid SVG XML: ${typeof validation === 'object' ? validation.err.msg : 'malformed document'}`);
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = document.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg') throw Error('SVG source must have an <svg> root element');
  const safe = sanitize(source, true);
  const sanitized = new DOMParser().parseFromString(safe, 'image/svg+xml').documentElement;
  if (!sanitized || sanitized.localName.toLowerCase() !== 'svg') throw Error('SVG content was removed by sanitization');
  const viewBox = sanitized.getAttribute('viewBox')?.trim().match(/^(-?\d*\.?\d+(?:e[-+]?\d+)?\s+){3}-?\d*\.?\d+(?:e[-+]?\d+)?$/i);
  const width = numeric(sanitized.getAttribute('width'));
  const height = numeric(sanitized.getAttribute('height'));
  let finalWidth = width && width > 0 ? width : 680;
  let finalHeight = height && height > 0 ? height : 380;
  if (!viewBox) {
    sanitized.setAttribute('viewBox', `0 0 ${finalWidth} ${finalHeight}`);
  } else {
    const values = sanitized.getAttribute('viewBox')!.split(/\s+/).map(Number);
    if (values[2] > 0 && values[3] > 0) {
      if (!width || width <= 0) finalWidth = values[2];
      if (!height || height <= 0) finalHeight = values[3];
    }
  }
  sanitized.setAttribute('width', String(finalWidth));
  sanitized.setAttribute('height', String(finalHeight));
  sanitized.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns', 'http://www.w3.org/2000/svg');
  return sanitize(sanitized.outerHTML, true);
}
