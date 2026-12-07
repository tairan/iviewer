import { sanitize } from '../core/sanitizer';
import type { Transport } from '../core/bridge';
import { base64, rasterize, styledSVG, type Visual } from '../exporter/diagram-rasterizer';
export function lightbox(root: HTMLElement, send: Transport, hydrateBlock: (block: HTMLElement) => Promise<void>) {
  const dialog = document.createElement('dialog'),
    stage = document.createElement('div'),
    bar = document.createElement('nav'),
    status = document.createElement('output');
  dialog.className = 'lightbox';
  stage.className = 'lightbox-stage';
  dialog.ariaLabel = 'Image viewer';
  dialog.append(stage, bar, status);
  document.body.append(dialog);
  let images: HTMLElement[] = [],
    displayed: Visual | undefined,
    index = 0,
    scale = 1,
    x = 0,
    y = 0,
    drag: { x: number; y: number; left: number; top: number } | undefined,
    pinch = 1;
  function transform() {
    const image = stage.firstElementChild as HTMLElement | SVGElement | null;
    if (image) image.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }
  function reset(fit: boolean) {
    const image = stage.firstElementChild as HTMLElement;
    if (!image) return;
    scale = 1;
    x = y = 0;
    transform();
    const bounds = image.getBoundingClientRect();
    if (fit)
      scale = Math.min(
        1,
        (stage.clientWidth - 32) / bounds.width,
        (stage.clientHeight - 32) / bounds.height,
      );
    transform();
  }
  async function display() {
    status.textContent = '';
    stage.replaceChildren();
    displayed = undefined;
    const item = images[index];
    if (!(item instanceof HTMLImageElement)) await hydrateBlock(item);
    if (!dialog.open || images[index] !== item) return;
    const src = item instanceof HTMLImageElement ? item : item.querySelector('svg');
    if (!src) {
      stage.append(item.cloneNode(true));
      return;
    }
    displayed = src;
    const copy = src.cloneNode(true) as Visual;
    stage.replaceChildren(copy);
    if (src instanceof SVGSVGElement) {
      const { width, height } = styledSVG(src);
      copy.style.width = width + 'px';
      copy.style.height = height + 'px';
    }
    reset(true);
  }
  async function save(format: 'png' | 'svg' | 'copy') {
    const image = displayed;
    if (!image) return;
    let data: string;
    if (format === 'svg' && image instanceof SVGSVGElement)
      data = base64(new TextEncoder().encode(styledSVG(image).svg));
    else {
      const png = await rasterize(image);
      data = base64(png.pngBytes);
      if (format === 'copy') {
        send({
          type: 'copyText',
          payload: {
            text: 'Image',
            pngBase64: data,
            html: sanitize(`<img alt="Image" src="data:image/png;base64,${data}">`),
          },
        });
        return;
      }
      if (format === 'svg')
        data = base64(
          new TextEncoder().encode(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${png.width}" height="${png.height}"><image href="data:image/png;base64,${data}" width="100%" height="100%"/></svg>`,
          ),
        );
    }
    send({
      type: 'saveImage',
      payload: {
        filename: `image-${index + 1}.${format}`,
        mimeType: format === 'svg' ? 'image/svg+xml' : 'image/png',
        base64: data,
      },
    });
  }
  function move(n: number) {
    index = (index + n + images.length) % images.length;
    return display();
  }
  const actions: [string, () => void | Promise<void>][] = [
    ['Previous', () => move(-1)],
    ['Next', () => move(1)],
    ['1:1', () => reset(false)],
    ['Fit', () => reset(true)],
    ['Save PNG', () => save('png')],
    ['Save SVG', () => save('svg')],
    ['Copy Image', () => save('copy')],
    ['Close', () => dialog.close()],
  ];
  for (const [label, run] of actions) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () =>
      Promise.resolve(run()).catch((e) => {
        status.textContent = String(e);
      });
    bar.append(b);
  }
  root.addEventListener('click', (e) => {
    const clicked = e.target as Element;
    if (clicked.closest('.diagram-block details')) return;
    const target = clicked.closest<HTMLElement>('.diagram-block,img');
    if (!target) return;
    images = [...root.querySelectorAll<HTMLElement>('.diagram-block,img:not(.diagram-block img)')];
    index = images.indexOf(target);
    dialog.showModal();
    display();
  });
  dialog.onclick = (e) => {
    if (e.target === stage || e.target === dialog) dialog.close();
  };
  dialog.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  };
  stage.onwheel = (e) => {
    e.preventDefault();
    scale = Math.max(0.05, Math.min(16, scale * Math.exp(-e.deltaY * 0.004)));
    transform();
  };
  stage.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    pinch = scale;
  });
  stage.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    scale = Math.max(0.05, Math.min(16, pinch * (e as Event & { scale: number }).scale));
    transform();
  });
  stage.onpointerdown = (e) => {
    if (e.target === stage) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, left: x, top: y };
  };
  stage.onpointermove = (e) => {
    if (drag) {
      x = drag.left + e.clientX - drag.x;
      y = drag.top + e.clientY - drag.y;
      transform();
    }
  };
  stage.onpointerup = stage.onpointercancel = () => {
    drag = undefined;
  };
}
