import * as T from 'three';
import { Model, ball, box, clamp, cyl, drawing, lathe, many, mat, rest, v } from './kit';
import { randomFrom } from './random';
import { neon } from './sign';
import { MIRROR_AT, cushion, glass, strips, type Surfaces } from './surfaces';

/** One unit is a metre. The street is z > 0 and the shop runs back to z = -DEPTH. */
export const DEPTH = 10, HALF = 3.4, HEIGHT = 3.05;
export const STATIONS = MIRROR_AT;
export const HERO = 1;
export const chairAt = (i: number): T.Vector3 => v(-1.95, 0, STATIONS[i] ?? 0);
export const MIRROR_X = -HALF + 0.03;
const DOOR = -0.8, LEAF = 0.78, HEAD = 2.16, TOP = 2.7;

/** One strap-shaped leaf that bends under its own weight. */
function leaf(): T.BufferGeometry {
  const g = new T.PlaneGeometry(1, 1, 14, 2).translate(0.5, 0, 0), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i), side = p.getY(i) * 2, wide = 0.034 * Math.sin(Math.min(1, t * 1.02 + 0.08) * Math.PI) ** 0.6;
    p.setXYZ(i, t * 0.62, t * 0.55 - t * t * 0.42 + Math.abs(side) * wide * 0.4, side * wide);
  }
  g.computeVertexNormals();
  return g;
}

/** Simple framed prints: haircut outlines in the shop's colours. */
const prints = [0, 1, 2].map((n) => (): T.CanvasTexture => drawing(320, 460, (g) => {
  g.fillStyle = n === 1 ? '#b06a24' : '#e9dfcf'; g.fillRect(0, 0, 320, 460);
  g.fillStyle = '#16100c';
  g.beginPath(); g.moveTo(96, 214); g.quadraticCurveTo(84, 96, 176, 88); g.quadraticCurveTo(262, 84, 246, 196); g.quadraticCurveTo(232, 150, 206, 150 - n * 12); g.quadraticCurveTo(140, 160, 116, 150); g.quadraticCurveTo(112, 190, 112, 232); g.fill();
  g.beginPath(); g.moveTo(112, 246); g.quadraticCurveTo(118, 352, 176, 356); g.quadraticCurveTo(232, 352, 242, 246); g.quadraticCurveTo(226, 286 + n * 10, 178, 282); g.quadraticCurveTo(128, 286, 112, 246); g.fill();
  g.fillRect(96, 400, 128, 4);
}));

export interface Shop {
  readonly street: T.Group;
  readonly room: T.Group;
  /** Openings on the left wall that the mirror pass fills. */
  readonly mirrors: T.BufferGeometry;
  update: (tau: number, door: number) => void;
}

export async function buildShop(s: Surfaces, mergePlanes: (g: T.BufferGeometry[]) => T.BufferGeometry): Promise<Shop> {
  const street = new T.Group(), room = new T.Group(), rnd = randomFrom(12);
  const f = new Model(), glassy = glass('#ffffff', 0.12);
  const tag = drawing(128, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#1b130d'; g.fillRect(40, 14, 48, 5); g.fillRect(48, 26, 32, 3); g.fillRect(48, 34, 32, 3); g.fillRect(34, 48, 60, 2); });

  // Ribbed black front, as on the real shop.
  const ribs = Math.floor(9.4 / 0.062);
  street.add(many(new T.BoxGeometry(0.036, 2.9, 0.05), s.rib, ribs, (o, i) => { o.position.set(-5.4 + i * 0.062, TOP + 1.5, 0.025); }));
  f.add(box(9.6, 3, 0.2, 0), s.dark, -0.7, TOP + 1.5, -0.1);
  // Canopy with slats and three lights.
  f.add(box(9.4, 0.16, 1, 0.01), s.dark, -0.7, TOP + 0.09, 0.45);
  street.add(many(new T.BoxGeometry(9.3, 0.03, 0.03), s.rib, 15, (o, i) => { o.position.set(-0.7, TOP - 0.01, 0.02 + i * 0.062); }));
  for (const x of [-2.5, DOOR, 1]) f.add(box(0.34, 0.02, 0.12, 0.01), s.bulb, x, TOP - 0.035, 0.45);
  await rest();
  // Steel frame, doors and glass.
  const bar = (x: number, y: number, w: number, h: number, d = 0.09): void => { f.add(box(w, h, d, 0.006), s.steel, x, y, 0); };
  for (const x of [-3.35, DOOR - LEAF - 0.05, DOOR + LEAF + 0.05, 2.6]) bar(x, TOP / 2, 0.09, TOP);
  bar(-0.37, HEAD + 0.03, 5.95, 0.09); bar(-0.37, 0.05, 5.95, 0.1, 0.12); bar(-0.37, TOP - 0.03, 5.95, 0.08);
  bar(-2.5, 0.42, 1.65, 0.05); bar(1.35, 0.42, 2.45, 0.05);
  for (const [x, w] of [[-2.5, 1.6], [1.33, 2.4]] as const) {
    const pane = new T.Mesh(new T.PlaneGeometry(w, HEAD), glass('#ffe9cf', 0.05)); pane.position.set(x, HEAD / 2, 0); street.add(pane);
  }
  const above = new T.Mesh(new T.PlaneGeometry(5.8, TOP - HEAD), glass('#ffe9cf', 0.05)); above.position.set(-0.37, (TOP + HEAD) / 2, 0); street.add(above);
  const leaves = [-1, 1].map((side) => {
    const hinge = new T.Group(), m = new Model(), x = (side * -LEAF) / 2;
    for (const e of [-1, 1]) m.add(box(0.07, HEAD - 0.02, 0.05, 0.006), s.steel, x + (e * (LEAF - 0.08)) / 2, HEAD / 2, 0);
    for (const y of [0.14, HEAD - 0.05]) m.add(box(LEAF - 0.02, 0.09, 0.05, 0.006), s.steel, x, y, 0);
    m.add(cyl(0.014, 0.9, 16), s.brass, side * (-LEAF + 0.1), 1.1, 0.075).add(cyl(0.014, 0.9, 16), s.brass, side * (-LEAF + 0.1), 1.1, -0.075);
    hinge.add(m.build());
    const pane = new T.Mesh(new T.PlaneGeometry(LEAF - 0.1, HEAD - 0.2), glass('#ffe9cf', 0.05)); pane.position.set(x, HEAD / 2, 0); hinge.add(pane);
    hinge.position.set(DOOR + side * LEAF, 0, 0);
    street.add(hinge);
    return { hinge, side };
  });
  // Stone columns and dark neighbours.
  for (const [x, w] of [[3.05, 0.8], [-3.85, 0.9]] as const) for (let i = 0; i < 5; i++) f.add(box(w, 0.53, 0.42, 0.015), s.stone, x, 0.27 + i * 0.54, 0.02);
  f.add(box(6, 6, 0.4, 0), s.dark, 6.5, 3, -0.2).add(box(6, 6, 0.4, 0), s.dark, -7.4, 3, -0.2);

  await rest();
  // Barber pole.
  const pole = new T.Group(), p = new Model();
  const cap = [[0, 0], [0.13, 0], [0.15, 0.03], [0.13, 0.06], [0.1, 0.08], [0.105, 0.12], [0.06, 0.17], [0.025, 0.19], [0.03, 0.22], [0, 0.25]] as const;
  p.add(lathe(cap), s.brass, 0, 0.36, 0).add(lathe(cap), s.brass, 0, -0.36, 0, Math.PI);
  p.add(ball(0.115), s.bulb, 0, -0.62, 0).add(lathe([[0, 0], [0.05, 0], [0.06, 0.03], [0.02, 0.07], [0, 0.12]]), s.brass, 0, -0.73, 0, Math.PI);
  p.add(box(0.05, 0.05, 0.3, 0.01), s.brass, 0, 0.42, -0.16).add(box(0.05, 0.05, 0.3, 0.01), s.brass, 0, -0.42, -0.16);
  pole.add(p.build());
  const stripes = drawing(256, 256, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    for (const [k, c] of [[0, '#c4122b'], [128, '#1c4fc4']] as const) for (const w of [-256, 0, 256]) {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, k + w); g.lineTo(256, k + w + 256); g.lineTo(256, k + w + 320); g.lineTo(0, k + w + 64); g.fill();
    }
  });
  stripes.wrapS = stripes.wrapT = T.RepeatWrapping;
  const drum = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.72, 40, 1, true), new T.MeshBasicMaterial({ map: stripes, color: new T.Color(1.15, 1.12, 1.05) }));
  const tubeGlass = new T.Mesh(new T.CylinderGeometry(0.108, 0.108, 0.72, 40, 1, true), glass('#ffffff', 0.1));
  pole.add(drum, tubeGlass);
  pole.position.set(3.05, 3.15, 0.52);
  street.add(pole, f.build(false));
  await rest();
  const row = neon(1.75, 'row');
  await rest();
  row.position.set(-0.75, TOP + 1.42, 0.05);
  street.add(row);

  // Inside. Ribbed walls, a coffered ceiling with hidden light, and a skirting where the walls meet the floor.
  const r = new Model(), L = DEPTH;
  r.add(box(0.2, HEIGHT, L, 0), s.dark, HALF + 0.1, HEIGHT / 2, -L / 2).add(box(HALF * 2, HEIGHT, 0.2, 0), s.dark, 0, HEIGHT / 2, -L - 0.1);
  r.add(box(HALF * 2 + 0.4, 0.12, L, 0), s.ceiling, 0, HEIGHT + 0.06, -L / 2);
  room.add(many(new T.BoxGeometry(0.044, HEIGHT, 0.04), s.rib, Math.floor(L / 0.07), (o, i) => { o.position.set(HALF - 0.022, HEIGHT / 2, -0.05 - i * 0.07); }));
  room.add(many(new T.BoxGeometry(0.04, HEIGHT, 0.044), s.rib, Math.floor((HALF * 2) / 0.07), (o, i) => { o.position.set(-HALF + 0.03 + i * 0.07, HEIGHT / 2, -L + 0.022); }));
  for (const x of [-1, 1]) r.add(box(0.95, 0.16, L, 0.01), s.dark, x * (HALF - 0.475), HEIGHT - 0.08, -L / 2).add(box(0.03, 0.014, L - 1.2, 0.004), s.strip, x * 2.36, HEIGHT - 0.115, -L / 2).add(box(0.07, 0.03, L, 0.005), s.rib, x * 2.42, HEIGHT - 0.17, -L / 2);
  for (const z of [-0.45, -3.4, -6.6, -L + 0.45]) r.add(box(HALF * 2 - 1.9, 0.16, 0.34, 0.01), s.dark, 0, HEIGHT - 0.08, z);
  for (const z of [-1.9, -5, -8]) {
    // One panel per bay, with a slim edge and an air grille.
    r.add(box(3.2, 0.03, 2, 0.008), s.ceiling, 0, HEIGHT - 0.015, z).add(box(3.3, 0.02, 0.02, 0.004), s.brass, 0, HEIGHT - 0.03, z + 1.02).add(box(3.3, 0.02, 0.02, 0.004), s.brass, 0, HEIGHT - 0.03, z - 1.02);
    for (let i = 0; i < 9; i++) r.add(box(0.9, 0.012, 0.012, 0.003), s.steel, 0, HEIGHT - 0.035, z + 0.72 - i * 0.022);
  }
  for (const x of [-2.9, 2.9]) for (let i = 0; i < 5; i++) r.add(cyl(0.045, 0.012, 28), s.bulb, x, HEIGHT - 0.163, -1 - i * 2).add(new T.TorusGeometry(0.052, 0.008, 10, 32), s.brass, x, HEIGHT - 0.163, -1 - i * 2, Math.PI / 2);
  r.add(box(0.03, 0.11, L, 0.005), s.black, HALF - 0.055, 0.055, -L / 2).add(box(HALF * 2, 0.11, 0.03, 0.005), s.black, 0, 0.055, -L + 0.06);

  await rest();
  // Left wall with an opening for each mirror.
  const mw = 1.06, mh = 1.42, my = 1.64, planes: T.BufferGeometry[] = [];
  r.add(box(0.12, my - mh / 2, L, 0), s.dark, -HALF - 0.03, (my - mh / 2) / 2, -L / 2);
  r.add(box(0.12, HEIGHT - my - mh / 2, L, 0), s.dark, -HALF - 0.03, (HEIGHT + my + mh / 2) / 2, -L / 2);
  let edge = 0;
  const top = my + mh / 2;
  room.add(many(new T.BoxGeometry(0.04, HEIGHT - top, 0.044), s.rib, Math.floor(L / 0.07), (o, i) => { o.position.set(-HALF + 0.045, (HEIGHT + top) / 2, -0.04 - i * 0.07); }));
  for (const z of [...STATIONS, -L - mw / 2]) {
    const near = Math.min(edge, 0), w = near - (z + mw / 2);
    if (w > 0.01) {
      r.add(box(0.12, mh, w, 0), s.dark, -HALF - 0.03, my, near - w / 2);
      room.add(many(new T.BoxGeometry(0.04, mh, 0.044), s.rib, Math.floor(w / 0.07), (o, i) => { o.position.set(-HALF + 0.045, my, near - 0.035 - i * 0.07); }));
    }
    edge = z - mw / 2;
  }
  const deskTop = 0.87, jar = lathe([[0, 0], [0.042, 0], [0.045, 0.008], [0.045, 0.17], [0.04, 0.172], [0.04, 0.012], [0, 0.012]], 36);
  for (const z of STATIONS) {
    await rest();
    planes.push(new T.PlaneGeometry(mw, mh).translate(-z, my, 0));
    // Mirror frame, then a light strip in its own channel on each side.
    for (const e of [-1, 1]) {
      r.add(box(0.05, mh + 0.06, 0.02, 0.004), s.steel, -HALF + 0.05, my, z + e * (mw / 2 + 0.008)).add(box(0.018, mh + 0.04, 0.026, 0.005), s.strip, -HALF + 0.082, my, z + e * (mw / 2 + 0.07)).add(box(0.05, mh + 0.06, 0.008, 0.002), s.brass, -HALF + 0.06, my, z + e * (mw / 2 + 0.092));
      r.add(box(0.05, 0.02, mw + 0.03, 0.004), s.steel, -HALF + 0.05, my + e * (mh / 2 + 0.008), z);
    }
    // Marble desk, walnut drawers with a shadow gap, brass pulls.
    r.add(box(0.46, 0.035, 1.62, 0.006), s.counter, -HALF + 0.24, deskTop - 0.018, z).add(box(0.018, 0.05, 1.62, 0.004), s.counter, -HALF + 0.03, deskTop + 0.024, z);
    r.add(box(0.36, 0.4, 1.52, 0.004), s.black, -HALF + 0.2, 0.62, z).add(box(0.2, 0.3, 1.3, 0.004), s.black, -HALF + 0.14, 0.25, z);
    for (let k = -1; k < 2; k++) for (const y of [0.535, 0.73]) r.add(box(0.022, 0.18, 0.49, 0.003), s.drawer, -HALF + 0.39, y, z + k * 0.504).add(box(0.012, 0.01, 0.2, 0.004), s.brass, -HALF + 0.415, y + 0.055, z + k * 0.504);
    r.add(box(0.008, 0.008, 1.4, 0.002), s.strip, -HALF + 0.3, 0.405, z);
    // What a working station has on it.
    const X = -HALF + 0.2;
    for (let k = 0; k < 4; k++) r.add(box(0.2 - k * 0.004, 0.03, 0.27, 0.014), s.towel, X + 0.02, deskTop + 0.017 + k * 0.031, z - 0.6);
    r.add(jar, glassy, X, deskTop, z - 0.33).add(cyl(0.039, 0.115, 32), s.blue, X, deskTop + 0.072, z - 0.33).add(lathe([[0, 0.03], [0.012, 0.03], [0.014, 0.012], [0.046, 0.01], [0.048, 0], [0, 0]], 32), s.chrome, X, deskTop + 0.175, z - 0.33);
    r.add(box(0.026, 0.15, 0.004, 0.001), s.black, X + 0.01, deskTop + 0.1, z - 0.322, 0, 0.3, 0.12).add(box(0.02, 0.16, 0.003, 0.001), s.chrome, X - 0.012, deskTop + 0.1, z - 0.335, 0, 0.8, -0.1);
    r.add(box(0.15, 0.03, 0.2, 0.01), s.black, X + 0.02, deskTop + 0.016, z - 0.1);
    for (const e of [-1, 1]) r.add(box(0.045, 0.15, 0.038, 0.018), s.black, X + 0.02, deskTop + 0.1, z - 0.1 + e * 0.045, 0, 0, 0.1).add(box(0.042, 0.022, 0.03, 0.004), s.chrome, X + 0.012, deskTop + 0.185, z - 0.1 + e * 0.045, 0, 0, 0.1);
    // Hair dryer on its hook under the desk.
    r.add(cyl(0.038, 0.17, 28, 0.03), s.black, -HALF + 0.44, 0.66, z + 0.79, Math.PI / 2 - 0.2).add(box(0.028, 0.13, 0.034, 0.012), s.black, -HALF + 0.44, 0.585, z + 0.83, 0.25).add(new T.TorusGeometry(0.036, 0.004, 8, 28), s.brass, -HALF + 0.44, 0.678, z + 0.707, -0.2);
    r.add(box(0.012, 0.075, 0.12, 0.003), s.steel, -HALF + 0.045, deskTop + 0.1, z + 0.36).add(cyl(0.011, 0.004, 16), s.black, -HALF + 0.052, deskTop + 0.1, z + 0.335, 0, 0, Math.PI / 2).add(cyl(0.011, 0.004, 16), s.black, -HALF + 0.052, deskTop + 0.1, z + 0.385, 0, 0, Math.PI / 2);
  }
  await rest();
  // Black dome pendants with a pale inside, as on the photo.
  const dome = lathe([[0.012, 0.21], [0.03, 0.2], [0.034, 0.15], [0.05, 0.135], [0.1, 0.105], [0.145, 0.05], [0.158, 0], [0.163, -0.004], [0.158, -0.006], [0.152, 0], [0.138, 0.046], [0.095, 0.095], [0.03, 0.125]], 56);
  const domeSteel = mat('#101012', 0.3, 0.1, { side: T.DoubleSide });
  for (const x of [-0.55, 1.35]) for (let i = 0; i < 4; i++) {
    const z = -1.5 - i * 2.3;
    r.add(dome, domeSteel, x, 2.16, z).add(cyl(0.004, HEIGHT - 2.36, 6), s.steel, x, (HEIGHT + 2.36) / 2, z).add(ball(0.042, 20), s.bulb, x, 2.185, z).add(cyl(0.05, 0.02, 24), s.steel, x, HEIGHT - 0.04, z);
  }
  // Right side: leather bench, lit shelves, framed prints and wall lights.
  const seat = cushion(0.62, 0.6, 0.15, { round: 0.05, puff: 0.03 }), support = cushion(0.61, 0.46, 0.13, { round: 0.05, channels: 4, across: true, puff: 0.022 });
  for (const z of [-2.35, -7.65]) {
    await rest();
    for (let k = -1; k < 2; k++) {
      r.add(seat, s.leather, HALF - 0.42, 0.4, z + k * 0.63, -Math.PI / 2, 0, Math.PI / 2);
      r.add(support, s.leather, HALF - 0.19, 0.7, z + k * 0.63, -0, -Math.PI / 2, 0);
    }
    r.add(box(0.62, 0.05, 1.96, 0.01), s.wood, HALF - 0.4, 0.3, z);
    for (const e of [-0.88, 0.88]) r.add(box(0.5, 0.012, 0.035, 0.004), s.brass, HALF - 0.4, 0.02, z + e).add(box(0.012, 0.28, 0.035, 0.004), s.brass, HALF - 0.64, 0.15, z + e).add(box(0.012, 0.28, 0.035, 0.004), s.brass, HALF - 0.17, 0.15, z + e);
    for (const y of [1.45, 1.86, 2.27]) r.add(box(0.24, 0.032, 1.9, 0.004), s.wood, HALF - 0.165, y, z).add(box(0.01, 0.01, 1.84, 0.002), s.strip, HALF - 0.06, y - 0.022, z);
  }
  await rest();
  prints.forEach((paint, i) => {
    const z = -4.25 - i * 0.75;
    r.add(box(0.03, 0.78, 0.56, 0.006), s.black, HALF - 0.06, 1.62, z).add(new T.PlaneGeometry(0.5, 0.72), strips(mat('#fff', 0.35, 0, { map: paint() })), HALF - 0.044, 1.62, z, 0, -Math.PI / 2);
  });
  const sconce = (x: number, z: number, ry: number): void => {
    const nx = Math.sin(ry), nz = Math.cos(ry);
    r.add(box(0.07, 0.22, 0.02, 0.008), s.brass, x + nx * 0.012, 1.78, z + nz * 0.012, 0, ry).add(cyl(0.008, 0.09, 12), s.brass, x + nx * 0.06, 1.76, z + nz * 0.06, Math.PI / 2 * nz, 0, Math.PI / 2 * nx);
    r.add(cyl(0.03, 0.03, 24), s.brass, x + nx * 0.1, 1.77, z + nz * 0.1).add(cyl(0.012, 0.09, 16), s.bulb, x + nx * 0.1, 1.84, z + nz * 0.1).add(cyl(0.042, 0.19, 32), glassy, x + nx * 0.1, 1.87, z + nz * 0.1);
  };
  sconce(HALF - 0.045, -3.75, -Math.PI / 2); sconce(HALF - 0.045, -6.25, -Math.PI / 2); sconce(-2.2, -L + 0.045, 0); sconce(2.75, -L + 0.045, 0);
  await rest();
  // Reception desk under the name.
  r.add(box(2.1, 0.045, 0.62, 0.006), s.counter, 0.55, 1.06, -L + 1.15).add(box(2, 1.03, 0.5, 0.01), s.black, 0.55, 0.52, -L + 1.13).add(box(1.96, 0.01, 0.01, 0.002), s.strip, 0.55, 1.02, -L + 1.4);
  for (let i = 0; i < 29; i++) r.add(box(0.045, 0.94, 0.025, 0.004), s.wood, -0.41 + i * 0.0685, 0.53, -L + 1.39);
  r.add(box(0.36, 0.24, 0.012, 0.004), s.black, 0.95, 1.24, -L + 1.05, -0.2).add(box(0.12, 0.01, 0.12, 0.003), s.steel, 0.95, 1.09, -L + 1.05);
  await rest();
  // Barber's trolley, a plant by the window and the door mat.
  const tx = -2.95, tz = -5.05;
  for (const [x, z] of [[-0.17, -0.15], [0.17, -0.15], [-0.17, 0.15], [0.17, 0.15]] as const) r.add(cyl(0.009, 0.74, 14), s.chrome, tx + x, 0.45, tz + z).add(ball(0.027, 16), s.rubber, tx + x, 0.035, tz + z);
  for (const y of [0.22, 0.5, 0.78]) r.add(box(0.38, 0.02, 0.34, 0.006), s.black, tx, y, tz).add(box(0.38, 0.04, 0.008, 0.003), s.chrome, tx, y + 0.02, tz + 0.168).add(box(0.38, 0.04, 0.008, 0.003), s.chrome, tx, y + 0.02, tz - 0.168);
  r.add(cyl(0.17, 0.4, 40, 0.2), s.black, 2.75, 0.2, -0.62).add(cyl(0.185, 0.02, 32), s.rubber, 2.75, 0.385, -0.62);
  r.add(box(1.5, 0.012, 0.85, 0.004), s.rubber, DOOR, 0.007, -0.62);
  room.add(many(leaf(), s.leaf, 46, (o, i) => {
    const a = i * 2.4, up = 0.25 + rnd() * 0.75;
    o.position.set(2.75 + Math.cos(a) * 0.05, 0.4, -0.62 + Math.sin(a) * 0.05); o.rotation.set(0, -a, 0); o.rotateZ(up * 1.25 - 0.1); o.scale.setScalar(0.7 + rnd() * 0.55);
  }, true));
  await rest();
  room.add(r.build());
  await rest();
  const mark = neon(0.95, 'name'); mark.position.set(0.55, 1.95, -L + 0.07); room.add(mark);

  await rest();
  // Bottles and jars, each with its label.
  const bottle = lathe([[0, 0], [0.03, 0], [0.034, 0.006], [0.034, 0.11], [0.03, 0.128], [0.014, 0.142], [0.013, 0.158], [0.017, 0.16], [0.017, 0.19], [0.015, 0.192], [0, 0.192]], 28);
  const label = new T.CylinderGeometry(0.0346, 0.0346, 0.062, 28, 1, true).translate(0, 0.056, 0);
  const spots: Array<readonly [number, number, number, number, number]> = [];
  const put = (x: number, y: number, z: number): void => { spots.push([x, y, z, 0.85 + rnd() * 0.4, 0.85 + rnd() * 0.45]); };
  for (const z of STATIONS) for (let i = 0; i < 6; i++) put(-HALF + 0.13 + (i % 2) * 0.075, deskTop, z + 0.2 + i * 0.09);
  for (const z of [-2.35, -7.65]) for (const y of [1.466, 1.876, 2.286]) for (let i = 0; i < 17; i++) if (rnd() > 0.2) put(HALF - 0.17 + rnd() * 0.02, y, z - 0.84 + i * 0.105);
  const place = (o: T.Object3D, i: number): void => { const at = spots[i]; if (at) { o.position.set(at[0], at[1], at[2]); o.scale.set(at[3], at[4], at[3]); o.rotation.y = i * 1.7; } };
  const tints = ['#4a2008', '#0f0c0b', '#6d3a10', '#e6dfd3', '#241008', '#25331d'];
  room.add(many(bottle, strips(mat('#fff', 0.09, 0, { map: s.plain })), spots.length, (o, i) => { place(o, i); return tints[(i * 7 + Math.floor(i / 3)) % 6]; }, true));
  room.add(many(label, strips(mat('#fff', 0.7, 0, { map: tag })), spots.length, (o, i) => { place(o, i); return i % 3 ? '#efe4d2' : '#c98f45'; }));

  return {
    street, room, mirrors: mergePlanes(planes),
    update: (tau, door) => {
      stripes.offset.set(tau * 0.05, tau * 0.22);
      for (const { hinge, side } of leaves) hinge.rotation.y = side * clamp(door) * 1.45;
    },
  };
}
