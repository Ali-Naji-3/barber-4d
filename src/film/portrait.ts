import * as T from 'three';
import { randomFrom } from './random';

const BYTES = 10, ASPECT = 840 / 830, HIGH = 2.5;

/** The barber's portrait, drawn with strokes of hair that rise from the floor. */
export function buildPortrait(data: ArrayBuffer): { mesh: T.Mesh; count: number; update: (amount: number, time: number) => void } {
  if (data.byteLength % BYTES) throw new Error(`portrait.bin has ${data.byteLength} bytes, which is not a whole number of strokes`);
  const count = data.byteLength / BYTES, view = new DataView(data), rnd = randomFrom(5);
  const home = new Float32Array(count * 4), look = new Float32Array(count * 4), tint = new Uint8Array(count * 4), rest = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const o = i * BYTES, x = view.getUint16(o, true) / 65535, y = view.getUint16(o + 2, true) / 65535, packed = view.getUint8(o + 9), person = packed > 127;
    const px = (x - 0.5) * HIGH * ASPECT, py = (0.5 - y) * HIGH;
    home.set([px, py, person ? i * 1.2e-6 : -0.22, i / count], i * 4);
    look.set([-(view.getUint8(o + 4) / 255) * Math.PI, (view.getUint8(o + 5) / 255) * 48 * (HIGH / 830), ((packed & 127) / 127) * (person && (packed & 127) > 70 ? 10 : 8) * (HIGH / 830), person ? 1 : 0], i * 4);
    tint.set([view.getUint8(o + 6), view.getUint8(o + 7), view.getUint8(o + 8), 255], i * 4);
    // The clothes are drawn first and the face last.
    const face = Math.exp(-(px ** 2 + (py - 0.25) ** 2) * 3.2), a = rnd() * Math.PI * 2, r = 0.25 + 1.9 * rnd() ** 0.7;
    rest.set([Math.cos(a) * r, Math.sin(a) * r * 0.75 + 0.5, (person ? 0.06 + face * 0.44 : 0.22) + rnd() * 0.2, rnd()], i * 4);
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('home', new T.InstancedBufferAttribute(home, 4)); g.setAttribute('look', new T.InstancedBufferAttribute(look, 4));
  g.setAttribute('tint', new T.InstancedBufferAttribute(tint, 4, true)); g.setAttribute('rest', new T.InstancedBufferAttribute(rest, 4));
  g.instanceCount = count;
  const uAmount = { value: 0 }, uTime = { value: 0 };
  const mesh = new T.Mesh(g, new T.ShaderMaterial({
    side: T.DoubleSide, depthWrite: false, transparent: true, uniforms: { uAmount, uTime },
    vertexShader: /* glsl */ `
      attribute vec4 home, look, tint, rest; uniform float uAmount, uTime; varying vec4 vColor; varying vec2 vAt;
      void main(){
        float t = clamp((uAmount * 1.02 - rest.z) / .3, 0., 1.), k = t * t * (3. - 2. * t), up = 1. - pow(1. - k, 2.);
        vec3 floor3 = vec3(rest.x, -1.24 + rest.w * .02, rest.y);
        float turn = (1. - k) * (2.4 + rest.w * 3.) + uTime * .1 * (1. - k);
        vec3 p = mix(floor3, home.xyz, k); p.y = mix(floor3.y, home.y, up) + sin(k * 3.14159) * .25 * rest.w;
        float r = sin(k * 3.14159) * (.35 + .5 * rest.w); p.x += cos(turn * 2. + home.w * 40.) * r; p.z += sin(turn * 2. + home.w * 40.) * r + sin(k * 3.14159) * .3;
        float a = look.x + (1. - k) * (rest.w * 12. + uTime * .3); vec2 dir = vec2(cos(a), sin(a)), nor = vec2(-dir.y, dir.x);
        float len = mix(.055 + .05 * rest.w, look.y, k) * .5, wide = mix(.0035, look.z * 1.3, smoothstep(.55, 1., k)) * .5;
        vec2 q = dir * position.x * len + nor * (position.y * wide + (1. - k) * (1. - position.x * position.x) * .01);
        // On the floor the strands lie flat.
        vec3 flat3 = vec3(q.x, 0., q.y), up3 = vec3(q, 0.);
        p += mix(flat3, up3, smoothstep(0., .25, k));
        vec3 light = pow(tint.rgb, vec3(2.2)), hair = vec3(.16, .09, .045) * (.4 + rest.w);
        vColor = vec4(mix(hair, light * .74, smoothstep(.55, 1., k)), 1.); vAt = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vColor; varying vec2 vAt;
      void main(){ if (abs(vAt.y) > 1.02 - pow(abs(vAt.x), 6.)) discard; gl_FragColor = vec4(vColor.rgb * (.94 + .08 * vAt.y), 1.); }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, count, update: (amount, time) => { uAmount.value = amount; uTime.value = time; } };
}
