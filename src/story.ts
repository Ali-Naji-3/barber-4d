export const CHAPTERS = ['street', 'door', 'chair', 'tools', 'cut', 'portrait', 'studio'] as const;
export const CHAPTER_NAMES: Readonly<Record<(typeof CHAPTERS)[number], string>> = {
  street: 'الشارع', door: 'الباب', chair: 'الكرسي', tools: 'العدّة', cut: 'القصّة', portrait: 'الحلاق', studio: 'قصّتك',
};
const span = (x: number, a: number, b: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));
const smooth = (x: number, a: number, b: number): number => { const t = span(x, a, b); return t * t * (3 - 2 * t); };

/** How each effect follows the film position. All of these run backwards as well as forwards. */
export const doorAt = (f: number): number => smooth(f, 1.02, 1.34);
export const chairApartAt = (f: number): number => smooth(f, 2.02, 2.42) * (1 - smooth(f, 2.55, 2.96));
export const clipperApartAt = (f: number): number => smooth(f, 3.36, 3.58) * (1 - smooth(f, 3.74, 3.92));
/** Past 1 the cut is finished and the last pieces are still falling. */
export const cutAt = (f: number): number => (f >= 6 ? 2 : span(f, 4.04, 4.93) * 1.06);
export const portraitAt = (f: number): number => span(f, 5.02, 5.66);

/** Weather time gained while the film moves, and the crawl that is left when it stops. */
export const SECONDS_PER_CHAPTER = 9, CRAWL = 0.012;
export function timeStep(df: number, dt: number): number {
  const moved = df * SECONDS_PER_CHAPTER;
  return Math.abs(moved) > CRAWL * dt ? Math.sign(moved) * Math.min(Math.abs(moved), dt * 2.5) : CRAWL * dt;
}
export type Pace = 'still' | 'forward' | 'back';
export const paceOf = (rate: number): Pace => (Math.abs(rate) < 0.05 ? 'still' : rate > 0 ? 'forward' : 'back');
