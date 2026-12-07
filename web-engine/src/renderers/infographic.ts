import { Infographic, parseSyntax } from '@antv/infographic';
export async function render(source: string, dark: boolean) {
  const { options, errors } = parseSyntax(source);
  if (errors.length) throw Error(errors.map((e) => e.message).join('\n'));
  const container = document.createElement('div');
  const chart = new Infographic({
    container,
    template: options.template,
    data: options.data,
    width: 800,
    theme: dark ? 'dark' : 'light',
    editable: false,
  });
  try {
    chart.render();
    // The renderer finishes layout and reveals the SVG in its MutationObserver.
    await Promise.resolve();
    const svg = container.querySelector('svg');
    if (!svg) throw Error('Infographic could not render this template');
    for (const box of svg.querySelectorAll('foreignObject')) {
      const span = box.querySelector('span');
      if (!span) continue;
      const text = document.createElementNS(svg.namespaceURI, 'text');
      const x = Number(box.getAttribute('x')),
        y = Number(box.getAttribute('y')),
        w = Number(box.getAttribute('width'));
      const center = span.style.justifyContent === 'center';
      text.setAttribute('x', String(x + (center ? w / 2 : 0)));
      text.setAttribute('y', String(y + (parseFloat(span.style.fontSize) || 14)));
      text.setAttribute('text-anchor', center ? 'middle' : 'start');
      text.setAttribute('fill', span.style.color || (dark ? '#eee' : '#222'));
      text.setAttribute('font-size', span.style.fontSize || '14');
      text.setAttribute('font-weight', span.style.fontWeight || 'normal');
      text.textContent = span.textContent;
      box.replaceWith(text);
    }
    return svg.outerHTML;
  } finally {
    chart.destroy();
  }
}
