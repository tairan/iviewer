import { defineConfig } from 'vite';
import { katexFonts } from './vite-fonts';

export default defineConfig({
  plugins: [katexFonts()],
  build: {
    target: 'safari16',
    outDir: 'dist/quicklook',
    emptyOutDir: true,
    lib: {
      entry: 'src/quicklook/main.ts',
      formats: ['iife'],
      name: 'QuickLook',
      fileName: () => 'quicklook-ssr.js',
      cssFileName: 'quicklook',
    },
  },
});
