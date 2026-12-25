import * as T from 'three';
import { drawing, grain, lamp, mat, rest } from './kit';
import { randomFrom } from './random';

/** Every LED line in the shop, from a to b. The materials are lit by these as real strips, not as points. */
export const MIRROR_AT = [-1.9, -4, -6.1, -8.2] as const;
export const LEDS: ReadonlyArray<readonly [readonly [number, number, number], readonly [number, number, number], number]> = [
  ...MIRROR_AT.flatMap((z) => [-0.6, 0.6].map((d) => [[-3.31, 0.9, z + d], [-3.31, 2.36, z + d], 1] as const)),
  ...[-1.1, -3.6, -6.4, -8.9].map((z) => [[3.27, 0.95, z], [3.27, 2.75, z], 0.7] as const),
  [[-2.35, 2.93, -0.6], [-2.35, 2.93, -9.4], 1.5], [[2.35, 2.93, -0.6], [2.35, 2.93, -9.4], 1.5],
];
/**
 * The strips as uniforms. Written into the shader as constants, Windows unrolls the loop in every material,
 * which is slow to build. It can't unroll a loop when it doesn't know where that ends.
 */
export const LED_UNIFORMS = {
  uLedCount: { value: LEDS.length },
  uLedFrom: { value: LEDS.map(([a, , power]) => new T.Vector4(...a, power)) },
  uLedTo: { value: LEDS.map(([, b]) => new T.Vector3(...b)) },
};
/** Diffuse light from the strips at a point. Good to look at rather than exact: nearest point plus the angle the strip covers. */
export const LED_GLSL = /* glsl */ `
uniform int uLedCount; uniform vec4 uLedFrom[${LEDS.length}]; uniform vec3 uLedTo[${LEDS.length}];
vec3 ledLight(vec3 p, vec3 n){
  if (p.y < -5. || p.z > 3.) return vec3(0.);
  float sum = 0.;
  for (int i = 0; i < uLedCount; i++) {
    vec3 A = uLedFrom[i].xyz, ab = uLedTo[i] - A; float len = length(ab); vec3 dir = ab / len; float t = dot(p - A, dir);
    vec3 to = A + dir * clamp(t, 0., len) - p; float d = max(length(to), .035), off = max(length(p - A - dir * t), .035);
    sum += uLedFrom[i].w * max(dot(n, to / d), 0.) * (atan((len - t) / off) + atan(t / off)) / (off * 3.2 + d * d * .55);
  }
  return vec3(1., .63, .30) * sum * .46;
}`;

/** Adds the strips' light to a standard material. */
export function strips<M extends T.MeshStandardMaterial>(m: M): M {
  const before = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, LED_UNIFORMS);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLedAt;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ledAt = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          ledAt = instanceMatrix * ledAt;
        #endif
        vLedAt = (modelMatrix * ledAt).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLedAt;\n${LED_GLSL}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += ledLight(vLedAt, inverseTransformDirection(normal, viewMatrix)) * material.diffuseColor;`);
  };
  m.customProgramCacheKey = () => `strips-${before.toString().length}`;
  return m;
}

const streaks = (seed: number, base: string, dark: string, lines: number): T.CanvasTexture => {
  const rnd = randomFrom(seed);
  const t = drawing(256, 1024, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 1024);
    for (let i = 0; i < lines; i++) {
      const x = rnd() * 256, sway = rnd() * 14, w = 0.4 + rnd() ** 3 * 5;
      g.strokeStyle = dark; g.globalAlpha = 0.06 + rnd() * 0.24; g.lineWidth = w; g.beginPath();
      for (let y = -20; y <= 1044; y += 40) g.lineTo(x + Math.sin(y * 0.006 + i) * sway + Math.sin(y * 0.021 + i * 3) * 2, y);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
};
const marble = (seed: number, base: string, vein: string): T.CanvasTexture => {
  const rnd = randomFrom(seed);
  return drawing(1024, 512, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 90; i++) { const x = rnd() * 1024, y = rnd() * 512, r = 40 + rnd() * 160, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, vein); f.addColorStop(1, 'transparent'); g.globalAlpha = 0.05; g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.strokeStyle = vein; g.lineCap = 'round';
    const crack = (x: number, y: number, a: number, w: number, depth: number): void => {
      for (let i = 0; i < 60 && w > 0.15; i++) {
        const nx = x + Math.cos(a) * 11, ny = y + Math.sin(a) * 11; g.globalAlpha = 0.2 + rnd() * 0.45; g.lineWidth = w * (0.6 + rnd()); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny; a += (rnd() - 0.5) * 0.75; w *= 0.975;
        if (depth > 0 && rnd() < 0.07) crack(x, y, a + (rnd() - 0.5) * 1.8, w * 0.5, depth - 1);
      }
    };
    for (let i = 0; i < 13; i++) crack(rnd() * 1024, rnd() * 512, 0.6 + rnd() * 0.7, 0.8 + rnd() * 2.2, 2);
  });
};

/**
 * Every material in the shop, made once. A phone spends most of its start building shaders, and each mix of features
 * is another one: so the big materials come in two kinds, with a picture or with a relief, and not in ten.
 */
export async function surfaces() {
  const stone = grain(256, 1800, [1, 9], 9); await rest();
  const brushed = grain(128, 900, [1, 2], 2); await rest();
  const hide = grain(512, 9000, [2, 5], 5); await rest();
  const plaster = grain(256, 1200, [1, 5], 14); await rest();
  const plain = drawing(1, 1, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); });
  hide.repeat.set(3, 3); stone.repeat.set(1.5, 1.5); brushed.repeat.set(1, 14);
  const ribWood = streaks(3, '#8c8078', '#2a211c', 160), walnut = streaks(8, '#7a4a2a', '#2a1409', 240); await rest();
  const veins = marble(21, '#141211', '#b9a88f'); await rest();
  const s = {
    rib: strips(mat('#3a302a', 0.48, 0, { map: ribWood })),
    dark: strips(mat('#1b1815', 0.62, 0, { bumpMap: plaster, bumpScale: 0.6 })),
    ceiling: strips(mat('#4a3f36', 0.9, 0, { map: plain })),
    steel: strips(mat('#17171a', 0.34, 0.6, { map: plain })),
    stone: strips(mat('#54463a', 0.9, 0, { bumpMap: stone, bumpScale: 2.5 })),
    counter: strips(mat('#ffffff', 0.13, 0, { map: veins })),
    drawer: strips(mat('#6d5c4e', 0.42, 0, { map: walnut })),
    wood: strips(mat('#ffffff', 0.45, 0, { map: walnut })),
    chrome: mat('#dcdee1', 0.07, 1),
    satin: strips(mat('#a9adb3', 0.32, 1, { bumpMap: brushed, bumpScale: 0.12 })),
    brass: mat('#c98f45', 0.24, 1),
    copper: mat('#d0703c', 0.3, 1),
    leather: strips(mat('#2d1e16', 0.43, 0, { bumpMap: hide, bumpScale: 1.6 })),
    seam: mat('#8a6236', 0.7),
    black: strips(mat('#101012', 0.3, 0.1, { map: plain })),
    rubber: mat('#0b0b0b', 0.85),
    towel: strips(mat('#e9e2d8', 1, 0, { bumpMap: plaster, bumpScale: 3 })),
    ceramic: strips(mat('#f1ede6', 0.12, 0, { map: plain })),
    blue: mat('#0a4fb0', 0.05, 0, { transparent: true, opacity: 0.8, emissive: '#06306b', emissiveIntensity: 0.25, side: T.DoubleSide, forceSinglePass: true }),
    leaf: strips(mat('#2c4a22', 0.55, 0, { side: T.DoubleSide })),
    strip: lamp('#ffb872', 1.55),
    bulb: lamp('#ffe6c4', 2.4),
    /** For what has its own picture or its own tint. */
    plain,
  };
  return s;
}
export type Surfaces = Awaited<ReturnType<typeof surfaces>>;

/** Glass that catches light without hiding what is behind it. */
export const glass = (color = '#ffffff', opacity = 0.08): T.MeshStandardMaterial =>
  mat(color, 0.03, 0, { transparent: true, opacity, envMapIntensity: 1.6, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });

interface Padding { readonly round?: number; readonly channels?: number; readonly across?: boolean; readonly puff?: number; readonly wrap?: number; readonly groove?: number }
/** An upholstered cushion: rounded, filled, stitched into channels and, if asked, curved around the sitter. The padded face is +z. */
export function cushion(w: number, h: number, d: number, { round = 0.03, channels = 0, across = false, puff = 0.012, wrap = 0, groove = 0.014 }: Padding = {}): T.BufferGeometry {
  const nx = across && channels ? channels * 8 : 20, ny = !across && channels ? channels * 8 : 20, g = new T.BoxGeometry(w, h, d, nx, ny, 6), p = g.getAttribute('position');
  const q = new T.Vector3(), c = new T.Vector3(), r = Math.min(round, w / 2, h / 2, d / 2);
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    const ux = (q.x / w) * 2, uy = (q.y / h) * 2, front = Math.max(0, (q.z / d) * 2);
    c.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, q.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, q.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, q.z)));
    q.sub(c); if (q.lengthSq() > 0) q.setLength(Math.min(r, q.length() * 1.0001 > r ? r : q.length())); q.add(c);
    const edge = (1 - ux ** 6) * (1 - uy ** 6);
    if (channels) {
      const at = ((across ? ux : uy) + 1) / 2 * channels, near = Math.abs(at - Math.round(at)), inner = Math.round(at) > 0 && Math.round(at) < channels ? 1 : 0;
      q.z += front * edge * (puff * Math.sqrt(Math.max(0, 1 - (1 - 2 * near) ** 2)) - inner * groove * Math.exp(-((near / 0.05) ** 2)));
      // The stitching pulls the leather into small folds.
      q.z += front * edge * 0.0014 * Math.sin((across ? q.y : q.x) * 150 + Math.round(at) * 2.1) * Math.exp(-near * 9);
    } else q.z += front * edge * puff;
    q.z += wrap * q.x * q.x;
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.computeVertexNormals();
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 3.2 + p.getZ(i) * 2, p.getY(i) * 3.2 + p.getZ(i) * 1.3);
  return g;
}
