import type { Vector3 } from 'three';

type Triple = readonly [number, number, number];
interface Key { readonly f: number; readonly eye: Triple; readonly aim: Triple; readonly fov: number }

/** Heights of the two dark sets that sit far below the shop. */
export const TOOLS_Y = -40, PORTRAIT_Y = -80;
const V = TOOLS_Y, P = PORTRAIT_Y;

/** Every shot runs without a cut. The film cuts only where one shot ends and the next begins. */
export const SHOTS: ReadonlyArray<readonly Key[]> = [
  [
    { f: 0, eye: [1.6, 0.55, 7.7], aim: [-0.35, 1.45, 0], fov: 52 },
    { f: 0.45, eye: [1.1, 0.5, 6.9], aim: [-0.45, 1.75, 0], fov: 50 },
    { f: 0.85, eye: [-0.3, 1.05, 4.9], aim: [-0.8, 1.9, 0], fov: 46 },
    { f: 1.15, eye: [-0.8, 1.45, 3], aim: [-0.85, 1.6, -2], fov: 44 },
    { f: 1.45, eye: [-0.75, 1.5, 0], aim: [-0.8, 1.4, -5], fov: 48 },
    { f: 1.75, eye: [0.1, 1.45, -1.3], aim: [-1.5, 1.1, -4], fov: 46 },
    { f: 2, eye: [0.35, 1.25, -2.2], aim: [-1.9, 0.75, -4], fov: 42 },
    { f: 2.3, eye: [0.15, 1.05, -2.1], aim: [-1.95, 0.95, -4], fov: 44 },
    { f: 2.6, eye: [0.35, 0.95, -3.2], aim: [-1.95, 0.95, -4], fov: 44 },
    { f: 3, eye: [-0.35, 1.2, -2.6], aim: [-1.95, 0.85, -4], fov: 40 },
  ],
  [
    { f: 3, eye: [-2.6, V + 0.6, 3.2], aim: [-1.55, V + 0.45, 0], fov: 32 },
    { f: 3.2, eye: [-0.9, V + 0.95, 3.7], aim: [-0.7, V + 0.55, 0], fov: 34 },
    { f: 3.36, eye: [0.5, V + 0.9, 3.7], aim: [0, V + 0.65, 0], fov: 32 },
    { f: 3.6, eye: [1.9, V + 1.15, 4.3], aim: [0, V + 0.86, 0], fov: 41 },
    { f: 3.78, eye: [1.2, V + 1.0, 4.5], aim: [0, V + 0.82, 0], fov: 39 },
    { f: 4, eye: [0.35, V + 1.15, 2.6], aim: [0, V + 0.95, 0], fov: 32 },
  ],
  [
    { f: 4, eye: [-0.62, 1.52, -2.75], aim: [-1.95, 1.33, -4], fov: 28 },
    { f: 4.3, eye: [-0.74, 1.42, -2.95], aim: [-1.95, 1.37, -4], fov: 20 },
    { f: 4.62, eye: [-0.55, 1.5, -3.15], aim: [-1.95, 1.37, -4], fov: 20 },
    { f: 4.82, eye: [-0.7, 1.62, -2.9], aim: [-1.95, 1.37, -4], fov: 20 },
    { f: 5, eye: [-0.78, 1.36, -2.95], aim: [-1.95, 1.35, -4], fov: 21 },
  ],
  [
    { f: 5, eye: [1.5, P - 0.85, 3.4], aim: [0, P - 0.95, 0.2], fov: 38 },
    { f: 5.3, eye: [0.9, P - 0.5, 4.1], aim: [0, P - 0.25, 0], fov: 38 },
    { f: 5.5, eye: [-0.35, P + 0.35, 3.3], aim: [0.05, P + 0.42, 0], fov: 36 },
    { f: 5.7, eye: [0.12, P + 0.06, 4.6], aim: [0, P + 0.02, 0], fov: 36 },
    { f: 6, eye: [0.25, P + 0.05, 4.5], aim: [0, P + 0.02, 0], fov: 36 },
  ],
  [
    { f: 6, eye: [-0.6, 1.42, -2.9], aim: [-1.95, 1.36, -4], fov: 23 },
    { f: 9, eye: [-0.6, 1.42, -2.9], aim: [-1.95, 1.36, -4], fov: 23 },
  ],
];
export const CUTS: readonly number[] = SHOTS.slice(1).map((shot) => shot[0]?.f ?? 0);

const hermite = (a: number, b: number, ma: number, mb: number, t: number): number => {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
};

/** Writes the camera position and aim for film position f, and returns the field of view. */
export function shoot(f: number, eye: Vector3, aim: Vector3): number {
  const shot = SHOTS.findLast((s) => (s[0]?.f ?? 0) <= f) ?? SHOTS[0];
  if (!shot) throw new Error('The film has no shots');
  const i = Math.max(0, Math.min(shot.length - 2, shot.findLastIndex((k) => k.f <= f)));
  const a = shot[i], b = shot[i + 1];
  if (!a || !b) throw new Error('A shot needs at least two keys');
  const before = shot[i - 1] ?? a, after = shot[i + 2] ?? b, d = b.f - a.f, t = Math.min(1, Math.max(0, (f - a.f) / d));
  const mix = (get: (k: Key) => number): number => {
    const slope = (p: Key, q: Key): number => (p === q ? 0 : ((get(q) - get(p)) / (q.f - p.f)) * d);
    return hermite(get(a), get(b), slope(before, b), slope(a, after), t);
  };
  eye.set(mix((k) => k.eye[0]), mix((k) => k.eye[1]), mix((k) => k.eye[2]));
  aim.set(mix((k) => k.aim[0]), mix((k) => k.aim[1]), mix((k) => k.aim[2]));
  return mix((k) => k.fov);
}
