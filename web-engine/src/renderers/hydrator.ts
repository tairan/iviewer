import { translated } from '../core/language';
import { sanitize } from '../core/sanitizer';
const engines = {
  mermaid: () => import('./mermaid'),
  vega: () => import('./vega'),
  'vega-lite': () => import('./vega'),
  graphviz: () => import('./graphviz'),
  drawio: () => import('./drawio'),
  canvas: () => import('./canvas'),
  infographic: () => import('./infographic'),
  plantuml: () => import('./plantuml'),
  echarts: () => import('./echarts'),
  svg: () => import('./svg'),
};
type Kind = keyof typeof engines;
interface Diagram {
  type: Kind;
  source: string;
  dark: boolean;
  language: string;
  key: string;
}
function describe(block: HTMLElement, dark: boolean, language: string): Diagram {
  const type = block.dataset.type as Kind,
    source = block.querySelector('pre')?.textContent ?? '';
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  return { type, source, dark, language, key: `${type}/${dark}/${language}/${hash}` };
}
export class Hydrator {
  private descriptions = new WeakMap<HTMLElement, Diagram>();
  private cache = new Map<string, { source: string; svg: string }>();
  private jobs = new Map<HTMLElement, Promise<void>>();
  private queue: (() => Promise<void>)[] = [];
  private running = 0;
  private observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) void this.hydrateBlock(e.target as HTMLElement);
    },
    { rootMargin: '160px' },
  );
  constructor(private root: HTMLElement) {}
  replace(fragment: DocumentFragment, dark: boolean, language = 'en') {
    this.observer.disconnect();
    const old = new Map<string, HTMLElement[]>();
    for (const node of this.root.querySelectorAll<HTMLElement>('.diagram-block')) {
      const d = this.descriptions.get(node);
      if (!d) continue;
      const group = old.get(d.key) ?? [];
      group.push(node);
      old.set(d.key, group);
    }
    const blocks: HTMLElement[] = [];
    for (let node of fragment.querySelectorAll<HTMLElement>('.diagram-block')) {
      const d = describe(node, dark, language),
        group = old.get(d.key);
      const i = group?.findIndex((el) => this.descriptions.get(el)?.source === d.source) ?? -1;
      if (group && i >= 0) {
        const [previous] = group.splice(i, 1);
        previous.dataset.sourceLine = node.dataset.sourceLine;
        node.replaceWith(previous);
        node = previous;
      } else {
        const hit = this.cached(d);
        if (hit) node.innerHTML = hit;
        this.descriptions.set(node, d);
      }
      blocks.push(node);
    }
    this.root.replaceChildren(fragment);
    for (const block of blocks)
      if (!block.querySelector('svg,.diagram-error')) this.observer.observe(block);
  }
  private cached(d: Diagram) {
    const hit = this.cache.get(d.key);
    if (hit?.source === d.source) {
      this.cache.delete(d.key);
      this.cache.set(d.key, hit);
      return hit.svg;
    }
  }
  private pump() {
    while (this.running < 3 && this.queue.length) {
      this.running++;
      void this.queue.shift()!().finally(() => {
        this.running--;
        this.pump();
      });
    }
  }
  hydrateBlock(block: HTMLElement) {
    this.observer.unobserve(block);
    const pending = this.jobs.get(block);
    if (pending) return pending;
    if (block.querySelector('svg,.diagram-error')) return Promise.resolve();
    const job = new Promise<void>((done) => {
      this.queue.push(async () => {
        try {
          if (!this.root.contains(block)) return;
          const d = this.descriptions.get(block)!;
          let svg = this.cached(d);
          if (!svg) {
            const engine: { render: (source: string, dark: boolean, kind: Kind, language: string) => string | Promise<string> } = await engines[d.type]();
            svg = sanitize(await engine.render(d.source, d.dark, d.type, d.language), true);
            this.cache.set(d.key, { source: d.source, svg });
            if (this.cache.size > 100) this.cache.delete(this.cache.keys().next().value!);
          }
          block.innerHTML = svg;
        } catch (error) {
          const fallback = document.createElement('details'),
            summary = document.createElement('summary'),
            pre = document.createElement('pre');
          fallback.className = 'diagram-error';
          const language = this.descriptions.get(block)?.language;
          const diagnostic = language === 'zh-Hans' ? translated('Unable to render diagram', language) : String(error);
          summary.textContent = `${block.dataset.type} — ${diagnostic} · ${translated('View source', language)}`;
          pre.textContent = this.descriptions.get(block)?.source ?? '';
          fallback.append(summary, pre);
          block.replaceChildren(fallback);
        } finally {
          done();
        }
      });
    });
    this.jobs.set(block, job);
    this.pump();
    void job.finally(() => this.jobs.delete(block));
    return job;
  }
  async hydrateAllForExport() {
    await Promise.all(
      [...this.root.querySelectorAll<HTMLElement>('.diagram-block')].map((el) => this.hydrateBlock(el)),
    );
  }
}
