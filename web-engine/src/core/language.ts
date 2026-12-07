const chinese: Record<string, string> = {
  Document: '文档', 'Document metadata': '文档元数据', 'This document is empty.': '此文档为空。',
  Copy: '复制', Copied: '已复制', 'Image viewer': '图片查看器', Previous: '上一个', Next: '下一个',
  Fit: '适合窗口', 'Save PNG': '存储 PNG', 'Save SVG': '存储 SVG', 'Copy Image': '复制图片', Close: '关闭',
  'Unable to render diagram': '无法渲染图表',
  'View source':  '查看源码', 'Unsupported shape(s) simplified — View source': '部分自定义图形已简化显示 — 查看源码',
  'Review comments': '审阅批注', Comments: '批注', 'Edit comment': '编辑批注', Delete: '删除',
  'Open in iViewer for the diagram': '在 iViewer 中打开以查看图表',
  'Document truncated for Quick Look — press Return or open in iViewer for full view & diagrams.': '快速查看已截断文档。请按回车键或在 iViewer 中打开以查看全文和图表。',
  Exit: '退出演示', Comment: '批注意见', 'Add Comment': '添加批注',
};
export function translated(key: string, language?: string) {
  return language?.startsWith('zh') ? chinese[key] ?? key : key;
}
export function localizeControls(root: HTMLElement, language = 'en') {
  document.documentElement.lang = language;
  root.ariaLabel = translated('Document', language);
  const dialog = document.querySelector<HTMLDialogElement>('.lightbox');
  if (dialog) dialog.ariaLabel = translated('Image viewer', language);
  const field = document.querySelector<HTMLTextAreaElement>('.comment-popover textarea');
  if (field) field.ariaLabel = field.placeholder = translated('Comment', language);
  for (const el of document.querySelectorAll<HTMLElement>('.slide-controls button,.lightbox button,.comment-popover button,main .copy-code,main .empty')) {
    const key = el.dataset.uiLabel ?? el.textContent ?? '';
    el.dataset.uiLabel = key;
    el.textContent = translated(key, language);
  }
}
