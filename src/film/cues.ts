import { PHASE, stroke } from '../hair/model';
import { chairApartAt, clipperApartAt, cutAt, portraitAt } from '../story';

/** What is heard in front of the music at film position f. Pure, so the sounds run backwards with the picture. */
export type Loop = 'neon' | 'clipper' | 'trimmer' | 'crackle' | 'shimmer';
export type Cue = 'bell' | 'hiss' | 'part' | 'lock' | 'click' | 'snip' | 'drawn';

const SNIPS = 8, PARTS = 6;
const between = (x: number, a: number, b: number): boolean => x >= a && x < b;
const span = (x: number, a: number, b: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** Which snip of the scissors t falls in, or 0 while they are away. */
export const snipAt = (t: number): number => { const [from, to] = PHASE.top; return between(t, from, to) ? 1 + Math.floor(((t - from) / (to - from)) * SNIPS) : 0; };

export function loopsAt(f: number): Record<Loop, number> {
  const t = cutAt(f), seated = between(f, 4, 5), touching = seated && stroke(t)?.touching === true, trimming = seated && between(t, ...PHASE.beard);
  const apart = clipperApartAt(f), sides = seated && t < PHASE.sides[1];
  return {
    neon: 0.10 * (1 - span(f, 0.6, 1.2)),
    // Louder with its case open, and between strokes it runs free, away from the skin.
    clipper: between(f, 3, 4) ? 0.34 * span(f, 3.03, 3.2) * (1 - span(f, 3.93, 4)) * (1 + 0.5 * apart) : touching ? 0.5 : sides ? 0.24 : 0,
    trimmer: trimming ? 0.36 : 0,
    crackle: touching ? 0.5 : trimming ? 0.22 : 0,
    shimmer: between(f, 5, 6) ? 0.5 * Math.sin(Math.PI * portraitAt(f)) : 0,
  };
}

/** A count for every cue. The cue is played whenever its count changes, in either direction of time. */
export function stepsAt(f: number): Record<Cue, number> {
  const chair = chairApartAt(f), t = cutAt(f);
  return {
    bell: f >= 1.08 ? 1 : 0,
    hiss: between(f, 2.03, 2.96) ? 1 : 0,
    part: Math.round(chair * PARTS),
    lock: f >= 2.95 ? 1 : 0,
    click: Math.round(clipperApartAt(f) * PARTS) + (f >= 4 ? 1 : 0),
    // On the tools' table the scissors close every time sin(38 t) passes zero.
    snip: between(f, 3.02, 3.34) ? 100 + Math.floor(((f - 3) * 38) / Math.PI) : between(f, 4, 5) ? snipAt(t) : 0,
    drawn: f >= 5.64 ? 1 : 0,
  };
}
