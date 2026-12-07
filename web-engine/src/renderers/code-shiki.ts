import { createHighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import { bundledLanguages, type BundledLanguage } from 'shiki/langs';
import light from 'shiki/themes/github-light.mjs';
import dark from 'shiki/themes/github-dark.mjs';
import { sanitize } from '../core/sanitizer';

let engine: ReturnType<typeof createHighlighterCore> | undefined;
export async function highlight(block: HTMLElement, darkMode: boolean) {
  const pre = block.querySelector('pre');
  if (!pre) return;
  const lang = block.dataset.language as BundledLanguage;
  const source = pre.textContent ?? '';
  try {
    const highlighter = await (engine ??= createHighlighterCore({
      themes: [light, dark],
      langs: [],
      engine: createOnigurumaEngine(import('shiki/wasm')),
    }));
    const load = Object.hasOwn(bundledLanguages, lang) && bundledLanguages[lang];
    if (load && !highlighter.getLoadedLanguages().includes(lang)) await highlighter.loadLanguage(load);
    const template = document.createElement('template');
    template.innerHTML = sanitize(
      highlighter.codeToHtml(source, {
        lang: load ? lang : 'text',
        theme: darkMode ? 'github-dark' : 'github-light',
      }),
    );
    const next = template.content.querySelector('pre')!;
    if (pre.dataset.sourceLine) next.dataset.sourceLine = pre.dataset.sourceLine;
    pre.replaceWith(next);
    return true;
  } catch {
    /* Plain source remains readable if a grammar cannot tokenize this block. */
  }
}

export function deferHighlighting(blocks: NodeListOf<HTMLElement>, darkMode: boolean, didHighlight: () => void) {
  const pending = new Map<HTMLElement, Promise<void> | undefined>();
  function hydrate(block: HTMLElement) {
    if (!pending.has(block)) return;
    const job = pending.get(block);
    if (job) return job;
    observer.unobserve(block);
    const work = highlight(block, darkMode).then(replaced => {
      if (pending.delete(block) && replaced) didHighlight();
    });
    pending.set(block, work);
    return work;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) void hydrate(entry.target as HTMLElement);
  }, { rootMargin: '240px' });
  for (const block of blocks) {
    pending.set(block, undefined);
    observer.observe(block);
  }
  return {
    hydrate,
    hydrateAll: () => Promise.all(Array.from(pending.keys(), hydrate)),
    disconnect() {
      observer.disconnect();
      pending.clear();
    },
  };
}
