import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { STATIONS } from './shop';
import { LED_GLSL, LED_UNIFORMS } from './surfaces';

const VERTEX = /* glsl */ `
uniform mat4 textureMatrix; varying vec4 vUvw; varying vec3 vWorld;
void main(){ vUvw = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const uniforms = (): Record<string, T.IUniform<unknown>> => ({
  color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
  uTime: { value: 0 }, uMode: { value: 0 }, uNested: { value: 0 }, uWarm: { value: 1 }, ...LED_UNIFORMS,
});

/** One reflection never draws the inside of another: while one is busy the others show their base colour. */
let busy = false;
export interface Hooks { readonly before: () => void; readonly after: () => void }
class Mirror extends Reflector {
  on = true;
  constructor(geometry: T.BufferGeometry, fragmentShader: string, size: number, hooks: Hooks) {
    super(geometry, { textureWidth: size, textureHeight: size, clipBias: 0.001, multisample: 2, shader: { name: 'Mirror', uniforms: uniforms(), vertexShader: VERTEX, fragmentShader } });
    const draw = this.onBeforeRender;
    this.onBeforeRender = (...args) => {
      this.set('uNested', busy || !this.on ? 1 : 0);
      if (busy || !this.on) return;
      busy = true;
      hooks.before();
      // A mirrored camera sees left as right, so an off-centre picture has to be shifted the other way.
      const lens = args[2].projectionMatrix.elements, shift = lens[8] ?? 0;
      lens[8] = -shift;
      try { draw.apply(this, args); } finally { lens[8] = shift; hooks.after(); busy = false; }
    };
  }
  set(name: string, value: number): void {
    const u = (this.material as T.ShaderMaterial).uniforms[name];
    if (u) { u.value = value; (this.material as T.ShaderMaterial).uniformsNeedUpdate = true; }
  }
}
export type { Mirror };

export function buildWallMirrors(geometry: T.BufferGeometry, x: number, size: number, hooks: Hooks): Mirror {
  const m = new Mirror(geometry, /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uNested; varying vec4 vUvw; varying vec3 vWorld;
    void main(){ vec3 c = uNested > .5 ? vec3(.03, .022, .016) : texture2DProj(tDiffuse, vUvw).rgb * vec3(.86, .84, .82); gl_FragColor = vec4(c, 1.); }`, size, hooks);
  m.rotation.y = Math.PI / 2; m.position.x = x;
  return m;
}

/** The floor: wet asphalt outside, dark polished tile inside, black glass under the two dark sets. */
export function buildGround(size: number, hooks: Hooks): Mirror {
  const m = new Mirror(new T.PlaneGeometry(40, 40), /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uMode, uNested, uWarm; varying vec4 vUvw; varying vec3 vWorld;
    float hash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
    ${LED_GLSL}
    /** Rings from drops: a new one per cell each second of film time. */
    vec2 rings(vec2 p, float t){
      vec2 sum = vec2(0.);
      for (int k = 0; k < 2; k++) {
        vec2 q = p * (k == 0 ? 3.1 : 4.7) + float(k) * 7.3, cell = floor(q);
        float n = hash(cell + float(k) * 3.7), clock = t * .9 + n * 9., age = fract(clock), id = floor(clock);
        vec2 at = .5 + .3 * (vec2(hash(cell + id), hash(cell + id + 5.1)) - .5) , d = fract(q) - at; float r = length(d);
        float wave = sin((r - age * .42) * 70.) * smoothstep(.05, .0, abs(r - age * .42)) * (1. - age) * step(r, .48);
        sum += d / max(r, .01) * wave;
      }
      return sum;
    }
    vec3 mirror(vec2 off){ vec4 u = vUvw; u.xy += off * u.w; return texture2DProj(tDiffuse, u).rgb; }
    void main(){
      vec3 eye = cameraPosition - vWorld; float far = length(eye), facing = clamp(eye.y / far, 0., 1.);
      float fres = .04 + .96 * pow(1. - facing, 5.);
      vec2 p = vWorld.xz; vec3 base; vec2 bump = vec2(0.); float blur, shine;
      if (uMode > .5) { base = vec3(.006, .0055, .005); blur = .0035; shine = .42 * smoothstep(5.5, .5, length(p)); }
      else if (p.y > -.02) {
        float fine = noise(p * 38.) * .6 + noise(p * 90.) * .4, wide = noise(p * .75 + 3.) * .65 + noise(p * 2.1) * .35;
        float walk = 1. - step(1.35, p.y), puddle = smoothstep(.42, .62, wide) * (1. - walk * .45);
        float joint = walk * (1. - smoothstep(.0, .012, abs(fract(p.x / .8) - .5) * .8 - .388));
        float kerb = smoothstep(.03, .0, abs(p.y - 1.38));
        base = mix(vec3(.011, .011, .013), vec3(.024, .021, .019), walk) * (.55 + .9 * fine) * (1. - .55 * puddle) * (1. - .6 * kerb);
        base += vec3(1., .55, .22) * .035 * uWarm * exp(-p.y * .42) * exp(-pow((p.x + .6) * .28, 2.)) * (.5 + fine);
        bump = rings(p, uTime) * .022 * (.35 + puddle) + (vec2(noise(p * 30.), noise(p * 30. + 9.)) - .5) * mix(.05, .004, puddle);
        blur = mix(.022, .0025, puddle); shine = mix(.34, .95, puddle);
      } else {
        vec2 t = abs(fract(p / .6) - .5) * .6; float line = smoothstep(.2965, .2985, max(t.x, t.y));
        vec2 slab = floor(p / .6), q = p + hash(slab) * 9.; float warp = noise(q * 1.6) * 1.1 + noise(q * 7.) * .28 + noise(q * 19.) * .10;
        float vein = pow(max(0., 1. - abs(noise(q * 1.7 + warp) * 2. - 1.)), 34.) + .35 * pow(max(0., 1. - abs(noise(q * 4.1 + warp * 1.4) * 2. - 1.)), 18.), cloud = noise(q * 1.3 + 4.);
        base = mix(vec3(.030, .025, .021) * (.6 + .8 * cloud) + vec3(.12, .098, .075) * vein * smoothstep(.35, .75, cloud), vec3(.010), line);
        base *= .12 + .9 * ledLight(vWorld, vec3(0., 1., 0.)) + vec3(1., .78, .52) * .16;
        float dark = 0.;
        ${STATIONS.map((z) => `dark = max(dark, exp(-dot((p - vec2(-1.95, ${z.toFixed(1)})) * 2.1, (p - vec2(-1.95, ${z.toFixed(1)})) * 2.1)));`).join('\n        ')}
        base *= 1. - .85 * dark; blur = .0022 + .002 * cloud; shine = (.62 - .4 * line) * (1. - .35 * dark);
      }
      vec3 seen = vec3(.012, .009, .007);
      if (uNested < .5) {
        seen = vec3(0.); float all = 0.;
        for (int i = 0; i < 9; i++) { float k = (float(i) - 4.) / 4., w = 1. - .7 * abs(k); seen += min(mirror(bump + vec2(sin(float(i) * 2.4) * .35, k) * blur * (1. + 2. / far)), vec3(4.)) * w; all += w; }
        seen /= all;
      }
      vec3 c = base + seen * shine * mix(.32, 1., fres);
      gl_FragColor = vec4(c * smoothstep(19., 9., length(vWorld.xz - vec2(0., uMode > .5 ? 0. : 1.))), 1.);
    }`, size, hooks);
  m.rotation.x = -Math.PI / 2;
  return m;
}
