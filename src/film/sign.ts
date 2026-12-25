import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawing, lamp, tube, v } from './kit';
import { LOGO } from './logo';

const outline = (points: ReadonlyArray<readonly [number, number]>, size: number): T.Shape => new T.Shape(points.map(([x, y]) => new T.Vector2(x * size, y * size)));

type Line = ReadonlyArray<readonly [number, number]>;
const ring = (x: number, y: number, r: number): Line => Array.from({ length: 25 }, (_, i) => [x + Math.cos((i / 24) * Math.PI * 2) * r, y + Math.sin((i / 24) * Math.PI * 2) * r] as const);
/** The scissors and comb from the sign, drawn as bent neon tubes. Same units as the lettering. */
const TUBES: readonly Line[] = [
  [[-0.24, 0.41], [-0.215, 0.425], [-0.2, 0.41], [0.03, -0.04], [0.12, -0.2]],
  [[-0.24, 0.41], [-0.08, -0.05], [-0.075, -0.09], [-0.12, -0.2]],
  [[-0.075, -0.09], [-0.03, -0.12], [0.0, -0.1], [0.075, -0.225]],
  [[-0.075, -0.225], [-0.035, -0.12]],
  ring(-0.12, -0.3, 0.078), ring(0.125, -0.27, 0.078), ring(-0.045, -0.005, 0.016),
  [[-0.012, 0.045], [0.12, 0.52]], [[0.12, 0.52], [0.25, 0.485], [0.125, -0.055], [0.04, -0.03]], [[0.155, 0.46], [0.04, -0.03]],
  ...Array.from({ length: 17 }, (_, i): Line => { const t = i / 17; return [[0.047 + 0.105 * t, 0.0 + 0.455 * t], [0.133 + 0.108 * t, -0.022 + 0.46 * t]]; }),
];
const DISCS = [[-0.12, -0.3], [0.125, -0.27]] as const;

/** The shop's own sign in light. `parts` picks the lettering alone or the whole row. */
export function neon(size: number, parts: 'name' | 'row'): T.Group {
  const group = new T.Group(), white = lamp('#ffe9cc', 1.9), amber = lamp('#ffb566', 2.1);
  const gap = size * 0.72, shift = parts === 'row' ? -gap : 0;
  const name = new T.Mesh(mergeGeometries(LOGO.map((p) => new T.ExtrudeGeometry(outline(p, size), { depth: 0.05, bevelEnabled: false }))), white);
  name.position.set(shift, 0, 0.05);
  group.add(name);
  // The glow on the wall behind.
  const W = 1024, H = 512, px = parts === 'row' ? 250 : 330, cx = W / 2 + (shift / size) * px;
  const halo = drawing(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.shadowColor = '#ff9a35'; g.fillStyle = g.strokeStyle = '#ff9a35'; g.lineWidth = 5; g.lineCap = 'round';
    for (const [blur, alpha] of [[70, 0.8], [30, 0.6], [12, 0.8]] as const) {
      g.shadowBlur = blur; g.globalAlpha = alpha;
      for (const p of LOGO) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(cx + x * px, H / 2 - y * px) : g.moveTo(cx + x * px, H / 2 - y * px))); g.fill(); }
      if (parts === 'row') {
        const x0 = W / 2 + (gap / size) * px;
        for (const p of TUBES) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x0 + x * px, H / 2 - y * px) : g.moveTo(x0 + x * px, H / 2 - y * px))); g.stroke(); }
        g.beginPath(); g.moveTo(W / 2, H / 2 - px * 0.42); g.lineTo(W / 2, H / 2 + px * 0.42); g.stroke();
      }
    }
  });
  const wash = new T.Mesh(new T.PlaneGeometry((W / px) * size, (H / px) * size), new T.MeshBasicMaterial({ map: halo, blending: T.AdditiveBlending, transparent: true, depthWrite: false, color: new T.Color(0.95, 0.95, 0.95) }));
  wash.position.z = 0.035;
  group.add(wash);
  if (parts === 'row') {
    const r = size * 0.0075;
    const lines = TUBES.map((p) => {
      const c = new T.CurvePath<T.Vector3>();
      for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; if (a && b) c.add(new T.LineCurve3(v(a[0] * size, a[1] * size, 0), v(b[0] * size, b[1] * size, 0))); }
      return new T.TubeGeometry(c, Math.max(2, p.length * 3), r, 6);
    });
    const tools = new T.Mesh(mergeGeometries(lines), amber);
    tools.position.set(gap, 0, 0.09);
    const discs = new T.Mesh(mergeGeometries(DISCS.map(([x, y]) => new T.CircleGeometry(size * 0.05, 28).translate(x * size, y * size, 0))), white);
    discs.position.copy(tools.position);
    const bar = new T.Mesh(tube([v(0, -size * 0.42, 0), v(0, 0, 0), v(0, size * 0.42, 0)], size * 0.009, 2), amber);
    bar.position.z = 0.09;
    group.add(tools, discs, bar);
  }
  return group;
}
