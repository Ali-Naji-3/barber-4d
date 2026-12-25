import { CHAPTERS } from '../story';

/** Seconds each chapter lasts when the film plays on its own. */
const SECONDS = [6, 7, 10, 13, 17, 13] as const;
const END = 6.02;
const clamp = (x: number): number => Math.min(1, Math.max(0, x));

/** Turns page scroll into film position and back, and plays the film by scrolling the page. */
export class Scroll {
  playing = false;
  private marks: number[] = [];
  private f = 0;

  constructor(private readonly sections: readonly HTMLElement[], private readonly onChange: (playing: boolean) => void) {
    if (sections.length !== CHAPTERS.length) throw new Error('Every chapter needs one section');
    this.measure();
    for (const type of ['wheel', 'touchstart', 'pointerdown'] as const) {
      addEventListener(type, (e) => { if (type === 'wheel' || !(e.target instanceof Element && e.target.closest('#toggle, #play, #sound'))) this.stop(); }, { passive: true });
    }
    addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Escape', 'Tab'].includes(e.key)) this.stop(); });
  }

  measure(): void {
    this.marks = this.sections.map((s, i) => (i === 0 ? 0 : s.offsetTop - innerHeight * 0.55));
    const last = this.sections.at(-1);
    this.marks.push(last ? last.offsetTop + last.offsetHeight : 0);
  }

  get position(): number {
    const y = scrollY, i = Math.max(0, this.marks.findLastIndex((m) => m <= y));
    const a = this.marks[i] ?? 0, b = this.marks[i + 1];
    return b === undefined ? CHAPTERS.length : i + clamp((y - a) / (b - a));
  }

  /** The page offset at which the film reaches position f. */
  offsetOf(f: number): number {
    const i = Math.min(CHAPTERS.length - 1, Math.floor(f)), a = this.marks[i] ?? 0, b = this.marks[i + 1] ?? a;
    return a + (b - a) * (f - i);
  }

  play(): void {
    this.f = this.position >= CHAPTERS.length - 1 ? 0 : this.position;
    this.playing = true;
    this.onChange(true);
  }
  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.onChange(false);
  }

  tick(dt: number): void {
    if (!this.playing) return;
    this.f += dt / (SECONDS[Math.floor(this.f)] ?? 8);
    if (this.f >= END) { this.stop(); document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' }); return; }
    scrollTo({ top: this.offsetOf(this.f), behavior: 'instant' });
  }
}
