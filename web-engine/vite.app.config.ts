import { defineConfig } from 'vite';

import { katexFonts } from './vite-fonts';

export default defineConfig({
  plugins: [
    katexFonts(),
    {
      name: 'infographic-offline-resources',
      enforce: 'pre',
      transform(_, id) {
        if (!id.includes('/@antv/infographic/esm/')) return;
        if (id.endsWith('/renderer/fonts/built-in.js')) return 'export const BUILT_IN_FONTS = []';
        if (id.endsWith('/resource/loaders/remote.js'))
          return 'export async function loadRemoteResource() { return null }';
        if (id.endsWith('/resource/loaders/search.js'))
          return 'export async function loadSearchResource() { return null }';
      },
    },
  ],
  root: 'src/app',
  base: './',
  build: { target: 'safari16', modulePreload: false, outDir: '../../dist/app', emptyOutDir: true },
});
