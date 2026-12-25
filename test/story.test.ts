import { describe, expect, it } from 'vitest';
import { FRESH, PHASE, STROKES, dayFadeIsGone, sideLength, stroke } from '../src/hair/model';
import { CUTS, SHOTS, shoot } from '../src/film/shots';
import { CRAWL, CHAPTERS, chairApartAt, clipperApartAt, cutAt, doorAt, paceOf, portraitAt, timeStep } from '../src/story';
import { rainAt, snipAt } from '../src/ui/sound';
import { fadeWord, orderText, weekWord } from '../src/ui/studio';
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
    expect(orderText({ fade: 1, top: 60, beard: 0, days: 0 }, 'أسود')).toContain('الفيد: عالي\nطول الشعر من فوق: 6.0 سم\nاللحية: حلاقة كاملة');
  });
});

describe('sound', () => {
  it('keeps some rain in every chapter', () => { for (let f = 0; f <= 7; f += 0.1) expect(rainAt(f)).toBeGreaterThan(0); });
  it('snips eight times, and only while the scissors are out', () => {
    const [from, to] = PHASE.top, heard = new Set(Array.from({ length: 400 }, (_, i) => snipAt((i / 400) * 1.06)));
    expect([...heard].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2, 3, 4, 5, 6, 7]);
    expect([snipAt(from - 0.001), snipAt(to)]).toEqual([-1, -1]);
  });
});
