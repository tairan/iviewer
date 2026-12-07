import { translated } from '../core/language';
import type { Annotation, Transport, TextPositionSelector } from '../core/bridge';
import { textNodes, markRange, unwrap } from '../core/text';

export function locate(text: string, { quote, position }: Annotation) {
  if (!quote.exact) return;
  let best = -1,
    score = -Infinity;
  for (let i = text.indexOf(quote.exact); i >= 0; i = text.indexOf(quote.exact, i + 1)) {
    const end = i + quote.exact.length;
    let context = 0;
    for (let j = 1; j <= quote.prefix.length && text[i - j] === quote.prefix.at(-j); j++) context++;
    for (let j = 0; j < quote.suffix.length && text[end + j] === quote.suffix[j]; j++) context++;
    const rank = context + 1 / (1 + Math.abs(i - position.start));
    if (rank > score) {
      best = i;
      score = rank;
    }
  }
  if (best >= 0) return { start: best, end: best + quote.exact.length };
}
export function exportAnnotationsMarkdown(items: Annotation[], language?: string) {
  return [
    '# ' + translated('Review comments', language),
    ...items
      .slice()
      .sort((a, b) => a.position.start - b.position.start)
      .map(
        (a) =>
          `${a.quote.exact
            .split('\n')
            .map((l) => '> ' + l)
            .join('\n')}\n\n${a.comment}`,
      ),
  ].join('\n\n');
}
export class Remark {
  items: Annotation[] = [];
  private enabled = false;
  private form = document.createElement('form');
  private input = document.createElement('textarea');
  private drawer = document.createElement('details');
  private list = document.createElement('ol');
  private summary = document.createElement('summary');
  private draft?: Omit<Annotation, 'id' | 'comment' | 'createdAt'>;
  constructor(
    private root: HTMLElement,
    private send: Transport,
  ) {
    this.drawer.className = 'annotation-drawer';
    this.drawer.hidden = true;
    this.drawer.append(this.summary, this.list);
    document.body.append(this.drawer);
    this.form.className = 'comment-popover';
    this.form.hidden = true;
    this.input.placeholder = 'Comment';
    this.input.ariaLabel = 'Comment';
    this.input.required = true;
    const save = document.createElement('button');
    save.textContent = 'Add Comment';
    this.form.append(this.input, save);
    document.body.append(this.form);
    root.addEventListener('mouseup', () => this.select());
    root.addEventListener('keyup', () => this.select());
    this.form.onsubmit = (e) => {
      e.preventDefault();
      if (!this.draft || !this.input.value.trim()) return;
      const note = {
        ...this.draft,
        id: crypto.randomUUID?.() ?? `remark-${Date.now()}-${Math.random()}`,
        createdAt: new Date().toISOString(),
        comment: this.input.value.trim(),
      };
      this.items.push(note);
      this.form.hidden = true;
      window.getSelection()?.removeAllRanges();
      this.restore();
      this.send({ type: 'annotationMutated', payload: { upserts: [note] } });
    };
  }
  set(enabled: boolean) {
    this.enabled = enabled;
    this.form.hidden = true;
    this.drawer.hidden = !enabled || location.protocol === 'iviewer-app:';
    if (enabled) this.refreshList();
  }
  private refreshList() {
    this.summary.textContent = `${translated('Comments', document.documentElement.lang)} (${this.items.length})`;
    this.list.replaceChildren();
    for (const a of this.items.slice().sort((a, b) => a.position.start - b.position.start)) {
      const li = document.createElement('li'),
        jump = document.createElement('button'),
        comment = document.createElement('textarea'),
        remove = document.createElement('button');
      jump.textContent = a.quote.exact;
      jump.onclick = () =>
        this.root
          .querySelector(`[data-annotation="${CSS.escape(a.id)}"]`)
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      comment.value = a.comment;
      comment.ariaLabel = translated('Edit comment', document.documentElement.lang);
      comment.onchange = () => {
        a.comment = comment.value;
        this.restore();
        this.send({ type: 'annotationMutated', payload: { comments: { [a.id]: a.comment } } });
      };
      remove.textContent = translated('Delete', document.documentElement.lang);
      remove.onclick = () => {
        this.items = this.items.filter((item) => item.id !== a.id);
        this.restore();
        this.send({ type: 'annotationMutated', payload: { deleted: [a.id] } });
      };
      li.append(jump, comment, remove);
      this.list.append(li);
    }
  }
  private select() {
    const sel = window.getSelection();
    if (!this.enabled || !sel?.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (!this.root.contains(range.commonAncestorContainer)) return;
    const nodes = textNodes(this.root),
      text = nodes.map((n) => n.data).join('');
    let offset = 0,
      start = -1,
      end = -1;
    for (const node of nodes) {
      if (range.intersectsNode(node)) {
        if (start < 0) start = offset + (node === range.startContainer ? range.startOffset : 0);
        end = offset + (node === range.endContainer ? range.endOffset : node.length);
      }
      offset += node.length;
    }
    if (start < 0 || end <= start) return;
    this.draft = {
      position: { start, end },
      quote: {
        exact: text.slice(start, end),
        prefix: text.slice(Math.max(0, start - 32), start),
        suffix: text.slice(end, end + 32),
      },
    };
    const rect = range.getBoundingClientRect();
    this.form.style.left = `${Math.max(8, Math.min(innerWidth - 255, rect.left))}px`;
    this.form.style.top = `${Math.max(8, Math.min(innerHeight - 106, rect.bottom + 6))}px`;
    this.input.value = '';
    this.form.hidden = false;
  }
  restore(reportPositions = true) {
    unwrap(this.root, '.iv-annotation');
    if (!this.items.length) {
      this.refreshList();
      return;
    }
    const text = textNodes(this.root)
      .map((n) => n.data)
      .join('');
    const positions: Record<string, TextPositionSelector> = {};
    for (const a of this.items) {
      const pos = locate(text, a);
      if (!pos) continue;
      if (pos.start !== a.position.start || pos.end !== a.position.end) positions[a.id] = pos;
      a.position = pos;
      for (const mark of markRange(this.root, pos.start, pos.end, 'iv-annotation', a.id))
        mark.title = a.comment;
    }
    this.refreshList();
    if (reportPositions && Object.keys(positions).length) this.send({ type: 'annotationMutated', payload: { positions } });
  }
}
