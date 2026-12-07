import type { Search, Transport } from './bridge';
import { textNodes, unwrap } from './text';
export class ReaderSearch {
  private hits: HTMLElement[][] = [];
  private current = -1;
  private query = '';
  private sensitive = false;
  constructor(
    private root: HTMLElement,
    private send: Transport,
  ) {}
  get activeMark(): HTMLElement | undefined {
    return this.hits[this.current]?.[0];
  }
  clear() {
    unwrap(this.root, '.iv-search-hit');
    this.hits = [];
    this.current = -1;
    this.query = '';
  }
  refresh() {
    if (this.query) this.run({ query: this.query, caseSensitive: this.sensitive, action: 'find' }, this.current);
  }
  run({ query, action, caseSensitive }: Search, restoreIndex?: number) {
    if (action === 'clear' || !query) this.clear();
    else if (action === 'find' || query !== this.query || caseSensitive !== this.sensitive) {
      this.clear();
      this.query = query;
      this.sensitive = caseSensitive;
      const nodes = textNodes(this.root),
        content = nodes.map((n) => n.data).join('');
      const pattern = new RegExp(
        query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        caseSensitive ? 'gu' : 'giu',
      );
      const matches = [...content.matchAll(pattern)];
      this.hits = matches.map(() => []);
      let offset = 0,
        index = 0;
      for (const node of nodes) {
        const end = offset + node.length,
          fragment = document.createDocumentFragment();
        let cursor = 0;
        while (index < matches.length && matches[index].index! < end) {
          const match = matches[index],
            start = Math.max(0, match.index! - offset),
            stop = Math.min(node.length, match.index! + match[0].length - offset);
          fragment.append(node.data.slice(cursor, start));
          const mark = document.createElement('mark');
          mark.className = 'iv-search-hit';
          mark.textContent = node.data.slice(start, stop);
          fragment.append(mark);
          this.hits[index].push(mark);
          cursor = stop;
          if (match.index! + match[0].length > end) break;
          index++;
        }
        if (cursor) {
          fragment.append(node.data.slice(cursor));
          node.replaceWith(fragment);
        }
        offset = end;
      }
      this.current = Math.min(this.hits.length - 1, Math.max(0, restoreIndex ?? 0));
    } else if (this.hits.length) {
      for (const hit of this.hits[this.current]) hit.classList.remove('iv-search-active');
      this.current = (this.current + (action === 'prev' ? -1 : 1) + this.hits.length) % this.hits.length;
    }
    const group = this.hits[this.current] ?? [];
    for (const mark of group) {
      mark.classList.add('iv-search-active');
      for (let p = mark.parentElement; p; p = p.parentElement)
        if (p instanceof HTMLDetailsElement) p.open = true;
    }
    this.send({ type: 'searchResult', payload: { current: this.current + 1, total: this.hits.length } });
  }
}
