import { frontmatter } from '../core/markdown';
export function splitSlides(source: string) {
  const lines = frontmatter(source.replace(/\r\n?/g, '\n')).body.split('\n'),
    slides: string[] = [];
  let current: string[] = [],
    fence = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && !fence) fence = marker;
    else if (fence && line.trim().startsWith(fence) && /^(`+|~+)$/.test(line.trim())) fence = '';
    if (!fence && /^---\s*$/.test(line)) {
      slides.push(current.join('\n'));
      current = [];
      if (/^[\w-]+:\s/.test(lines[i + 1] ?? '')) {
        const end = lines.findIndex((s, j) => j > i && /^---\s*$/.test(s));
        if (end > i) i = end;
      }
    } else current.push(line);
  }
  slides.push(current.join('\n'));
  return slides;
}
export class Slides {
  pages: string[] = [];
  index = 0;
  private nav = document.createElement('nav');
  private count = document.createElement('output');
  constructor(
    private change: () => void,
    private exit: () => void,
  ) {
    this.nav.className = 'slide-controls';
    this.nav.hidden = true;
    for (const [label, run] of [
      ['Previous', () => this.move(-1)],
      ['Next', () => this.move(1)],
      ['Exit', exit],
    ] as const) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = run;
      this.nav.append(b);
    }
    this.nav.prepend(this.count);
    document.body.append(this.nav);
    window.addEventListener('keydown', (e) => {
      if (this.nav.hidden) return;
      if (e.key === 'Escape') exit();
      else if (['ArrowRight', ' ', 'ArrowLeft'].includes(e.key)) {
        e.preventDefault();
        this.move(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && !this.nav.hidden) exit();
    });
  }
  private move(delta: number) {
    this.index = Math.min(this.pages.length - 1, Math.max(0, this.index + delta));
    this.update();
    this.change();
  }
  update() {
    this.count.textContent = `${this.index + 1} / ${this.pages.length}`;
  }
  refresh(source: string) {
    this.pages = splitSlides(source);
    this.index = Math.min(this.index, this.pages.length - 1);
    this.update();
  }
  show(source: string) {
    this.index = 0;
    this.refresh(source);
    this.nav.hidden = false;
    document.body.classList.add('presenting');
    if (location.protocol !== 'iviewer-app:') void document.documentElement.requestFullscreen?.().catch(() => {});
  }
  hide() {
    this.nav.hidden = true;
    document.body.classList.remove('presenting');
    if (document.fullscreenElement) void document.exitFullscreen();
  }
}
