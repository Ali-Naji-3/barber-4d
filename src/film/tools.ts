import * as T from 'three';
import { Model, box, cyl, lerp, plate, smooth, tube, v } from './kit';
import type { Surfaces } from './surfaces';

/** Tools are modelled in decimetres, like the head, and stand upright with the working end at +y. */
export interface Clipper { readonly group: T.Group; explode: (amount: number) => void; run: (tau: number, on: boolean) => void }

type Ring = readonly [y: number, halfWidth: number, halfDepth: number];
/** A shell stretched over oval rings, from angle a to angle b. */
function shell(rings: readonly Ring[], a: number, b: number, grow = 0): T.BufferGeometry {
  const n = 30, m = 48, pos: number[] = [], idx: number[] = [];
  const cw = new T.CatmullRomCurve3(rings.map(([y, w, d]) => v(w, y, d)));
  for (let i = 0; i <= m; i++) {
    const p = cw.getPoint(i / m);
    for (let j = 0; j <= n; j++) {
      const t = lerp(a, b, j / n), c = Math.cos(t), s = Math.sin(t), e = 0.72;
      pos.push(Math.sign(c) * Math.abs(c) ** e * (p.x + grow), p.y, Math.sign(s) * Math.abs(s) ** e * (p.z + grow));
      if (i < m && j < n) { const k = i * (n + 1) + j; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function teeth(width: number, height: number, count: number, tooth: number, fill: number): T.Shape {
  const s = new T.Shape(), step = width / count;
  s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(width / 2, height);
  for (let i = count - 1; i >= 0; i--) {
    const x = -width / 2 + step * (i + 0.5), w = (step * fill) / 2;
    s.lineTo(x + w, height); s.lineTo(x + w * 0.45, height + tooth); s.lineTo(x - w * 0.45, height + tooth); s.lineTo(x - w, height);
  }
  s.lineTo(-width / 2, 0);
  return s;
}

export function buildClipper(s: Surfaces): Clipper {
  const group = new T.Group(), parts: Array<{ node: T.Object3D; away: T.Vector3; turn: T.Vector3 }> = [];
  const part = (away: readonly [number, number, number], turn: readonly [number, number, number], fill: (m: Model) => void): T.Group => {
    const node = new T.Group(), m = new Model(); fill(m);
    node.add(m.build()); group.add(node); parts.push({ node, away: v(...away), turn: v(...turn) });
    return node;
  };
  const body: readonly Ring[] = [[0, 0.17, 0.13], [0.04, 0.2, 0.155], [0.35, 0.225, 0.18], [0.75, 0.2, 0.16], [1.05, 0.215, 0.165], [1.24, 0.235, 0.15], [1.32, 0.235, 0.125]];
  const matte = s.black.clone(); matte.side = T.DoubleSide; matte.roughness = 0.42;
  part([0.95, 0.02, 0.45], [0, 0.55, 0], (m) => {
    m.add(shell(body, 0, Math.PI), matte);
    m.add(box(0.07, 0.2, 0.03, 0.014), s.brass, 0, 0.78, 0.158).add(box(0.012, 0.34, 0.02, 0.005), s.strip, 0, 0.36, 0.178);
    for (let i = 0; i < 5; i++) m.add(box(0.2, 0.012, 0.02, 0.004), s.brass, 0, 1.02 + i * 0.034, 0.154);
  });
  part([-0.95, 0.02, -0.4], [0, 0.5, 0], (m) => {
    m.add(shell(body, Math.PI, Math.PI * 2), matte);
    for (let i = 0; i < 12; i++) m.add(box(0.24 - Math.abs(i - 5.5) * 0.012, 0.014, 0.02, 0.005), s.steel, 0, 0.25 + i * 0.05, -0.166);
  });
  part([0, -0.42, 0], [0, 0.8, 0], (m) => {
    m.add(cyl(0.098, 0.56, 40), s.copper, 0, 0.36, 0).add(cyl(0.1, 0.05, 40), s.black, 0, 0.62, 0).add(cyl(0.1, 0.05, 40), s.black, 0, 0.1, 0).add(cyl(0.035, 0.03, 24), s.chrome, 0, 0.655, 0);
    m.add(cyl(0.1005, 0.2, 40), s.black, 0, 0.36, 0);
  });
  part([-0.42, 0.1, 0.45], [0, 0.35, 0], (m) => {
    const green = new T.MeshStandardMaterial({ color: '#0f3d2b', roughness: 0.4 });
    m.add(box(0.2, 0.62, 0.014, 0.004), green, 0, 0.42, 0.115);
    for (const [x, y, w, h] of [[0, 0.5, 0.08, 0.08], [-0.05, 0.3, 0.05, 0.04], [0.05, 0.33, 0.04, 0.07], [0.04, 0.64, 0.05, 0.03]] as const) m.add(box(w, h, 0.02, 0.003), s.black, x, y, 0.13);
    for (let i = 0; i < 9; i++) m.add(box(0.012, 0.02, 0.01, 0.002), s.brass, -0.08 + i * 0.02, 0.165, 0.124);
  });
  const motor = part([0, 0.12, 0], [0, 1.4, 0], (m) => {
    m.add(cyl(0.105, 0.3, 40), s.satin, 0, 0.86, 0).add(cyl(0.108, 0.03, 40), s.brass, 0, 0.73, 0).add(cyl(0.02, 0.12, 16), s.chrome, 0, 1.06, 0);
    for (let i = 0; i < 8; i++) m.add(cyl(0.11, 0.012, 40), s.copper, 0, 0.79 + i * 0.022, 0);
  });
  const cam = part([0, 0.26, 0], [0, 0, 0], (m) => m.add(cyl(0.05, 0.05, 28), s.brass, 0, 1.12, 0).add(cyl(0.016, 0.07, 16), s.chrome, 0.026, 1.17, 0));
  part([0, 0.52, 0], [0.15, 0, 0], (m) => {
    m.add(plate(teeth(0.47, 0.2, 24, 0.07, 0.62), 0.022, 0.004), s.chrome, 0, 1.28, 0.05, 0.12);
    for (const x of [-0.12, 0.12]) m.add(box(0.05, 0.12, 0.03, 0.01), s.chrome, x, 1.27, 0.03);
  });
  const blade = part([0, 0.72, 0.3], [0.15, 0, 0], (m) => m.add(plate(teeth(0.38, 0.13, 18, 0.06, 0.55), 0.018, 0.003), s.brass, 0, 1.335, 0.088, 0.12));
  for (const x of [-1, 1]) part([x * 0.3, 0.45, 0.5], [0, 4, 0], (m) => m.add(cyl(0.02, 0.03, 20), s.chrome, x * 0.1, 1.31, 0.075, Math.PI / 2).add(box(0.03, 0.005, 0.004, 0), s.black, x * 0.1, 1.31, 0.0915));
  part([0.32, 0.3, 0], [0, 0, 0.5], (m) => m.add(tube([v(0.215, 1.12, 0), v(0.262, 1.1, 0), v(0.268, 0.95, 0), v(0.262, 0.84, 0)], 0.018), s.chrome).add(cyl(0.03, 0.03, 20), s.brass, 0.232, 1.12, 0, 0, 0, Math.PI / 2));
  part([0, -0.5, 0], [0, 2, 0], (m) => m.add(cyl(0.12, 0.03, 40), s.brass, 0, -0.005, 0).add(tube([v(-0.05, -0.01, 0), v(-0.05, -0.08, 0), v(0, -0.11, 0), v(0.05, -0.08, 0), v(0.05, -0.01, 0)], 0.012), s.chrome));
  const homes = parts.map(({ node }) => node.position.clone());
  let open = 0;
  return {
    group,
    explode: (amount) => {
      open = smooth(amount, 0, 1);
      parts.forEach(({ node, away, turn }, i) => { const h = homes[i]; if (h) node.position.copy(away).multiplyScalar(open).add(h); node.rotation.set(turn.x * open, turn.y * open, turn.z * open); });
    },
    run: (tau, on) => {
      // Fast enough to blur at full speed, and readable once time slows down.
      const t = tau * 62;
      blade.position.x += on ? Math.sin(t) * 0.022 : 0;
      cam.children.forEach((c) => { c.rotation.y = on ? t : 0; }); motor.children.forEach((c) => { c.rotation.y = on && open > 0.1 ? t : 0; });
    },
  };
}

export interface Scissors { readonly group: T.Group; open: (angle: number) => void }
export function buildScissors(s: Surfaces): Scissors {
  const group = new T.Group();
  const half = (side: 1 | -1): T.Group => {
    const g = new T.Group(), m = new Model(), sh = new T.Shape();
    sh.moveTo(-0.055, -0.1); sh.lineTo(-0.05, 0.12); sh.lineTo(-0.018, 0.98); sh.quadraticCurveTo(0.004, 1.03, 0.012, 0.96); sh.lineTo(0.03, 0.1); sh.lineTo(0.05, -0.02); sh.lineTo(0.03, -0.16); sh.lineTo(-0.02, -0.3); sh.lineTo(-0.06, -0.24);
    m.add(plate(sh, 0.022, 0.006), s.chrome);
    m.add(tube([v(0, -0.24, 0), v(0.05, -0.4, 0), v(0.115, -0.55, 0), v(0.14, -0.62, 0)], 0.034), s.chrome);
    m.add(new T.TorusGeometry(0.115, 0.027, 20, 56), s.chrome, 0.2, -0.74, 0).add(new T.TorusGeometry(0.092, 0.014, 16, 56), s.black, 0.2, -0.74, 0);
    if (side === 1) m.add(tube([v(0.27, -0.835, 0), v(0.33, -0.92, 0), v(0.35, -1.02, 0.0)], 0.018), s.chrome);
    g.add(m.build()); g.scale.x = side; g.position.z = side * 0.02;
    return g;
  };
  const a = half(1), b = half(-1), pin = new Model();
  pin.add(cyl(0.036, 0.075, 28), s.brass, 0, 0, 0, Math.PI / 2).add(box(0.05, 0.008, 0.002, 0), s.black, 0, 0, 0.0385);
  group.add(a, b, pin.build());
  return { group, open: (angle) => { a.rotation.z = angle; b.rotation.z = -angle; } };
}

export function buildRazor(s: Surfaces): T.Group {
  const g = new T.Group(), blade = new Model(), grip = new Model(), sh = new T.Shape();
  sh.moveTo(0, 0); sh.lineTo(0.74, 0.0); sh.quadraticCurveTo(0.8, 0.02, 0.79, 0.09); sh.quadraticCurveTo(0.77, 0.19, 0.7, 0.19); sh.lineTo(0.05, 0.19); sh.quadraticCurveTo(0.02, 0.13, -0.05, 0.12); sh.lineTo(-0.28, 0.11); sh.quadraticCurveTo(-0.36, 0.13, -0.4, 0.2); sh.lineTo(-0.43, 0.18); sh.quadraticCurveTo(-0.4, 0.06, -0.28, 0.055); sh.lineTo(-0.04, 0.05);
  blade.add(plate(sh, 0.014, 0.008), s.chrome, 0.24, -0.085, 0);
  for (const z of [-1, 1]) {
    const h = new T.Shape(); h.moveTo(0, -0.07); h.quadraticCurveTo(0.45, -0.1, 0.95, -0.03); h.quadraticCurveTo(1, 0.02, 0.95, 0.06); h.quadraticCurveTo(0.45, 0.04, 0, 0.07); h.quadraticCurveTo(-0.07, 0, 0, -0.07);
    grip.add(plate(h, 0.02, 0.008), s.wood, 0, 0, z * 0.034);
    for (const x of [0.03, 0.9]) grip.add(cyl(0.018, 0.02, 20), s.brass, x, 0.005, z * 0.05, Math.PI / 2);
  }
  const b = blade.build(), h = grip.build(); b.rotation.z = -0.5; h.rotation.z = -2.35; g.add(b, h);
  return g;
}

export function buildComb(s: Surfaces): T.Group {
  const m = new Model(), sh = teeth(1.7, 0.12, 62, 0.24, 0.5);
  return m.add(plate(sh, 0.03, 0.004), s.black).add(box(1.6, 0.012, 0.036, 0.003), s.brass, 0, 0.05, 0).build();
}
