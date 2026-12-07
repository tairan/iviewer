import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
// WKWebView supports WOFF2. Only the single-file HTML export needs data URLs.
export function katexFonts(): Plugin {
  return {
    name: 'offline-katex-fonts',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('/katex.min.css')) return;
      const css = code.replace(
        /,url\([^)]*\.woff\) format\("woff"\),url\([^)]*\.ttf\) format\("truetype"\)/g,
        '',
      );
      if (!id.includes('?inline')) return css;
      return css.replace(
        /url\((fonts\/[\w-]+\.woff2)\)/g,
        (_, file: string) =>
          `url(data:font/woff2;base64,${readFileSync(resolve(dirname(id.split('?')[0]), file)).toString('base64')})`,
      );
    },
  };
}
