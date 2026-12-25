import { describe, expect, it } from 'vitest';
import { FRESH, PHASE, STROKES, dayFadeIsGone, sideLength, stroke } from '../src/hair/model';
import { CUTS, SHOTS, shoot } from '../src/film/shots';
import { CRAWL, CHAPTERS, chairApartAt, clipperApartAt, cutAt, doorAt, paceOf, portraitAt, timeStep } from '../src/story';
import { loopsAt, snipAt, stepsAt } from '../src/film/cues';
import { PRESETS, fadeWord, orderText, weekWord } from '../src/ui/order';
import where from '../src/ui/sounds.json';
import { Vector3 } from 'three';

describe('time', () => {
  it('follows the scroll both ways and only crawls when it stops', () => {
    expect(timeStep(0.01, 0.1)).toBeGreaterThan(0);
    expect(timeStep(-0.01, 0.1)).toBeCloseTo(-timeStep(0.01, 0.1));
    expect(timeStep(0, 0.1)).toBeCloseTo(CRAWL * 0.1);
  });
  it('never jumps more than a limit in one frame', () => { expect(Math.abs(timeStep(-3, 0.1))).toBeCloseTo(0.25); });
  it('names the pace', () => { expect([paceOf(0), paceOf(0.4), paceOf(-0.4)]).toEqual(['still', 'forward', 'back']); });
});

describe('film', () => {
  it('starts and ends each effect inside its own chapter', () => {
    for (const [effect, chapter] of [[chairApartAt, 2], [clipperApartAt, 3]] as const) {
      expect(effect(chapter)).toBe(0); expect(effect(chapter + 1)).toBe(0);
      expect(Math.max(...Array.from({ length: 101 }, (_, i) => effect(chapter + i / 100)))).toBe(1);
    }
    expect([doorAt(1), doorAt(2), portraitAt(5), portraitAt(6)]).toEqual([0, 1, 0, 1]);
    expect(cutAt(4)).toBe(0); expect(cutAt(5)).toBeGreaterThan(1); expect(cutAt(6.5)).toBeGreaterThan(1);
  });
  it('has shots that cover every chapter in order', () => {
    const keys = SHOTS.flat();
    expect(keys[0]?.f).toBe(0); expect(keys.at(-1)?.f).toBeGreaterThan(CHAPTERS.length);
    expect(keys.every((k, i) => i === 0 || k.f >= (keys[i - 1]?.f ?? 0))).toBe(true);
    expect(CUTS).toEqual([3, 4, 5, 6]);
  });
  it('puts the camera exactly on its keys', () => {
    const eye = new Vector3(), aim = new Vector3();
    for (const shot of SHOTS) { const k = shot[0]; if (k) { expect(shoot(k.f, eye, aim)).toBeCloseTo(k.fov); expect(eye.toArray()).toEqual([...k.eye]); } }
  });
});

describe('haircut', () => {
  it('makes one clipper stroke after another', () => {
    const [from, to] = PHASE.sides, seen = new Set<number>();
    let last = -1;
    for (let i = 0; i < 1000; i++) { const s = stroke(from + ((to - from) * i) / 1000); if (!s) throw new Error('no stroke'); expect(s.index).toBeGreaterThanOrEqual(last); last = s.index; seen.add(s.index); }
    expect(seen.size).toBe(STROKES);
    expect(stroke(0)).toBeNull(); expect(stroke(to)).toBeNull();
  });
  it('gets longer up the side and with time, and shorter with a higher fade', () => {
    expect(sideLength(FRESH, 1)).toBeGreaterThan(sideLength(FRESH, 0));
    expect(sideLength({ ...FRESH, fade: 1 }, 0.5)).toBeLessThan(sideLength({ ...FRESH, fade: 0 }, 0.5));
    expect(sideLength({ ...FRESH, days: 30 }, 0) - sideLength(FRESH, 0)).toBeCloseTo(12.6);
  });
  it('says the fade is gone after two weeks', () => { expect(dayFadeIsGone()).toBe(14); });
});

describe('order', () => {
  it('writes the choices in words', () => {
    expect([0, 0.5, 1].map(fadeWord)).toEqual(['واطي', 'وسط', 'عالي']);
    expect([0, 7, 14, 21, 56].map(weekWord)).toEqual(['يوم القصّة', 'بعد أسبوع', 'بعد أسبوعين', 'بعد 3 أسابيع', 'بعد 8 أسابيع']);
const text = orderText({ ...FRESH, fade: 1, top: 60, beard: 0, texture: 'sleek', comb: 'side' }, 'أسود', ' خفيف من ورا ');
    expect(text).toContain('الفيد: عالي\nفوق: 6.0 سم\nالجوانب: 1.3 سم\nاللحية: حلاقة كاملة\nالشعر: كرياتين أملس\nالتسريحة: عجنب\nاللون: أسود\nملاحظة: خفيف من ورا');
    expect(orderText(FRESH, 'أسود', '  ')).not.toContain('ملاحظة');
  });
  it('starts from the first ready-made style, which is the haircut in the film', () => {
    const { days: _, ...first } = FRESH;
    expect(PRESETS[0]?.style).toEqual(first);
  });
});

describe('sound', () => {
  const at = Array.from({ length: 7001 }, (_, i) => i / 1000), loud = (f: number): number => Math.max(...Object.values(loopsAt(f)));
  it('snips eight times, and only while the scissors are out', () => {
    expect([...new Set(at.map((t) => snipAt(t / 7)))].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect([snipAt(PHASE.top[0] - 0.001), snipAt(PHASE.top[1])]).toEqual([0, 0]);
  });
  it('gives every chapter up to the portrait a sound of its own', () => {
    for (let chapter = 0; chapter < 6; chapter++) {
      const inside = at.filter((f) => f >= chapter && f < chapter + 1);
      const cues = new Set(inside.map((f) => JSON.stringify(stepsAt(f)))).size;
      expect(cues > 1 || inside.some((f) => loud(f) > 0.05), `chapter ${chapter}`).toBe(true);
    }
  });
  it('is quiet behind the controls at the end', () => { expect(loud(6.5)).toBe(0); });
  it('runs the clipper only on the sides, and the trimmer only on the beard', () => {
    for (const f of at.filter((x) => x >= 4 && x < 5)) {
      const l = loopsAt(f), t = cutAt(f);
      if (l.clipper > 0) expect(t).toBeLessThan(PHASE.sides[1]);
      if (l.trimmer > 0) expect(t).toBeGreaterThanOrEqual(PHASE.beard[0]);
    }
  });
  it('knows where every sound sits in the file', () => {
    expect(Object.keys(where.loops).sort()).toEqual(Object.keys(loopsAt(0)).sort());
    expect(Object.keys(where.cues).sort()).toEqual([...Object.keys(stepsAt(0)), 'tick'].sort());
  });
});
