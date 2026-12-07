declare module 'markdown-it-emoji/lib/data/full.mjs' {
  const emoji: Record<string, string>;
  export default emoji;
}
declare module 'markdown-it-emoji' {
  export const full: import('markdown-it').PluginSimple;
}
declare module 'markdown-it-footnote' {
  const plugin: import('markdown-it').PluginSimple;
  export default plugin;
}
declare module 'markdown-it-task-lists' {
  const plugin: import('markdown-it').PluginSimple;
  export default plugin;
}
declare module '@dagrejs/graphlib-dot' {
  export function read(source: string): import('@dagrejs/dagre').graphlib.Graph;
}
declare module 'temml' {
  export function renderToString(
    source: string,
    options: { xml: boolean; displayMode: boolean; throwOnError: boolean },
  ): string;
}
