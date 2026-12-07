export function textNodes(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement?.closest('button,svg,math,style,.katex-html,.diagram-block,[hidden]')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}
export function unwrap(root: HTMLElement, selector: string) {
  for (const mark of root.querySelectorAll(selector)) {
    const parent = mark.parentNode;
    mark.replaceWith(...mark.childNodes);
    parent?.normalize();
  }
}
export function markRange(
  root: HTMLElement,
  start: number,
  end: number,
  className: string,
  id?: string,
) {
  let offset = 0;
  const marks: HTMLElement[] = [];
  for (const node of textNodes(root)) {
    const next = offset + node.length;
    if (next > start && offset < end && node.length) {
      const range = document.createRange();
      range.setStart(node, Math.max(0, start - offset));
      range.setEnd(node, Math.min(node.length, end - offset));
      const mark = document.createElement('mark');
      mark.className = className;
      if (id) mark.dataset.annotation = id;
      range.surroundContents(mark);
      marks.push(mark);
    }
    offset = next;
    if (offset >= end) break;
  }
  return marks;
}
