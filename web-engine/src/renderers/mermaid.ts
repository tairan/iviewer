import mermaid from 'mermaid';
let sequence = 0;
let pending = Promise.resolve();
export function render(source: string, dark: boolean) {
  // Mermaid's configuration is global, including while its async layout runs.
  const job = pending.then(async () => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: dark ? 'dark' : 'default',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      secure: [
        'securityLevel',
        'startOnLoad',
        'themeCSS',
        'htmlLabels',
        'flowchart',
        'secure',
        'dompurifyConfig',
      ],
    });
    const { svg } = await mermaid.render(`iv-mermaid-${++sequence}`, source);
    return svg;
  });
  pending = job.then(
    () => {},
    () => {},
  );
  return job;
}
