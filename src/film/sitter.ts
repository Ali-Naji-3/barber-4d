import * as T from 'three';
import { readHead, type HeadMesh } from '../hair/head';
import { applyStyle, buildClippings, buildHair, hairUniforms, type HairUniforms, type Lights, plantRoots, skinMaterial } from '../hair/hair';
import { FRESH, PHASE, STROKES, stroke, type Style } from '../hair/model';
import { clamp, grain, lerp, smooth, span, tube, v } from './kit';
import { strips } from './surfaces';
import type { Clipper, Scissors } from './tools';

type Ring = readonly [y: number, half: number, back: number, front: number];
/** The cape, from the collar over the shoulders and lap to the hem. In decimetres. */
const RINGS: readonly Ring[] = [
  [7.12, 0.655, -0.27, 1.06], [6.98, 0.72, -0.31, 1.08], [6.86, 0.93, -0.37, 1.08], [6.66, 1.4, -0.5, 1.06], [6.44, 1.93, -0.64, 1.06], [6.05, 2.3, -0.74, 1.18],
  [5, 2.5, -0.78, 1.42], [3.7, 2.68, -0.8, 1.85], [2.85, 2.78, -0.8, 3.1], [2.5, 2.82, -0.76, 4.5], [1.8, 2.86, -0.7, 5], [-0.7, 2.86, -0.6, 4.95],
];
/** Smooth curves through the rings: height and half width, then back and front. */
const OUTER = new T.SplineCurve(RINGS.map(([y, half]) => new T.Vector2(y, half)));
const INNER = new T.SplineCurve(RINGS.map(([, , back, front]) => new T.Vector2(back, front)));
function capePoint(t: number, a: number, out = 0): T.Vector3 {
  const { x: y, y: half } = OUTER.getPoint(clamp(t)), { x: back, y: front } = INNER.getPoint(clamp(t));
  const c = Math.cos(a), s = Math.sin(a), mid = (front + back) / 2, deep = (front - back) / 2;
  const fold = smooth(t, 0.12, 0.9) * (0.075 * Math.sin(a * 9 + t * 3) + 0.03 * Math.sin(a * 17 + 1.3 - t * 2) + 0.01 * Math.sin(a * 31 + 2));
  const grow = 1 + fold * 0.55 + out;
  return v(Math.sign(c) * Math.abs(c) ** 0.86 * half * grow, y + fold * 0.7 * smooth(t, 0.55, 0.8) - 0.05 * (1 - Math.abs(c)) * smooth(t, 0, 0.2), mid + Math.sign(s) * Math.abs(s) ** 0.86 * deep * grow);
}

function buildCape(): T.Group {
  const around = 200, down = 90, pos: number[] = [], uv: number[] = [], idx: number[] = [], g = new T.BufferGeometry(), group = new T.Group();
  for (let i = 0; i <= down; i++) for (let j = 0; j <= around; j++) {
    pos.push(...capePoint(i / down, (j / around) * Math.PI * 2).toArray()); uv.push((j / around) * 26, (i / down) * 20);
    if (i < down && j < around) { const k = i * (around + 1) + j; idx.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1); }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const cloth = new T.MeshPhysicalMaterial({ color: '#0b0a0b', roughness: 0.58, sheen: 0.4, sheenRoughness: 0.42, sheenColor: new T.Color('#4c3a2c'), side: T.DoubleSide, bumpMap: grain(128, 900, [1, 2], 8), bumpScale: 0.4 });
  const mesh = new T.Mesh(g, strips(cloth)); mesh.castShadow = mesh.receiveShadow = true;
  const gold = new T.MeshStandardMaterial({ color: '#d79a45', roughness: 0.28, metalness: 1 }), paper = new T.MeshStandardMaterial({ color: '#efe8dd', roughness: 0.95 });
  const line = (t: number, r: number, m: T.Material, out: number): T.Mesh => new T.Mesh(tube(Array.from({ length: 90 }, (_, i) => capePoint(t, (i / 90) * Math.PI * 2, out)), r, 260, true), m);
  const strip = line(0, 0.045, paper, -0.02); strip.scale.y = 1; strip.position.y = 0.035;
  group.add(mesh, strip, line(0.045, 0.014, gold, 0.006), line(0.075, 0.007, gold, 0.006), line(0.985, 0.022, gold, 0.004));
  return group;
}

interface Spot { readonly at: T.Vector3; readonly out: T.Vector3 }
const middle = (spots: readonly Spot[]): Spot | null => {
  if (!spots.length) return null;
  const at = v(0, 0, 0), out = v(0, 0, 0);
  for (const s of spots) { at.add(s.at); out.add(s.out); }
  return { at: at.divideScalar(spots.length), out: out.normalize() };
};
const along = (path: readonly Spot[], t: number, at: T.Vector3, out: T.Vector3): void => {
  const x = clamp(t) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(x)), a = path[i], b = path[i + 1] ?? a;
  if (!a || !b) throw new Error('A tool path needs two points');
  at.lerpVectors(a.at, b.at, x - i); out.lerpVectors(a.out, b.out, x - i).normalize();
};

/** Finds where on the head each clipper stroke runs, from the same zones that decide when hair is cut. */
function toolPaths(head: HeadMesh): { sides: Spot[][]; beard: Spot[] } {
  const p = head.geometry.getAttribute('position'), n = head.geometry.getAttribute('normal'), z = head.zones;
  const bins = Array.from({ length: STROKES }, () => Array.from({ length: 7 }, (): Spot[] => [])), chin = Array.from({ length: 11 }, (): Spot[] => []);
  for (let i = 0; i < p.count; i++) {
    const spot = (): Spot => ({ at: new T.Vector3().fromBufferAttribute(p, i), out: new T.Vector3().fromBufferAttribute(n, i) });
    if ((z[i * 6 + 1] ?? 0) > 60) {
      let a = Math.atan2(p.getX(i), p.getZ(i) - 0.62); if (a < 0) a += Math.PI * 2;
      const s = Math.floor(((a - 1.25) / 3.78) * STROKES);
      bins[s]?.[Math.min(6, Math.floor(((z[i * 6 + 2] ?? 0) / 255) * 7))]?.push(spot());
    }
    if ((z[i * 6 + 3] ?? 0) > 120) chin[Math.floor(clamp(0.5 - p.getX(i) * 0.55, 0, 0.999) * 11)]?.push(spot());
  }
  const solid = (list: Spot[][]): Spot[] => list.map(middle).filter((s): s is Spot => s !== null);
  return { sides: bins.map(solid), beard: solid(chin) };
}

export interface Look { readonly style: Style; readonly hair: string; readonly skin: string }

export interface Sitter {
  readonly group: T.Group;
  /** Returns how far the chair has turned, in radians. */
  cut: (t: number, tau: number) => number;
  style: (look: Look) => void;
  /** Lets the hair and the skin move a little closer to the chosen look. */
  ease: (dt: number) => void;
  /** Fewer hairs for reflections. */
  thin: (on: boolean) => void;
  showTools: (on: boolean) => void;
}

const strands = (small: boolean) => (small ? { scalp: 19000, beard: 5200, brow: 1500, lash: 200 } : { scalp: 46000, beard: 11000, brow: 2200, lash: 260 });
export const strandCount = (small: boolean): number => Object.values(strands(small)).reduce((sum, n) => sum + n, 0);

/** Tens of thousands of hairs take a while to plant, so this stops for `rest` between the pieces. */
export async function seatSitter(data: ArrayBuffer, small: boolean, lights: Lights, clipper: Clipper, scissors: Scissors, comb: T.Object3D, rest: () => Promise<void>): Promise<Sitter> {
  const head = readHead(data), group = new T.Group();
  const u: HairUniforms = hairUniforms(), pores = grain(256, 2600, [1, 3], 3);
  pores.repeat.set(2, 2);
  u.uWidth.value = small ? 1.5 : 1;
  const roots = await plantRoots(head, strands(small), rest);
  await rest();
  const face = skinMaterial(u, pores), skin = new T.Mesh(head.geometry, face); skin.castShadow = skin.receiveShadow = true;
  const hair = buildHair(roots, small ? 10 : 12, u, lights), falling = buildClippings(roots, small ? 5 : 4, u, lights, 13);
  await rest();
  const cape = buildCape();
  await rest();
  const paths = toolPaths(head);
  const tools = new T.Group(); tools.add(clipper.group, scissors.group, comb);
  group.add(skin, hair, falling, cape, tools);
  const at = v(0, 0, 0), out = v(0, 0, 0), up = v(0, 0, 0), side = v(0, 0, 0), m = new T.Matrix4(), wide = u.uWidth.value;
  let wanted = FRESH;
  const hairColor = u.uHair.value.clone(), skinColor = face.color.clone();

  /** Puts a tool's working end at a point, with its body leaning away from the skin. */
  const hold = (tool: T.Object3D, tip: number, rise: T.Vector3, lift: number): void => {
    up.copy(rise).addScaledVector(out, -0.55).normalize();
    side.crossVectors(up, out).normalize();
    tool.quaternion.setFromRotationMatrix(m.makeBasis(side, up, new T.Vector3().crossVectors(side, up)));
    tool.position.copy(at).addScaledVector(up, -tip).addScaledVector(out, lift);
  };
  return {
    group,
    cut: (t, tau) => {
      u.uCut.value = t;
      const s = stroke(t), beard = span(t, PHASE.beard[0], PHASE.beard[1]), top = span(t, PHASE.top[0], PHASE.top[1]);
      clipper.group.visible = s !== null || t < PHASE.sides[0] || (t > PHASE.top[1] && t < 1.02);
      scissors.group.visible = comb.visible = t > PHASE.sides[1] && t < PHASE.beard[0] - 0.002;
      if (clipper.group.visible) {
        let away = 0.06;
        const rise = v(0, 1, 0);
        if (t > PHASE.top[1]) {
          along(paths.beard, beard, at, out);
          away += 1.6 * (1 - smooth(t, PHASE.top[1], PHASE.beard[0])) + 2.4 * smooth(t, PHASE.beard[1], 1.02);
        } else {
          const index = s?.index ?? 0, path = paths.sides[index], next = paths.sides[Math.min(STROKES - 1, index + 1)];
          if (!path || !next) throw new Error('A clipper stroke has no path');
          const k = (span(t, PHASE.sides[0], PHASE.sides[1]) * STROKES) % 1, back = smooth(k, 0.72, 1);
          along(path, s?.up ?? 0, at, out);
          if (back > 0) {
            const a2 = v(0, 0, 0), o2 = v(0, 0, 0); along(next, 0, a2, o2);
            at.lerp(a2, back); out.lerp(o2, back).normalize();
          }
          away += Math.sin(back * Math.PI) * 0.7 + 1.8 * (1 - smooth(t, 0, PHASE.sides[0]));
          if (index === STROKES - 1 && back > 0) away += back * 2.4;
        }
        hold(clipper.group, 1.4, rise, away);
        clipper.run(tau, true);
      }
      if (scissors.group.visible) {
        const enter = smooth(t, PHASE.sides[1], PHASE.top[0]) * (1 - smooth(t, PHASE.top[1], PHASE.beard[0])), z = 1.5 - 1.75 * top;
        const y = 9.42 + 0.16 * Math.sin(top * Math.PI) + (1 - enter) * 1.6;
        scissors.group.position.set(-0.95 - (1 - enter) * 1.2, y, z); scissors.group.rotation.set(0.1, -0.25, -Math.PI / 2 + 0.12);
        scissors.open(0.05 + 0.17 * Math.abs(Math.sin(top * Math.PI * 8)));
        comb.position.set(0.1, y - 0.1, z + 0.12); comb.rotation.set(Math.PI + 0.35, 0.05, 0.05);
      }
      // The chair turns so that the side being cut faces the camera, and ends one full turn later.
      const work = 1.25 + 3.78 * span(t, PHASE.sides[0], PHASE.sides[1]);
      return lerp(lerp(0.35, 0.72 - work, smooth(t, 0, 0.09)), 0.42 - Math.PI * 2, smooth(t, 0.63, 0.74)) + 0.5 * Math.sin(clamp(beard) * Math.PI * 2) * smooth(t, 0.88, 0.9);
    },
    style: (look) => { wanted = look.style; hairColor.set(look.hair); skinColor.set(look.skin); },
    ease: (dt) => { const k = 1 - Math.exp(-dt * 7); applyStyle(u, wanted, k); u.uHair.value.lerp(hairColor, k); face.color.lerp(skinColor, k); },
    thin: (on) => { hair.geometry.instanceCount = on ? Math.floor(roots.count / 3) : roots.count; u.uWidth.value = on ? wide * 2 : wide; falling.visible = !on; },
    showTools: (on) => { tools.visible = on; },
  };
}
