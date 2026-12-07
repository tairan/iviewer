export type ViewMode = 'rendered' | 'raw' | 'slidev';
export interface ScrollAnchor {
  sourceLine: number;
  offsetRatio: number;
}
export interface TocItem {
  slug: string;
  title: string;
  level: number;
  children: TocItem[];
}
export interface TextQuoteSelector {
  exact: string;
  prefix: string;
  suffix: string;
}
export interface TextPositionSelector {
  start: number;
  end: number;
}
export interface Annotation {
  id: string;
  quote: TextQuoteSelector;
  position: TextPositionSelector;
  comment: string;
  createdAt: string;
}
export interface RenderDocument {
  docId: string;
  path: string;
  baseDir: string;
  markdown: string;
  scrollState?: ScrollAnchor;
  annotations: Annotation[];
}
export interface RenderPreferences {
  theme: string;
  zoom: number;
  contentWidth?: number;
  bodyFont: string;
  chineseFont: string;
  codeFont: string;
  lineNumbers: boolean;
  wrapCode: boolean;
  showFrontmatter: boolean;
  disabledDiagrams: string[];
  largeDocumentKB?: number;
  language?: string;
  printBackground: boolean;
}
export const defaults: RenderPreferences = {
  theme: 'system',
  zoom: 1,
  contentWidth: 820,
  bodyFont: 'system-ui',
  chineseFont: 'PingFang SC',
  codeFont: 'monospace',
  lineNumbers: false,
  wrapCode: false,
  showFrontmatter: true,
  disabledDiagrams: [],
  printBackground: true,
};
export interface Search {
  query: string;
  caseSensitive: boolean;
  action: 'find' | 'next' | 'prev' | 'clear';
}
export interface ExportOptions {
  imageScale: number;
  paperSize: string;
  printBackground: boolean;
}
export type ImageMimeType = 'image/png' | 'image/svg+xml';
type Message<T extends string, P> = { type: T; payload: P };
type Request<T extends string, P> = Message<T, P> & { requestId: string };
export type NativeToWebMessage =
  | Message<'renderDocument', RenderDocument>
  | Message<'updateDocument', Pick<RenderDocument, 'docId' | 'markdown'>>
  | Message<'setPreferences', RenderPreferences>
  | Message<'setViewMode', { mode: ViewMode }>
  | Message<'setRemarkMode', { enabled: boolean }>
  | Message<'search', Search>
  | Message<'scrollToHeading', { slug: string }>
  | Message<'annotationsDidChange', { docId: string; annotations: Annotation[] }>
  | Message<'annotationAction', { id: string; remove: boolean; comment?: string }>
  | { type: 'reloadLocalAssets' }
  | { type: 'prepareToPrint' }
  | Request<'exportRequest', { format: 'docx' | 'html' | 'richText'; options: ExportOptions }>;
export type WebToNativeMessage =
  | { type: 'ready' }
  | Message<'tocUpdated', { items: TocItem[]; hasSlidev: boolean }>
  | Message<'activeHeadingChanged', { slug: string }>
  | Message<'viewModeChanged', { mode: ViewMode }>
  | Message<'scrollAnchorChanged', ScrollAnchor>
  | Message<'searchResult', { current: number; total: number }>
  | Message<'openLink', { href: string; isExternal: boolean; openInNewTab: boolean }>
  | Message<'annotationMutated', { upserts?: Annotation[]; deleted?: string[]; positions?: Record<string, TextPositionSelector>; comments?: Record<string, string> }>
  | Message<'copyText', { text: string; html?: string; pngBase64?: string }>
  | Message<'saveImage', { filename: string; mimeType: ImageMimeType; base64: string }>
  | Request<'exportResponse', { ok: boolean; mimeType?: string; base64?: string; error?: string }>
  | Request<'exportChunk', { index: number; base64: string }>
  | Request<'exportComplete', { chunkCount: number; mimeType: string }>;
export type Transport = (message: WebToNativeMessage) => void;
export const post: Transport = (message) =>
  window.webkit?.messageHandlers.iviewerBridge.postMessage(message);
interface ReaderBridge {
  dispatch(message: NativeToWebMessage): Promise<void>;
  exportAnnotationsMarkdown?(): string;
  renderDrawioImage?(xml: string, assetURL: string): Promise<string>;
}
declare global {
  interface Window {
    __IVIEWER__: ReaderBridge;
    webkit?: { messageHandlers: { iviewerBridge: { postMessage: Transport } } };
  }
}
export function installBridge(
  dispatch: (message: NativeToWebMessage) => void | Promise<void>,
  send: Transport,
  exportAnnotationsMarkdown?: () => string,
) {
  let pending = Promise.resolve();
  window.__IVIEWER__ = {
    dispatch(message) {
      const next = pending.then(() => dispatch(message));
      pending = next.catch(() => {});
      return next;
    },
    exportAnnotationsMarkdown,
  };
  send({ type: 'ready' });
}
