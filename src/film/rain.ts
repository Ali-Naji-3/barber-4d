import * as T from 'three';
import { randomFrom } from './random';

/** Rain as a function of time. When time stops, each streak shrinks to a hanging drop. */
export function buildRain(count: number): { mesh: T.Mesh; update: (time: number, rate: number) => void } {
  const rnd = randomFrom(31), g = new T.InstancedBufferGeometry(), at = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) at.set([-7 + rnd() * 13, rnd() * 6.5, 1.02 + 10.5 * rnd() ** 1.4, rnd()], i * 4);
  g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('at', new T.InstancedBufferAttribute(at, 4));
  g.instanceCount = count;
  const uTime = { value: 0 }, uRate = { value: 0 };
  const mesh = new T.Mesh(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime, uRate },
    vertexShader: /* glsl */ `
      attribute vec4 at; uniform float uTime, uRate; varying vec2 vUv; varying vec3 vTint; varying float vLong;
      void main(){
        float len = .017 + .42 * uRate * (.7 + .6 * at.w), wide = mix(.0058, .0021, clamp(uRate * 3., 0., 1.));
        vec3 p = at.xyz; p.y = mod(at.y - uTime * (6. + 2.5 * at.w), 6.5) - .1;
        vec3 view = normalize(cameraPosition - p), side = normalize(cross(vec3(0., 1., 0.), view));
        float near = distance(cameraPosition, p);
        p += side * position.x * wide * (.6 + .16 * near) + vec3(0., position.y * len, 0.);
        vUv = position.xy; vLong = clamp(uRate * 5., 0., 1.);
        float glow = exp(-at.z * .28) * exp(-pow((at.x + .7) * .28, 2.));
        vTint = (vec3(.30, .36, .46) * .28 + vec3(1.5, .82, .34) * glow) * smoothstep(.5, 1.6, near);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vTint; varying float vLong;
      void main(){
        float across = 1. - abs(vUv.x), streak = across * smoothstep(0., .1, vUv.y) * smoothstep(1., .3, vUv.y) * .55;
        vec2 d = vec2(vUv.x, vUv.y * 2. - 1.); float r = length(d), drop = smoothstep(1., .6, r) * (.25 + 1.5 * smoothstep(.45, .0, length(d - vec2(-.25, .35))) + .8 * smoothstep(.6, .95, r));
        gl_FragColor = vec4(vTint * mix(drop * 1.6, streak, vLong), 1.);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, update: (time, rate) => { uTime.value = time; uRate.value = Math.min(1, Math.abs(rate)); } };
}
