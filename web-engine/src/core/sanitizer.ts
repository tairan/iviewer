import DOMPurify from 'dompurify';

export { escape } from './markdown';
const forbidden = [
  'script',
  'iframe',
  'object',
  'embed',
  'foreignObject',
  'form',
  'base',
  'link',
  'meta',
  'animate',
  'animateTransform',
  'set',
  'image',
  'audio',
  'video',
  'source',
];
function policy(svg: boolean) {
  return {
    FORBID_TAGS: svg ? forbidden : [...forbidden, 'style'],
    FORBID_ATTR: ['srcset', 'formaction', 'action', 'autofocus', 'name'],
    ADD_ATTR: ['viewBox', 'preserveAspectRatio', 'marker-end', 'marker-start', 'crossorigin'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|iviewer-local):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  };
}
export function sanitize(html: string, svg = false): string {
  return DOMPurify.sanitize(html, policy(svg));
}
export function sanitizedFragment(html: string): DocumentFragment {
  return DOMPurify.sanitize(html, { ...policy(false), RETURN_DOM_FRAGMENT: true }) ?? document.createDocumentFragment();
}
// Raw Markdown HTML gets no styling, renderer classes or application data attributes.
export function rawHTML(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'div',
      'span',
      'b',
      'i',
      'em',
      'strong',
      's',
      'br',
      'hr',
      'ul',
      'ol',
      'li',
      'blockquote',
      'a',
      'img',
      'details',
      'summary',
      'sub',
      'sup',
      'kbd',
      'code',
      'pre',
      'table',
      'thead',
      'tbody',
      'tr',
      'td',
      'th',
      'svg',
      'title',
      'path',
      'circle',
      'rect',
    ],
    ALLOWED_ATTR: [
      'href',
      'src',
      'alt',
      'title',
      'open',
      'viewBox',
      'd',
      'x',
      'y',
      'r',
      'width',
      'height',
    ],
    ALLOW_DATA_ATTR: false,
  });
}
export function localImages(root: ParentNode, baseDir: string) {
  for (const img of root.querySelectorAll('img')) {
    const original = img.getAttribute('src')?.trim();
    img.removeAttribute('src');
    if (!original) continue;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(original)) {
      img.src = original;
      continue;
    }
    let path: string;
    try {
      path = decodeURIComponent(original);
    } catch {
      continue;
    }
    if (/^(?:[a-z][\w+.-]*:|\/)|[\\\u0000-\u001f]/i.test(path)) continue;
    // Only native can decide whether the normalized candidate is in a grant.
    // Treat encoded traversal differently from an ordinary Markdown parent reference.
    if (/(?:^|\/)(?:%2e%2e|\.%2e|%2e\.)(?:\/|$)/i.test(original)) continue;
    const native = !!baseDir || location.protocol === 'iviewer-app:';
    const directory = native ? baseDir : decodeURIComponent(new URL('.', location.href).pathname);
    const parts: string[] = [];
    let outside = false;
    for (const part of `${directory}/${path}`.split('/')) {
      if (part === '..') {
        if (!parts.length) {
          outside = true;
          break;
        }
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    if (outside || !parts.length) continue;
    img.dataset.originalSrc = original;
    img.crossOrigin = 'anonymous';
    img.src =
      native
        ? `iviewer-local://asset?path=${encodeURIComponent('/' + parts.join('/'))}`
        : '/' + parts.map(encodeURIComponent).join('/');
  }
}
