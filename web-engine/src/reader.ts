import 'katex/dist/katex.min.css';
import './reader.css';
import {
  defaults,
  installBridge,
  post,
  type RenderDocument,
  type RenderPreferences,
  type ViewMode,
  type Transport,
  type ScrollAnchor,
  type NativeToWebMessage,
} from './core/bridge';
import { translated, localizeControls } from './core/language';
import { parseDocument } from './core/parser';
import { toc, activeHeading } from './core/toc';
import { ReaderSearch } from './core/search';
import { captureAnchor, restoreAnchor, indexBlocks, rebaseAnchor } from './core/scroll-anchor';
import { applyTheme } from './themes';
import { Hydrator } from './renderers/hydrator';
import type { deferHighlighting } from './renderers/code-shiki';
import { rawView } from './features/raw-view';
import { Slides } from './features/slidev';
import { Remark, exportAnnotationsMarkdown } from './features/remark';
import { lightbox } from './features/lightbox';
import { base64 } from './exporter/diagram-rasterizer';

export function attachReader(root: HTMLElement, transport: Transport = post) {
  let doc: RenderDocument = { docId: '', markdown: '', path: '', baseDir: '', annotations: [] },
    prefs: RenderPreferences = defaults,
    mode: ViewMode = 'rendered',
    remarkEnabled = false;
  let tokens: ReturnType<typeof parseDocument>['tokens'] = [],
    lastHeading = '',
    frame = 0;
  const send: Transport = (event) => {
    const envelope = doc.docId ? { ...event, docId: doc.docId } : event;
    transport(envelope);
  };
  let readingAnchor: ScrollAnchor | undefined;
  let deferredCode: ReturnType<typeof deferHighlighting> | undefined;
  let assetRevision = 0;
  const system = matchMedia('(prefers-color-scheme: dark)'),
    diagrams = new Hydrator(root),
    search = new ReaderSearch(root, send),
    remark = new Remark(root, send);
  const slides = new Slides(
    () => {
      void window.__IVIEWER__.dispatch({ type: 'setViewMode', payload: { mode: 'slidev' } });
    },
    () => {
      void window.__IVIEWER__.dispatch({ type: 'setViewMode', payload: { mode: 'rendered' } });
      send({ type: 'viewModeChanged', payload: { mode: 'rendered' } });
    },
  );
  lightbox(root, send, block => diagrams.hydrateBlock(block));
  root.addEventListener('toggle', () => indexBlocks(root), true);
  function report() {
    frame = 0;
    if (mode !== 'rendered') return;
    const slug = activeHeading(root);
    if (slug && slug !== lastHeading) {
      send({ type: 'activeHeadingChanged', payload: { slug } });
      lastHeading = slug;
    }
    send({ type: 'scrollAnchorChanged', payload: captureAnchor(root) });
  }
  window.addEventListener(
    'scroll',
    () => {
      if (!frame) frame = requestAnimationFrame(report);
    },
    { passive: true },
  );
  const parse = (source: string) =>
    parseDocument(source, {
      baseDir: doc.baseDir,
      language: prefs.language,
      showFrontmatter: prefs.showFrontmatter,
      disabled: prefs.disabledDiagrams,
    });
  async function colorCode(host: HTMLElement, dark: boolean, lazy = false) {
    const blocks = host.querySelectorAll<HTMLElement>('.code-block');
    if (blocks.length) {
      const { highlight, deferHighlighting } = await import('./renderers/code-shiki');
      if (lazy) deferredCode = deferHighlighting(blocks, dark, () => search.refresh());
      else await Promise.all([...blocks].map((b) => highlight(b, dark)));
    }
  }
  async function draw() {
    const dark = applyTheme(prefs, system.matches);
    document.documentElement.dataset.printBackground = String(prefs.printBackground);
    document.documentElement.lang = prefs.language ?? 'en';
    remark.set(remarkEnabled && mode === 'rendered');
    if (mode === 'raw') diagrams.replace(rawView(doc.markdown), dark);
    else {
      const parsed = parse(mode === 'slidev' ? slides.pages[slides.index] : doc.markdown);
      tokens = parsed.tokens;
      diagrams.replace(parsed.fragment, dark, prefs.language);
      if (mode === 'rendered')
        send({ type: 'tocUpdated', payload: { items: toc(root), hasSlidev: parsed.hasSlidev } });
    }
    deferredCode?.disconnect();
    deferredCode = undefined;
    const limit = (prefs.largeDocumentKB ?? 512) * 1024;
    const large = doc.markdown.length >= limit / 4 && new Blob([doc.markdown]).size >= limit;
    await colorCode(root, dark, large);
    if (mode === 'rendered') remark.restore();
    localizeControls(root, prefs.language);
    search.refresh();
    indexBlocks(root);
    report();
  }
  root.addEventListener('click', (e) => {
    const target = e.target as Element,
      button = target.closest<HTMLButtonElement>('.copy-code');
    if (button) {
      send({
        type: 'copyText',
        payload: { text: button.closest('.code-block')?.querySelector('code')?.textContent ?? '' },
      });
      button.textContent = translated('Copied', prefs.language);
      setTimeout(() => (button.textContent = translated('Copy', prefs.language)), 1200);
      return;
    }
    const link = target.closest('a');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href');
    if (!href) return;
    if (href.startsWith('#') && (location.protocol !== 'iviewer-app:' || !doc.path)) {
      document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (/^(?:https?:|mailto:)/i.test(href) || !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href))
      send({
        type: 'openLink',
        payload: {
          href,
          isExternal: /^(?:https?:|mailto:)/i.test(href),
          openInNewTab: e.metaKey || e.ctrlKey,
        },
      });
  });
  async function exportFile(msg: Extract<NativeToWebMessage, { type: 'exportRequest' }>) {
    let host = root,
      hydrator = diagrams,
      documentTokens = tokens;
    const { format, options } = msg.payload,
      requestId = msg.requestId;
    try {
      if (mode !== 'rendered') {
        host = document.createElement('main');
        host.style.cssText = 'position:absolute;left:-200vw;top:0;width:820px';
        document.body.append(host);
        const parsed = parse(doc.markdown);
        documentTokens = parsed.tokens;
        hydrator = new Hydrator(host);
        const dark = document.documentElement.style.colorScheme === 'dark';
        hydrator.replace(parsed.fragment, dark, prefs.language);
        await colorCode(host, dark);
      }
      if (host === root) await deferredCode?.hydrateAll();
      let bytes: Uint8Array, mimeType: string;
      if (format === 'docx') {
        const { buildDocx } = await import('./exporter/docx-builder');
        bytes = await buildDocx(host, documentTokens, options, () => hydrator.hydrateAllForExport());
        mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      } else {
        await hydrator.hydrateAllForExport();
        let html: string;
        if (format === 'richText') {
          const { richText } = await import('./exporter/rich-text');
          const payload = await richText(host);
          send({ type: 'copyText', payload });
          html = payload.html;
        } else {
          const { standalone } = await import('./exporter/html-standalone');
          html = await standalone(host);
        }
        mimeType = 'text/html';
        bytes = new TextEncoder().encode(html);
      }
      const chunk = 2 * 1024 * 1024;
      if (bytes.length <= chunk)
        send({
          type: 'exportResponse',
          requestId,
          payload: { ok: true, mimeType, base64: base64(bytes) },
        });
      else {
        let index = 0;
        for (let i = 0; i < bytes.length; i += chunk)
          send({
            type: 'exportChunk',
            requestId,
            payload: { index: index++, base64: base64(bytes.subarray(i, i + chunk)) },
          });
        send({ type: 'exportComplete', requestId, payload: { chunkCount: index, mimeType } });
      }
    } catch (error) {
      send({ type: 'exportResponse', requestId, payload: { ok: false, error: String(error) } });
    } finally {
      if (host !== root) host.remove();
    }
  }
  installBridge(
    async (msg) => {
      switch (msg.type) {
        case 'renderDocument':
          search.clear();
          doc = msg.payload;
          readingAnchor = undefined;
          mode = 'rendered';
          slides.hide();
          lastHeading = '';
          remark.items = structuredClone(doc.annotations);
          await draw();
          if (doc.scrollState) restoreAnchor(root, doc.scrollState);
          else window.scrollTo(0, 0);
          break;
        case 'updateDocument': {
          if (msg.payload.docId !== doc.docId) break;
          const anchor = rebaseAnchor(captureAnchor(root), doc.markdown, msg.payload.markdown);
          if (readingAnchor)
            readingAnchor = rebaseAnchor(readingAnchor, doc.markdown, msg.payload.markdown);
          doc.markdown = msg.payload.markdown;
          if (mode === 'slidev') slides.refresh(doc.markdown);
          await draw();
          restoreAnchor(root, anchor);
          break;
        }
        case 'setPreferences': {
          const anchor = captureAnchor(root);
          prefs = msg.payload;
          await draw();
          restoreAnchor(root, anchor);
          break;
        }
        case 'setViewMode':
          if (mode === 'rendered' && msg.payload.mode !== 'rendered')
            readingAnchor = captureAnchor(root);
          if (msg.payload.mode === 'slidev' && mode !== 'slidev') slides.show(doc.markdown);
          else if (msg.payload.mode !== 'slidev') slides.hide();
          mode = msg.payload.mode;
          await draw();
          if (mode === 'rendered' && readingAnchor) restoreAnchor(root, readingAnchor);
          else window.scrollTo(0, 0);
          break;
        case 'setRemarkMode':
          remarkEnabled = msg.payload.enabled;
          remark.set(remarkEnabled && mode === 'rendered');
          break;
        case 'annotationsDidChange':
          if (msg.payload.docId === doc.docId) {
            remark.items = msg.payload.annotations;
            if (mode === 'rendered') remark.restore(false);
          }
          break;
        case 'annotationAction': {
          const { id, remove, comment } = msg.payload;
          if (remove) {
            remark.items = remark.items.filter((item) => item.id !== id);
            remark.restore();
            send({ type: 'annotationMutated', payload: { deleted: [id] } });
          } else if (comment?.trim()) {
            const note = remark.items.find(item => item.id === id);
            if (note) {
              note.comment = comment.trim();
              remark.restore();
              send({ type: 'annotationMutated', payload: { comments: { [id]: note.comment } } });
            }
          } else root.querySelector(`[data-annotation="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          break;
        }
        case 'scrollToHeading':
          if (msg.payload.slug) document.getElementById(msg.payload.slug)?.scrollIntoView({ behavior: 'smooth' });
          else window.scrollTo(0, 0);
          break;
        case 'search': {
          search.run(msg.payload);
          const block = search.activeMark?.closest<HTMLElement>('.code-block');
          if (block) await deferredCode?.hydrate(block);
          search.activeMark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          break;
        }
        case 'reloadLocalAssets':
          assetRevision++;
          root.querySelectorAll('.diagram-notice:not(.diagram-block .diagram-notice)').forEach(notice => notice.remove());
          for (const img of root.querySelectorAll<HTMLImageElement>('img[data-original-src]')) {
            const url = new URL(img.src);
            url.searchParams.set('revision', String(assetRevision));
            img.src = url.href;
          }
          break;
        case 'prepareToPrint':
          await deferredCode?.hydrateAll();
          await diagrams.hydrateAllForExport();
          await document.fonts.ready;
          break;
        case 'exportRequest':
          await exportFile(msg);
          break;
      }
    },
    send,
    () => exportAnnotationsMarkdown(remark.items, prefs.language),
  );
  system.addEventListener('change', () => {
    if (prefs.theme === 'system')
      void window.__IVIEWER__.dispatch({ type: 'setPreferences', payload: prefs });
  });
}
