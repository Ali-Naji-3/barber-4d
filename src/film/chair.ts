import * as T from 'three';
import { Model, box, clamp, cyl, lathe, rest, smooth, tube, v } from './kit';
import { cushion, type Surfaces } from './surfaces';

interface Part { readonly node: T.Object3D; readonly away: T.Vector3; readonly turn: number; readonly order: number }
export interface Chair { readonly group: T.Group; readonly headrest: T.Object3D; explode: (amount: number) => void }

/** A closed line that follows a cushion's edge, for piping and chrome trim. */
function rim(w: number, h: number, r: number, thick: number, wrap = 0): T.BufferGeometry {
  const pts: T.Vector3[] = [], x = w / 2 - r, y = h / 2 - r;
  for (const [cx, cy, a] of [[x, y, 0], [-x, y, 1], [-x, -y, 2], [x, -y, 3]] as const) for (let i = 0; i <= 6; i++) {
    const t = (a + i / 6) * (Math.PI / 2), px = cx + Math.cos(t) * r, py = cy + Math.sin(t) * r;
    pts.push(v(px, py, wrap * px * px));
  }
  return tube(pts, thick, 72, true);
}
/** A flat bar bent into the armrest's loop. */
function armLoop(): T.BufferGeometry {
  const outer = [[0.2, 0.43], [0.255, 0.5], [0.265, 0.68], [0.235, 0.745], [0.15, 0.765], [-0.17, 0.765], [-0.235, 0.73], [-0.25, 0.64], [-0.215, 0.48], [-0.17, 0.43]] as const;
  const curve = new T.CatmullRomCurve3(outer.map(([z, y]) => v(0, y, z)), true, 'centripetal'), n = 80, half = 0.02, thick = 0.0065, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt((i % n) / n), t = curve.getTangentAt((i % n) / n), out = v(0, t.z, -t.y).normalize();
    // A rounded rectangle, swept along the loop.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.35;
      const x = Math.sign(c) * Math.abs(c) ** e * half, o = Math.sign(s) * Math.abs(s) ** e * thick;
      pos.push(x, p.y + out.y * o, p.z + out.z * o);
      if (i < n) { const A = i * 16 + k, B = i * 16 + ((k + 1) % 16); idx.push(A, B, A + 16, B, B + 16, A + 16); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A hydraulic barber chair in the pieces it is really made of. The sitter looks along +z. */
export async function buildChair(s: Surfaces): Promise<Chair> {
  const group = new T.Group(), parts: Part[] = [];
  const part = (order: number, away: readonly [number, number, number], turn: number, fill: (m: Model) => void): T.Object3D => {
    const m = new Model(); fill(m);
    const node = m.build(); group.add(node);
    parts.push({ node, away: v(...away), turn, order });
    return node;
  };
  const steel = s.chrome.clone(); steel.side = T.DoubleSide;
  // Base plate with its rubber ring, then the pump, the piston and the pedal.
  await rest();
  part(0, [0, -0.02, 0], 0.4, (m) => m
    .add(lathe([[0, 0.004], [0.318, 0.004], [0.33, 0.012], [0.332, 0.022], [0.322, 0.032], [0.27, 0.044], [0.19, 0.058], [0.13, 0.076], [0.105, 0.098], [0.098, 0.112], [0, 0.112]], 96), s.chrome)
    .add(new T.TorusGeometry(0.326, 0.009, 14, 96), s.rubber, 0, 0.009, 0, Math.PI / 2));
  await rest();
  part(1, [0, 0.1, 0], 1.2, (m) => m
    .add(lathe([[0.088, 0.1], [0.09, 0.106], [0.084, 0.114], [0.08, 0.13], [0.08, 0.265], [0.086, 0.272], [0.086, 0.286], [0.074, 0.296], [0, 0.296]], 64), s.chrome)
    .add(cyl(0.0815, 0.05, 64), s.black, 0, 0.2, 0).add(cyl(0.055, 0.13, 48), s.satin, 0, 0.345, 0));
  await rest();
  part(1, [0.55, 0.05, 0.1], 0.6, (m) => m
    .add(tube([v(0.07, 0.15, 0), v(0.16, 0.152, 0.02), v(0.29, 0.2, 0.05), v(0.355, 0.235, 0.06)], 0.0095), s.chrome)
    .add(box(0.1, 0.02, 0.055, 0.009), s.rubber, 0.385, 0.247, 0.062, 0, 0, 0.42).add(cyl(0.02, 0.05, 20), s.chrome, 0.082, 0.15, 0, 0, 0, Math.PI / 2));
  await rest();
  part(2, [0, 0.2, 0], 0, (m) => {
    m.add(box(0.4, 0.035, 0.38, 0.012), s.black, 0, 0.418, 0).add(cyl(0.12, 0.022, 48), s.satin, 0, 0.402, 0);
    for (const x of [-0.235, 0.235]) m.add(box(0.03, 0.045, 0.44, 0.01), s.chrome, x, 0.43, 0);
    for (const z of [-0.12, 0.12]) m.add(box(0.5, 0.03, 0.045, 0.008), s.black, 0, 0.43, z);
    for (const x of [-0.16, 0.16]) for (const z of [-0.15, 0.15]) m.add(cyl(0.013, 0.012, 6), s.chrome, x, 0.396, z);
  });
  // Seat: a firm base and a stitched pad with a rolled front edge.
  await rest();
  part(3, [0, 0.46, 0.05], 0, (m) => {
    m.add(cushion(0.52, 0.53, 0.07, { round: 0.03, puff: 0 }), s.leather, 0, 0.478, 0.012, -Math.PI / 2);
    m.add(rim(0.522, 0.532, 0.05, 0.0042), s.leather, 0, 0.512, 0.012, -Math.PI / 2);
    m.add(cushion(0.515, 0.525, 0.085, { round: 0.04, channels: 5, across: true, puff: 0.018, groove: 0.016 }), s.leather, 0, 0.548, 0.014, -Math.PI / 2);
    m.add(cyl(0.041, 0.44, 32), s.leather, 0, 0.545, 0.246, 0, 0, Math.PI / 2);
  });
  // Back: lacquered shell with a chrome edge, and the channelled pad that hugs the shoulders.
  const lean = -0.17, back = (y: number, z: number): [number, number, number] => [0, 0.59 + y * Math.cos(lean) - z * Math.sin(lean), -0.255 + y * Math.sin(lean) + z * Math.cos(lean)], wrap = 0.55;
  await rest();
  part(4, [0, 0.3, -0.75], 0, (m) => {
    m.add(cushion(0.5, 0.64, 0.03, { round: 0.014, puff: 0, wrap }), s.black, ...back(0.33, -0.055), lean);
    m.add(rim(0.505, 0.645, 0.045, 0.0055, wrap), s.chrome, ...back(0.33, -0.04), lean);
    m.add(box(0.3, 0.018, 0.018, 0.008), s.chrome, ...back(0.56, -0.115), lean);
    for (const x of [-0.13, 0.13]) m.add(cyl(0.007, 0.05, 14), s.chrome, x, back(0.56, -0.09)[1], back(0.56, -0.09)[2], Math.PI / 2 + lean);
    for (const x of [-0.17, 0.17]) m.add(box(0.045, 0.24, 0.02, 0.006), s.satin, x, back(0.02, -0.06)[1], back(0.02, -0.06)[2] + wrap * x * x, lean);
  });
  await rest();
  part(5.5, [0, 0.42, -0.28], 0, (m) => {
    m.add(cushion(0.495, 0.63, 0.095, { round: 0.042, channels: 6, puff: 0.026, wrap, groove: 0.02 }), s.leather, ...back(0.33, 0.012), lean);
    m.add(rim(0.5, 0.634, 0.05, 0.0042, wrap), s.leather, ...back(0.33, 0.004), lean);
    for (const x of [-1, 1]) m.add(cushion(0.07, 0.5, 0.075, { round: 0.034, puff: 0.01 }), s.leather, x * 0.226, back(0.3, 0.062)[1], back(0.3, 0.062)[2] + 0.02, lean, x * -0.35);
  });
  await rest();
  const headrest = part(7.5, [0, 0.8, -0.25], 0, (m) => {
    for (const x of [-0.05, 0.05]) m.add(box(0.016, 0.24, 0.007, 0.003), s.chrome, x, back(0.7, -0.03)[1], back(0.7, -0.03)[2], lean);
    m.add(box(0.15, 0.035, 0.03, 0.01), s.chrome, ...back(0.665, -0.03), lean).add(cyl(0.013, 0.03, 20), s.black, 0.09, back(0.665, -0.03)[1], back(0.665, -0.03)[2], 0, 0, Math.PI / 2);
    m.add(cushion(0.27, 0.135, 0.075, { round: 0.036, channels: 2, puff: 0.022, wrap: 0.9 }), s.leather, ...back(0.81, 0.012), lean).add(rim(0.272, 0.137, 0.045, 0.0036, 0.9), s.leather, ...back(0.81, 0.004), lean);
  });
  for (const x of [-1, 1]) {
    await rest();
    part(6, [x * 0.5, 0.24, 0.05], x * 0.3, (m) => {
      m.add(armLoop(), steel, x * 0.3, 0, 0);
      m.add(cushion(0.36, 0.2, 0.034, { round: 0.015, puff: 0.006 }), s.leather, x * 0.292, 0.6, 0.0, 0, (x * Math.PI) / 2).add(rim(0.362, 0.202, 0.02, 0.003), s.chrome, x * 0.292, 0.6, 0, 0, Math.PI / 2);
      for (const z of [-0.13, 0.13]) m.add(cyl(0.009, 0.08, 14), s.chrome, x * 0.262, 0.45, z, 0, 0, Math.PI / 2);
    });
    part(6.8, [x * 0.68, 0.44, 0.1], x * 0.5, (m) => m.add(cushion(0.066, 0.37, 0.05, { round: 0.024, puff: 0.012 }), s.leather, x * 0.3, 0.795, -0.01, -Math.PI / 2).add(box(0.05, 0.008, 0.33, 0.003), s.black, x * 0.3, 0.772, -0.01));
  }
  await rest();
  part(3.6, [0, 0.1, 0.5], 0, (m) => m.add(cushion(0.4, 0.27, 0.05, { round: 0.022, channels: 3, puff: 0.012, groove: 0.01 }), s.leather, 0, 0.355, 0.325, 0.32).add(rim(0.402, 0.272, 0.035, 0.0045), s.chrome, 0, 0.352, 0.312, 0.32));
  await rest();
  part(2.6, [0, -0.02, 0.8], 0, (m) => {
    for (const x of [-0.165, 0.165]) m.add(tube([v(x, 0.415, 0.16), v(x, 0.385, 0.29), v(x, 0.24, 0.43), v(x, 0.16, 0.53), v(x, 0.15, 0.68)], 0.0105), s.chrome);
    m.add(box(0.4, 0.016, 0.19, 0.007), s.satin, 0, 0.165, 0.6, -0.1).add(rim(0.405, 0.195, 0.02, 0.0065), s.chrome, 0, 0.165, 0.6, Math.PI / 2 - 0.1);
    for (let i = 0; i < 9; i++) m.add(box(0.36, 0.007, 0.009, 0.003), s.rubber, 0, 0.176 + (i - 4) * 0.0019, 0.6 + (i - 4) * 0.019, -0.1);
  });

  const spin = new T.Vector3(0, 1, 0);
  return {
    group, headrest,
    explode: (amount) => {
      for (const { node, away, turn, order } of parts) {
        // Pieces leave from the top down, and come back from the floor up.
        const wait = clamp((8 - order) * 0.035), t = smooth(amount, wait, wait + 0.7);
        node.position.copy(away).multiplyScalar(t);
        node.quaternion.setFromAxisAngle(spin, turn * t);
      }
    },
  };
}
