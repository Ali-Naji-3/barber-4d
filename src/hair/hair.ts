import * as T from 'three';
import { FRESH, HAIR_GLSL, type Style } from './model';
import type { HeadMesh } from './head';
import { randomFrom } from '../film/random';

export type HairUniforms = Record<'uCut' | 'uFade' | 'uTop' | 'uSides' | 'uBeard' | 'uDays' | 'uWidth' | 'uSleek' | 'uCurl' | 'uSide' | 'uFront', T.IUniform<number>> & Record<'uHair', T.IUniform<T.Color>>;
export const hairUniforms = (): HairUniforms => ({
  uCut: { value: 0 }, uFade: { value: FRESH.fade }, uTop: { value: FRESH.top }, uSides: { value: FRESH.sides }, uBeard: { value: FRESH.beard }, uDays: { value: 0 },
  uSleek: { value: 0 }, uCurl: { value: 0 }, uSide: { value: 0 }, uFront: { value: 0 }, uWidth: { value: 1 }, uHair: { value: new T.Color('#120b08') },
});
/** Moves the hair towards a style. k is the share of the way to go, so 1 gets there at once. */
export function applyStyle(u: HairUniforms, s: Style, k: number): void {
  const go = (to: T.IUniform<number>, value: number): void => { to.value += (value - to.value) * k; };
  go(u.uFade, s.fade); go(u.uTop, s.top); go(u.uSides, s.sides); go(u.uBeard, s.beard); u.uDays.value = s.days;
  go(u.uSleek, s.texture === 'sleek' ? 1 : 0); go(u.uCurl, s.texture === 'curly' ? 1 : 0);
  go(u.uSide, s.comb === 'side' ? 1 : 0); go(u.uFront, s.comb === 'front' ? 1 : 0);
}

export interface Lights {
  readonly dir: T.IUniform<T.Vector3[]>;
  readonly color: T.IUniform<T.Color[]>;
  readonly ambient: T.IUniform<T.Color>;
}

const enum Zone { Scalp = 1, Height = 2, Beard = 3, Brow = 4 }

interface Roots { root: Float32Array; normal: Float32Array; seed: Float32Array; clump: Float32Array; count: number }

/** Picks root points on the head, denser where the zone is stronger. */
/** Calls `rest` every so often, so the page can draw in between. */
export async function plantRoots(head: HeadMesh, wanted: Readonly<Record<'scalp' | 'beard' | 'brow' | 'lash', number>>, rest: () => Promise<void>): Promise<Roots> {
  const SOME = 2500;
  const rnd = randomFrom(77), { geometry, zones } = head;
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), index = geometry.getIndex();
  if (!index) throw new Error('The head mesh has no index');
  const count = wanted.scalp + wanted.beard + wanted.brow + wanted.lash, triangles = index.count / 3;
  const out: Roots = { root: new Float32Array(count * 3), normal: new Float32Array(count * 3), seed: new Float32Array(count * 4), clump: new Float32Array(count * 3), count };
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), e = new T.Vector3();
  let at = 0;
  const jobs = [[wanted.scalp, Zone.Scalp, 0], [wanted.beard, Zone.Beard, 1], [wanted.brow, Zone.Brow, 2]] as const;
  for (const [many, zone, kind] of jobs) {
    const sum = new Float64Array(triangles);
    let total = 0;
    for (let t = 0; t < triangles; t++) {
      const i = index.getX(t * 3), j = index.getX(t * 3 + 1), k = index.getX(t * 3 + 2);
      const w = ((zones[i * 6 + zone] ?? 0) + (zones[j * 6 + zone] ?? 0) + (zones[k * 6 + zone] ?? 0)) / 765;
      if (w > 0.12) {
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, j); c.fromBufferAttribute(p, k);
        total += w * e.crossVectors(b.sub(a), c.sub(a)).length();
      }
      sum[t] = total;
    }
    const first = at, centres: number[] = [], grid = new Map<string, number[]>(), cell = kind === 0 ? 0.13 : 0.07;
    const key = (x: number, y: number, z: number): string => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    for (let q = 0; q < many; q++, at++) {
      if (q % SOME === SOME - 1) await rest();
      let lo = 0, w = [1, 0, 0];
      // Try again where the zone is weak, which softens the edge of the hairline.
      for (let tries = 0; tries < 6; tries++) {
        const goal = rnd() * total;
        lo = 0;
        for (let hi = triangles - 1; lo < hi; ) { const mid = (lo + hi) >> 1; if ((sum[mid] ?? 0) < goal) lo = mid + 1; else hi = mid; }
        const r = Math.sqrt(rnd()), s = rnd();
        w = [1 - r, r * (1 - s), r * s];
        const at3 = lo * 3, here = w.reduce((all, k, i) => all + k * (zones[index.getX(at3 + i) * 6 + zone] ?? 0), 0) / 255;
        if (here > 0.3 && here > rnd() * 0.9) break;
      }
      let h = 0;
      for (let v = 0; v < 3; v++) {
        const i = index.getX(lo * 3 + v), k = w[v] ?? 0;
        h += ((zones[i * 6 + Zone.Height] ?? 0) / 255) * k;
        for (let x = 0; x < 3; x++) {
          out.root[at * 3 + x] = (out.root[at * 3 + x] ?? 0) + p.getComponent(i, x) * k;
          out.normal[at * 3 + x] = (out.normal[at * 3 + x] ?? 0) + n.getComponent(i, x) * k;
        }
      }
      out.seed.set([rnd(), kind, h, rnd()], at * 4);
      if (q % (kind === 0 ? 34 : 16) === 0) centres.push(at);
    }
    // Hairs lean on their neighbours: each one follows the nearest lock.
    for (const i of centres) {
      const k = key(out.root[i * 3] ?? 0, out.root[i * 3 + 1] ?? 0, out.root[i * 3 + 2] ?? 0);
      const list = grid.get(k); if (list) list.push(i); else grid.set(k, [i]);
    }
    for (let i = first; i < at; i++) {
      if (i % SOME === SOME - 1) await rest();
      const x = out.root[i * 3] ?? 0, y = out.root[i * 3 + 1] ?? 0, z = out.root[i * 3 + 2] ?? 0;
      let best = i, near = Infinity;
      for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) {
        for (const j of grid.get(key(x + dx * cell, y + dy * cell, z + dz * cell)) ?? []) {
          const d = (x - (out.root[j * 3] ?? 0)) ** 2 + (y - (out.root[j * 3 + 1] ?? 0)) ** 2 + (z - (out.root[j * 3 + 2] ?? 0)) ** 2;
          if (d < near) { near = d; best = j; }
        }
      }
      for (let k = 0; k < 3; k++) out.clump[i * 3 + k] = out.root[best * 3 + k] ?? 0;
    }
  }
  // Lashes follow the line where the closed lids meet.
  const lid = new T.CatmullRomCurve3([[0.18, 8.146, 1.446], [0.23, 8.138, 1.465], [0.3, 8.128, 1.475], [0.37, 8.136, 1.457], [0.44, 8.157, 1.378]].map(([x, y, z]) => new T.Vector3(x, y, z)));
  for (let i = 0; i < wanted.lash; i++, at++) {
    const side = i % 2 ? 1 : -1, t = rnd();
    lid.getPoint(t, a);
    out.root.set([a.x * side, a.y, a.z], at * 3); out.clump.set([a.x * side, a.y, a.z], at * 3);
    out.normal.set([side * (t - 0.35) * 0.9, -0.42, 0.9], at * 3); out.seed.set([rnd(), 3, 0, rnd()], at * 4);
  }
  // Mixed order, so that drawing only part of the list still covers the whole head.
  for (let i = count - 1; i > 0; i--) {
    if (i % (SOME * 4) === 0) await rest();
    const j = Math.floor(rnd() * (i + 1));
    for (const [list, size] of [[out.root, 3], [out.normal, 3], [out.seed, 4], [out.clump, 3]] as const) {
      for (let k = 0; k < size; k++) { const t = list[i * size + k] ?? 0; list[i * size + k] = list[j * size + k] ?? 0; list[j * size + k] = t; }
    }
  }
  return out;
}

const CURVE = /* glsl */ `
${HAIR_GLSL}
uniform float uSleek, uCurl, uSide, uFront;
vec3 flat3(vec3 v, vec3 n){ return normalize(v - n * dot(v, n) + 1e-4); }
/** A point at distance s (dm) along the hair that grows from r. */
vec3 strand(vec3 r, vec3 n, float kind, float h, float L, float s, float cutK, vec3 wild, float top){
  vec3 comb, d0; float sag, turn;
  if (kind > 2.5) return r + normalize(n + wild * .12) * s + vec3(0., 7., 0.) * s * s;
  if (kind > 1.5) { comb = normalize(flat3(vec3(sign(r.x) * 1., .55 - 1.3 * smoothstep(.22, .56, abs(r.x)), 0.), n) + wild * .2); return r + normalize(comb + n * .18) * s; }
  if (kind > .5) { comb = flat3(vec3(r.x * .25, -1., .25), n); d0 = normalize(n * .75 + comb * .8 + wild * .45); return r + d0 * s + vec3(0., -.45, 0.) * s * s; }
  // Uncut hair falls away from the crown. Cut hair is brushed up and back, over a parting, or forward.
  vec3 loose = flat3(r - vec3(.12, 9.27, .28), n);
  vec3 way = mix(vec3(.34, .5, -1.), vec3(r.x > -.30 ? 1. : -1., .30, -.12), uSide); way = mix(way, vec3(.14, .1, 1.), uFront);
  vec3 brushed = flat3(mix(vec3(0., -1., -.5), way, top), n);
  comb = normalize(mix(loose, brushed, cutK) + wild * mix(.34, .20 - .14 * uSleek + .22 * uCurl, cutK));
  // Long hair on top can't stand, so it gives in to its weight.
  float droop = mix(.8 * smoothstep(.18, .5, L), smoothstep(.42, .95, L), top), laid = max(max(uSide, uFront) * .55, uSleek * .4);
  float lift = mix(.42, mix(.62, mix(.45, .95, smoothstep(.7, 1.4, r.z)) * (1. - laid), top), cutK);
  d0 = normalize(n * lift * (1. - .45 * droop * cutK) + comb * .75);
  turn = mix(.42, mix(.2, .36, top), cutK);
  vec3 end = normalize(comb + n * mix(.02, .16 * top * (1. - laid) * (1. - droop), cutK) + vec3(0., -1., 0.) * mix(.95, .12 + 1.05 * droop + .30 * top * max(uSide, uFront), cutK));
  float w = s < turn ? s * s / (2. * turn) : s - turn * .5;
  vec3 p = r + d0 * s + (end - d0) * w;
  // Slight wave.
  float wave = s * mix(.05, .10 * (1. - uSleek), cutK), curl = uCurl * cutK;
  p += (cross(n, comb) * sin(s * 9. + wild.x * 9.) + n * .5 * cos(s * 8. + wild.y * 9.)) * wave;
  // Curls: each lock winds round its own path, and is shorter for it.
  float wind = s * 23. + wild.x * 4., wide = min(s * .5, .085) * curl;
  p = mix(p, r + (p - r) * .74, curl) + (normalize(cross(n, comb)) * sin(wind) + n * (cos(wind) + .5)) * wide;
  // Keep hair outside the skull.
  vec3 q = (p - EC) / ER; float k = length(q), keep = 1.025 + .05 * n1(wild.z + 3.);
  float on = smoothstep(7.75, 8.1, p.y);
  if (k < keep) p = mix(p, EC + ER * q / k * keep, on);
  return p;
}
`;

const LIGHT = /* glsl */ `
uniform vec3 uHair, uAmbient, uLightDir[3], uLightColor[3]; uniform float uSleek;
vec3 hairLight(vec3 t, vec3 n, vec3 view, float shade, float rnd){
  vec3 base = uHair * (.7 + .7 * rnd), sum = uAmbient * base * shade * 2.;
  for (int i = 0; i < 3; i++) {
    vec3 l = uLightDir[i]; float tl = dot(t, l), tv = dot(t, view);
    float sl = sqrt(max(0., 1. - tl * tl)), sv = sqrt(max(0., 1. - tv * tv));
    float face = smoothstep(-.35, .55, dot(n, l));
    float spec = max(0., sl * sv - tl * tv - .06), spec2 = max(0., sl * sv - tl * tv + .10);
    sum += uLightColor[i] * face * shade * (base * sl * .9 + vec3(.075, .062, .05) * pow(spec, 110.) * (.85 + 1.5 * uSleek) + (uHair * 1.3 + .004) * pow(spec2, 14.) * (.4 + rnd));
  }
  return sum;
}
`;

export function buildHair(roots: Roots, segments: number, u: HairUniforms, lights: Lights): T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial> {
  const g = new T.InstancedBufferGeometry(), side: number[] = [], index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    side.push(-1, i / segments, 0, 1, i / segments, 0);
    if (i < segments) { const a = i * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(side, 3));
  g.setIndex(index);
  g.setAttribute('root', new T.InstancedBufferAttribute(roots.root, 3));
  g.setAttribute('grow', new T.InstancedBufferAttribute(roots.normal, 3));
  g.setAttribute('seed', new T.InstancedBufferAttribute(roots.seed, 4));
  g.setAttribute('lock', new T.InstancedBufferAttribute(roots.clump, 3));
  g.instanceCount = roots.count;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...u, uLightDir: lights.dir, uLightColor: lights.color, uAmbient: lights.ambient },
    vertexShader: /* glsl */ `
      ${CURVE}
      uniform float uWidth;
      attribute vec3 root, grow, lock; attribute vec4 seed;
      varying vec3 vT, vN, vView; varying float vShade, vRnd;
      vec3 point(float s, float L, float cutK, float top){
        float kind = seed.y;
        vec3 wild = vec3(n1(seed.x + .1), n1(seed.x + 1.7), n1(seed.w + 2.3)) * 2. - 1.;
        float id = n1(dot(lock, vec3(12.7, 7.3, 3.1)));
        vec3 herd = vec3(n1(id + .4), n1(id + 5.7), n1(id + 9.1)) * 2. - 1.;
        vec3 mine = strand(root, grow, kind, seed.z, L, s, cutK, wild * .55 + herd * .6, top);
        if (kind > .5) return mine;
        vec3 theirs = strand(lock, normalize(grow), kind, seed.z, L, s, cutK, herd, top);
        float pull = clamp(s / .55, 0., 1.);
        return mix(mine, theirs, pull * pull * mix(.62, mix(.60, .86, uCurl) * top, cutK));
      }
      void main(){
        float kind = seed.y, top = topness(root), rnd = seed.x;
        float cutK = smoothstep(-.002, .002, uCut - cutMoment(root, kind, seed.z, seed.w));
        float before = lengthBefore(root, kind) * (.72 + .45 * seed.w), after = lengthAfter(root, kind, seed.z) * mix(1., .70 + .42 * rnd, top);
        float L = mix(before, after, cutK) * .01;
        float s = position.y * L, e = max(.0015, L * .03);
        vec3 p = point(s, L, cutK, top), q = point(s + e, L, cutK, top);
        vec4 wp = modelMatrix * vec4(p, 1.);
        vT = normalize(mat3(modelMatrix) * (q - p)); vN = normalize(mat3(modelMatrix) * normalize(grow + (p - root) * .6));
        vView = normalize(cameraPosition - wp.xyz);
        float wide = (kind > 1.5 ? .0048 : kind > .5 ? .0062 : .0085) * uWidth * (1. - .72 * pow(position.y, 3.)) * (.8 + .4 * rnd);
        wp.xyz += normalize(cross(vT, vView)) * position.x * wide * .5 * length(modelMatrix[0].xyz);
        float depth = clamp(L / .35, 0., 1.);
        vShade = mix(1., mix(.30, 1., pow(position.y, .8)), depth * (kind > .5 ? .5 : 1.)) * (kind > 1.5 ? .55 : 1.);
        vRnd = rnd;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${LIGHT}
      varying vec3 vT, vN, vView; varying float vShade, vRnd;
      void main(){ gl_FragColor = vec4(hairLight(normalize(vT), normalize(vN), normalize(vView), vShade, vRnd), 1.); }`,
  });
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** The cut ends. Each piece leaves the head when the tool reaches it, and falls for as long as time runs. */
export function buildClippings(roots: Roots, every: number, u: HairUniforms, lights: Lights, seconds: number): T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial> {
  const pick: number[] = [];
  for (let i = 0; i < roots.count; i++) if ((roots.seed[i * 4 + 1] ?? 0) < 1.5 && i % every === 0) pick.push(i);
  const take = (from: Float32Array, size: number): T.InstancedBufferAttribute =>
    new T.InstancedBufferAttribute(new Float32Array(pick.flatMap((i) => Array.from(from.subarray(i * size, i * size + size)))), size);
  const g = new T.InstancedBufferGeometry(), side: number[] = [], index: number[] = [];
  for (let i = 0; i <= 4; i++) { side.push(-1, i / 4, 0, 1, i / 4, 0); if (i < 4) { const a = i * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
  g.setAttribute('position', new T.Float32BufferAttribute(side, 3));
  g.setIndex(index);
  g.setAttribute('root', take(roots.root, 3)); g.setAttribute('grow', take(roots.normal, 3)); g.setAttribute('seed', take(roots.seed, 4));
  g.instanceCount = pick.length;
  const mesh = new T.Mesh(g, new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...u, uLightDir: lights.dir, uLightColor: lights.color, uAmbient: lights.ambient, uSeconds: { value: seconds } },
    vertexShader: /* glsl */ `
      ${CURVE}
      uniform float uSeconds, uWidth;
      attribute vec3 root, grow; attribute vec4 seed;
      varying vec3 vT, vN, vView; varying float vShade, vRnd;
      mat3 spin(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1. - c; return mat3(c+a.x*a.x*k, a.y*a.x*k+a.z*s, a.z*a.x*k-a.y*s, a.x*a.y*k-a.z*s, c+a.y*a.y*k, a.z*a.y*k+a.x*s, a.x*a.z*k+a.y*s, a.y*a.z*k-a.x*s, c+a.z*a.z*k); }
      void main(){
        float kind = seed.y, top = topness(root), t0 = cutMoment(root, kind, seed.z, seed.w), age = (uCut - t0) * uSeconds;
        vec3 wild = vec3(n1(seed.x + .1), n1(seed.x + 1.7), n1(seed.w + 2.3)) * 2. - 1.;
        float L = min(kind < .5 && top > .5 ? .30 : .42, max(0., lengthBefore(root, kind) - lengthAfter(root, kind, seed.z)) * .01) * (.55 + .45 * seed.x);
        float keep = lengthAfter(root, kind, seed.z) * .01;
        vec3 from = strand(root, grow, kind, seed.z, 1., keep + L * .5, 0., wild * .6, top);
        // Hair is light: it reaches a gentle top speed at once, and flutters.
        float fall = 5.2 * (age - .28 * (1. - exp(-age / .28))) * (.75 + .5 * seed.w);
        vec3 away = normalize(grow + vec3(0., .25, 0.)) * .55 * (1. - exp(-age * 3.)) + vec3(sin(age * 2.3 + seed.x * 40.), 0., cos(age * 1.9 + seed.w * 40.)) * .10 * age + wild * vec3(.30, .1, .30) * age;
        vec3 centre = from + away - vec3(0., fall, 0.);
        vec3 dir = spin(normalize(wild + .01), age * (2.5 + 5. * seed.w)) * normalize(vec3(wild.x * .6, -1., wild.y * .6));
        float a = (position.y - .5) * L;
        vec3 bend = normalize(cross(dir, wild + vec3(.01, 0., .02)));
        vec3 p = centre + dir * a + bend * (.5 - 2. * a * a / max(L * L, 1e-4) ) * L * .22;
        vec4 wp = modelMatrix * vec4(p, 1.);
        vT = normalize(mat3(modelMatrix) * dir); vN = normalize(mat3(modelMatrix) * bend); vView = normalize(cameraPosition - wp.xyz);
        float show = step(0., age) * step(p.y, 9.9) * step(3., p.y);
        wp.xyz += normalize(cross(vT, vView)) * position.x * .0042 * uWidth * (1. - pow(abs(position.y * 2. - 1.), 4.) * .7) * length(modelMatrix[0].xyz) * show;
        vShade = 1.; vRnd = seed.x;
        gl_Position = show > .5 ? projectionMatrix * viewMatrix * wp : vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `${LIGHT}
      varying vec3 vT, vN, vView; varying float vShade, vRnd;
      void main(){ gl_FragColor = vec4(hairLight(normalize(vT), normalize(vN), normalize(vView), vShade, vRnd) * 1.5, 1.); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Skin that darkens where short hair grows, so a fade reads as a fade and not as bald patches. */
export function skinMaterial(u: HairUniforms, pores: T.Texture): T.MeshPhysicalMaterial {
  const m = new T.MeshPhysicalMaterial({ color: '#b98468', roughness: 0.5, bumpMap: pores, bumpScale: 2.2, sheen: 0.25, sheenColor: new T.Color('#a5563a'), sheenRoughness: 0.5, specularIntensity: 0.6 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 zoneA, zoneB; varying vec4 vA, vB; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = zoneA; vB = zoneB; vP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HAIR_GLSL}\nuniform vec3 uHair; varying vec4 vA, vB; varying vec3 vP;`)
      .replace('#include <color_fragment>', /* glsl */ `
        float flush = exp(-dot(vP - vec3(0., 7.78, 1.72), vP - vec3(0., 7.78, 1.72)) * 9.) + .6 * exp(-dot(vec3(abs(vP.x), vP.yz) - vec3(.48, 7.85, 1.3), vec3(abs(vP.x), vP.yz) - vec3(.48, 7.85, 1.3)) * 9.) + .7 * smoothstep(.76, .86, abs(vP.x)) * step(7.6, vP.y);
        float tone = min(1.15, dot(diffuseColor.rgb, vec3(1.17)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .22, .15) * tone, flush * .28);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50, .17, .14) * tone, vB.y * .62);
        float onHead = lengthAfter(vP, 0., vA.z), cutH = smoothstep(-.004, .004, uCut - cutMoment(vP, 0., vA.z, .5));
        float onChin = lengthAfter(vP, 1., 0.), cutB = smoothstep(-.004, .004, uCut - cutMoment(vP, 1., 0., .5));
        float shadeH = vA.y * mix(.9, .16 + .74 * smoothstep(0., 7., onHead), cutH);
        float shadeB = vA.w * mix(.72, .10 + .5 * smoothstep(0., 7., onChin), cutB);
        diffuseColor.rgb = mix(diffuseColor.rgb, uHair * 1.6 + .012, max(shadeH, shadeB));
        diffuseColor.rgb = mix(diffuseColor.rgb, uHair * 1.2, vB.x * .5);
        diffuseColor.rgb *= mix(vec3(.42, .22, .18), vec3(1.), smoothstep(0., .85, vA.x));`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vA.x; reflectedLight.indirectSpecular *= vA.x * vA.x * (1. - .8 * max(shadeH, shadeB)); reflectedLight.directSpecular *= mix(.25, 1., vA.x) * (1. - .7 * max(shadeH, shadeB));');
  };
  return m;
}
