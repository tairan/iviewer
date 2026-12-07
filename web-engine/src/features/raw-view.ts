export function rawView(source: string) {
  const fragment = document.createDocumentFragment(),
    block = document.createElement('section'),
    pre = document.createElement('pre'),
    code = document.createElement('code');
  block.className = 'code-block raw-view';
  block.dataset.language = 'markdown';
  code.textContent = source;
  pre.append(code);
  block.append(pre);
  fragment.append(block);
  return fragment;
}
