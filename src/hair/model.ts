/**
 * The one description of a haircut that both the graphics card and the page read.
 * Lengths are in millimetres. Positions are in decimetres, in the head model's own space.
 */
export interface Style {
  /** Where the fade starts: 0 is low by the ear, 1 is high by the crown. */
  readonly fade: number;
  readonly top: number;
  /** The longest hair on the sides, just under the top. */
  readonly sides: number;
  readonly beard: number;
  /** Days since the visit. */
  readonly days: number;
  /** Sleek is hair after keratin: straight, flat and glossy. */
  readonly texture: 'natural' | 'sleek' | 'curly';
  readonly comb: 'back' | 'side' | 'front';
}
export const FRESH: Style = { fade: 0.35, top: 48, sides: 13, beard: 5, days: 0, texture: 'natural', comb: 'back' };

/** Hair grows about 1.25 cm a month. */
export const GROWTH_PER_DAY = 0.42;
export const STROKES = 12;
/** The cut runs from 0 to 1. The clipper works the sides, then scissors the top, then the beard is trimmed. */
export const PHASE = { sides: [0.03, 0.66], top: [0.7, 0.88], beard: [0.9, 0.985] } as const;

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Side length at height h, where 0 is the hairline by the ear and 1 is the top of the side. */
export function sideLength(style: Style, h: number): number {
  const start = style.fade * 0.5;
  return 0.35 + style.sides * smooth(start, start + 0.5, h) + GROWTH_PER_DAY * style.days;
}

/** The first day on which the skin fade has filled in enough to need a new visit. */
export function dayFadeIsGone(): number {
  const needed = 6;
  return Math.ceil((needed - sideLength(FRESH, 0)) / GROWTH_PER_DAY);
}

/** Where the clipper is at moment t of the cut: which stroke, and how far up it. Null once the sides are done. */
export function stroke(t: number): { index: number; up: number; touching: boolean } | null {
  const [from, to] = PHASE.sides, k = (t - from) / (to - from);
  if (k < 0 || k >= 1) return null;
  const at = k * STROKES, index = Math.floor(at), part = at - index;
  return { index, up: Math.min(1, part / 0.72), touching: part <= 0.72 };
}

/** The same rules for the graphics card. */
export const HAIR_GLSL = /* glsl */ `
uniform float uCut, uFade, uTop, uSides, uBeard, uDays;
const vec3 EC = vec3(0., 8.511, .55), ER = vec3(.725, .804, 1.019);
float n1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
float topness(vec3 p){ return smoothstep(8.70, 9.0, p.y + .10 * smoothstep(.8, 1.5, p.z)); }
/** The moment of the cut at which a tool reaches this hair. kind: 0 scalp, 1 beard, 2 brow. */
float cutMoment(vec3 p, float kind, float h, float rnd){
  if (kind > 1.5) return 9.;
  if (kind > .5) return mix(${PHASE.beard[0]}, ${PHASE.beard[1]}, clamp(.5 - p.x * .55, 0., 1.)) + rnd * .006;
  float a = atan(p.x, p.z - .62); if (a < 0.) a += 6.2831853;
  float around = clamp((a - 1.25) / 3.78, 0., .9999) * ${STROKES}.;
  float sides = mix(${PHASE.sides[0]}, ${PHASE.sides[1]}, (floor(around) + .72 * h) / ${STROKES}.);
  float front = clamp((1.55 - p.z) / 1.9, 0., 1.);
  float top = mix(${PHASE.top[0]}, ${PHASE.top[1]}, floor(front * 7. + rnd * .8) / 8.);
  return mix(sides, top, step(.5, topness(p)));
}
float lengthAfter(vec3 p, float kind, float h){
  float grown = ${GROWTH_PER_DAY} * uDays;
  if (kind > 2.5) return 8.;
  if (kind > 1.5) return 6.;
  if (kind > .5) return max(.25, uBeard) + grown * .8;
  float side = .35 + uSides * smoothstep(uFade * .5, uFade * .5 + .5, h);
  return mix(side, uTop, topness(p)) + grown;
}
float lengthBefore(vec3 p, float kind){
  if (kind > 2.5) return 8.;
  if (kind > 1.5) return 6.;
  if (kind > .5) return 26.;
  return mix(92., 118., smoothstep(8.4, 9.1, p.y)) - 26. * smoothstep(1.0, 1.4, p.z);
}
`;
