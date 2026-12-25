import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { randomFrom } from './random';

export const v = (x: number, y: number, z: number): T.Vector3 => new T.Vector3(x, y, z);
export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const span = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
export const smooth = (x: number, a: number, b: number): number => { const t = span(x, a, b); return t * t * (3 - 2 * t); };

/** Lets the page draw, and answer a tap, between two slow steps. */
export const breath = (): Promise<void> => new Promise((done) => { setTimeout(done); });
let rested = 0;
/** Takes a breath when the page has been held up for longer than half a frame. Cheap enough to call between any two steps. */
export async function rest(): Promise<void> {
  if (performance.now() - rested < 8) return;
  await breath();
  rested = performance.now();
}

/** Small bevels get fewer slices. Nobody can count them, and the shop has hundreds of boxes. */
export function box(w: number, h: number, d: number, r = 0.01): T.BufferGeometry {
  // The shop repeats the same few boxes for every station, so each is worked out once. Model.add() copies what it is given.
  const key = `${w} ${h} ${d} ${r}`, known = boxes.get(key);
  if (known) return known;
  const made = r > 0 ? new RoundedBoxGeometry(w, h, d, r > 0.015 ? 3 : r > 0.008 ? 2 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new T.BoxGeometry(w, h, d);
  boxes.set(key, made);
  return made;
}
const boxes = new Map<string, T.BufferGeometry>();
export const cyl = (r: number, h: number, seg = 32, top = r): T.BufferGeometry => new T.CylinderGeometry(top, r, h, seg);
export const ball = (r: number, seg = 24): T.BufferGeometry => new T.SphereGeometry(r, seg, Math.ceil(seg * 0.7));
export const lathe = (points: ReadonlyArray<readonly [number, number]>, seg = 48): T.BufferGeometry =>
  new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), seg);
export const tube = (points: T.Vector3[], r: number, seg = 40, closed = false): T.BufferGeometry =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points, closed, 'centripetal'), seg, r, 12, closed);
export const plate = (shape: T.Shape, depth: number, bevel = 0): T.BufferGeometry =>
  new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -depth / 2);

export const mat = (color: string, roughness = 0.6, metalness = 0, more: T.MeshStandardMaterialParameters = {}): T.MeshStandardMaterial =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
/** A lamp: bright enough to pass the bloom threshold. */
export const lamp = (color: string, power = 2): T.MeshBasicMaterial => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) });

/** Collects shapes and merges them into one mesh per material, to keep draw calls low. */
export class Model {
  readonly group = new T.Group();
  private readonly parts = new Map<T.Material, T.BufferGeometry[]>();
  private readonly m = new T.Matrix4();

  add(geo: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(this.m.compose(v(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), v(1, 1, 1)));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    const list = this.parts.get(material);
    if (list) list.push(g); else this.parts.set(material, [g]);
    return this;
  }
  rod(a: T.Vector3, b: T.Vector3, r: number, material: T.Material, seg = 16): this {
    const d = b.clone().sub(a), g = new T.CylinderGeometry(r, r, d.length(), seg).applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0, 1, 0), d.normalize()));
    const c = a.clone().add(b).multiplyScalar(0.5);
    return this.add(g, material, c.x, c.y, c.z);
  }
  build(cast = true, receive = true): T.Group {
    for (const [material, list] of this.parts) {
      const mesh = new T.Mesh(mergeGeometries(list), material);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      this.group.add(mesh);
    }
    this.parts.clear();
    return this.group;
  }
}

/** The same thing with its parts welded together, for what never moves apart. */
export function still(source: T.Object3D): T.Group {
  const m = new Model(), away = new T.Matrix4();
  source.updateMatrixWorld(true);
  away.copy(source.matrixWorld).invert();
  source.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    if (part instanceof T.InstancedMesh || Array.isArray(part.material)) throw new Error('Only plain meshes can be welded');
    m.add((part.geometry as T.BufferGeometry).clone().applyMatrix4(new T.Matrix4().multiplyMatrices(away, part.matrixWorld)), part.material);
  });
  return m.build();
}

/** Many copies of one shape. `place` runs once per copy. */
export function many(geo: T.BufferGeometry, material: T.Material, count: number, place: (dummy: T.Object3D, i: number) => T.ColorRepresentation | void, cast = false): T.InstancedMesh {
  const mesh = new T.InstancedMesh(geo, material, count), dummy = new T.Object3D(), color = new T.Color();
  for (let i = 0; i < count; i++) {
    dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    const tint = place(dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    // White changes nothing, but it lets copies with and without a tint share one program.
    mesh.setColorAt(i, color.set(tint ?? '#fff'));
  }
  mesh.castShadow = cast; mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function drawing(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser has no 2D canvas');
  draw(g);
  const texture = new T.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Tileable grey noise made of soft blobs: pores, leather grain, stone. */
export function grain(size: number, dots: number, radius: readonly [number, number], seed: number, dark = true): T.CanvasTexture {
  const rnd = randomFrom(seed);
  const t = drawing(size, size, (g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < dots; i++) {
      const x = rnd() * size, y = rnd() * size, r = lerp(radius[0], radius[1], rnd() ** 2);
      const c = dark && rnd() < 0.7 ? '0,0,0' : '255,255,255', a = 0.08 + rnd() * 0.22;
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        if (x + dx < -r || x + dx > size + r || y + dy < -r || y + dy > size + r) continue;
        const f = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        f.addColorStop(0, `rgba(${c},${a})`); f.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = f; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }, false);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

/** What the metal and leather reflect: a dark room with warm strips of light. */
export function roomLight(renderer: T.WebGLRenderer): T.Texture {
  const scene = new T.Scene(), pmrem = new T.PMREMGenerator(renderer);
  scene.background = new T.Color('#0b0806');
  const strip = (color: string, power: number, w: number, h: number, x: number, y: number, z: number): void => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) strip('#ffb765', 9, 0.35, 5, s * 6, 0.5, -5 + i * 3.4);
    strip('#ffd9a8', 3.5, 5, 0.6, s * 3, 5.6, 1);
  }
  strip('#fff1dc', 6, 2.2, 2.2, 0, 7, 0);
  strip('#6d8fd0', 1.6, 7, 4, 0, 2.4, 9);
  strip('#3a2413', 0.9, 14, 14, 0, -5, 0);
  const texture = pmrem.fromScene(scene, 0.015).texture;
  pmrem.dispose();
  return texture;
}
