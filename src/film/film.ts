import * as T from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fetchBytes } from '../bytes';
import headUrl from '../data/head.bin?url';
import portraitUrl from '../data/portrait.bin?url';
import { chairApartAt, clipperApartAt, cutAt, doorAt, portraitAt } from '../story';
import { buildChair } from './chair';
import { Model, box, breath, clamp, lerp, rest, roomLight, smooth, still, v } from './kit';
import { buildPortrait } from './portrait';
import { buildRain } from './rain';
import { type Mirror, buildGround, buildWallMirrors } from './reflections';
import { HERO, MIRROR_X, STATIONS, type Shop, buildShop, chairAt } from './shop';
import { PORTRAIT_Y, TOOLS_Y, shoot } from './shots';
import { type Look, type Sitter, seatSitter } from './sitter';
import { type Surfaces, surfaces } from './surfaces';
import { buildClipper, buildComb, buildRazor, buildScissors } from './tools';

/** Where the picture's centre sits, in pixels, so captions never cover the subject. */
export interface Frame { readonly x: number; readonly y: number }
interface Pointer { readonly x: number; readonly y: number }
export interface Moment { readonly f: number; readonly dt: number; readonly tau: number; readonly rate: number; readonly turn: number }

const FINISH = {
  name: 'Finish',
  uniforms: { tDiffuse: { value: null }, uSeed: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uSeed, uAspect; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
    void main(){
      vec2 c = vUv - .5; float r = dot(c * vec2(min(uAspect, 1.4), 1.), c * vec2(min(uAspect, 1.4), 1.));
      vec2 split = c * r * .006;
      vec3 col = vec3(texture2D(tDiffuse, vUv + split).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - split).b);
      col *= 1. - smoothstep(.12, .75, r) * .55;
      col += (hash(gl_FragCoord.xy * .37 + uSeed) - .5) * .022;
      gl_FragColor = vec4(col, 1.);
    }`,
};

export class Film {
  private readonly renderer: T.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(40, 1, 0.05, 60);
  private readonly key = new T.SpotLight('#fff', 0, 14, 0.6, 0.7, 2);
  private readonly rim = new T.SpotLight('#fff', 0, 14, 0.8, 0.8, 2);
  private readonly points = Array.from({ length: 5 }, () => new T.PointLight('#ffb566', 0, 9, 2));
  private readonly fill = new T.HemisphereLight('#6f7fa8', '#1a0f08', 0.1);
  private readonly shop;
  private readonly chair;
  private readonly rain;
  // These arrive after the film has opened. See loadRest().
  private bench: Bench | null = null;
  private portrait: Portrait | null = null;
  private sitter: Sitter | null = null;
  private look: Look | null = null;
  /** Shots still to be drawn once, out of sight, so their shapes are on the graphics card before anybody gets there. */
  private readonly unseen: number[] = [];
  /** On their way while the shop is being built. */
  private readonly files = Promise.all([fetchBytes(headUrl), fetchBytes(portraitUrl)]);
  private readonly ground: Mirror;
  private readonly wall: Mirror;
  private readonly eye = v(0, 0, 0);
  private readonly aim = v(0, 0, 0);
  private readonly studioEnv: T.Texture;
  private shopEnv: T.Texture;
  private slowFrames = 0;
  private quality = 1;
  /** Film time and turn of the chair that the shadows were last drawn for. */
  private shadowsAt = { f: -1, turn: 0 };

  private constructor(private readonly canvas: HTMLCanvasElement, renderer: T.WebGLRenderer, private readonly surfaces: Surfaces, parts: Stage, private readonly small: boolean) {
    this.renderer = renderer;
    this.shop = parts.shop; this.chair = parts.chair; this.rain = parts.rain;
    this.studioEnv = this.scene.environment = roomLight(renderer);
    this.scene.background = new T.Color('#050404');
    const { scene } = this;

    this.key.castShadow = true;
    this.key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.012; this.key.shadow.camera.near = 0.4; this.key.shadow.radius = 5;
    scene.add(this.key, this.key.target, this.rim, this.rim.target, this.fill, ...this.points);

    // Reflections skip what would only cost time there.
    const floorHooks = { before: () => { this.rain.mesh.visible = false; this.sitter?.thin(true); }, after: () => { this.rain.mesh.visible = this.shop.street.visible; this.sitter?.thin(false); } };
    this.ground = buildGround(small ? 512 : 1024, floorHooks);
    this.wall = buildWallMirrors(this.shop.mirrors, MIRROR_X, small ? 640 : 1280, floorHooks);

    const hero = this.chair.group;
    hero.position.copy(chairAt(HERO));
    scene.add(this.shop.street, this.shop.room, this.rain.mesh, this.ground, this.wall, hero, ...parts.others);

    this.composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.26, 0.55, 1);
    this.finish = new ShaderPass(FINISH);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.finish);
    this.shopEnv = this.studioEnv;
    this.resize();
  }

  /** Photographs the finished room once, so chrome, leather and marble reflect the shop they stand in. */
  private photographRoom(): T.Texture {
    const { scene, renderer, shop, chair, ground, wall, rain } = this, hidden = [chair.group, rain.mesh, ground, wall];
    shop.room.visible = shop.street.visible = true;
    for (const o of hidden) o.visible = false;
    this.light(2, true, false, false);
    this.renderer.shadowMap.needsUpdate = true;
    const pmrem = new T.PMREMGenerator(renderer), texture = pmrem.fromScene(scene, 0, 0.05, 30, { size: 256, position: v(-1.2, 1.25, -3.6) }).texture;
    pmrem.dispose();
    for (const o of hidden) o.visible = true;
    return texture;
  }

  /** Builds the shop and nothing else, which is all the first three chapters need. */
  static async open(canvas: HTMLCanvasElement): Promise<Film> {
    const small = Math.min(screen.width, screen.height) < 700 || (navigator.hardwareConcurrency || 4) < 4;
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    // Asking whether each program built well holds the page up every time, so only ask while working on them.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    await breath();
    const s = await surfaces(), chairs = await setChairs(s), shop = await buildShop(s, (list) => mergeGeometries(list));
    await breath();
    const film = new Film(canvas, renderer, s, { ...chairs, shop, rain: buildRain(small ? 1500 : 3200) }, small);
    await film.compile(film.scene);
    film.shopEnv = film.photographRoom();
    await film.drawn();
    await film.matchDevice();
    return film;
  }

  /** Brings in the rest while the visitor is already watching: the tools, the portrait and the man in the chair. */
  async loadRest(): Promise<void> {
    const { surfaces: s, small, scene } = this;
    // Taking it slowly keeps the page smooth: one piece of work, then a frame. The first picture goes before all of it.
    await frame();
    this.unseen.push(1.4);
    const bench = layBench(s);
    await this.compile(bench.group);
    scene.add(bench.group); this.bench = bench; this.unseen.push(3.5);

    const [head, strokes] = await this.files;
    await frame();
    const portrait = buildPortrait(strokes);
    portrait.mesh.position.set(0, PORTRAIT_Y, 0);
    await this.compile(portrait.mesh);
    scene.add(portrait.mesh); this.portrait = portrait; this.unseen.push(5.6);

    await frame();
    const sitter = await seatSitter(head, small, HAIR_LIGHT, buildClipper(s), buildScissors(s), buildComb(s), frame);
    sitter.group.scale.setScalar(0.1); sitter.group.position.set(0, 0.55, -0.12);
    if (this.look) sitter.style(this.look);
    await this.compile(sitter.group);
    this.chair.group.add(sitter.group); this.sitter = sitter; this.unseen.push(4.3, 4.75);
  }

  /** Whether everything on screen at film position f has arrived. */
  has(f: number): boolean { return f < 3 || (f < 4 ? this.bench : f >= 5 && f < 6 ? this.portrait : this.sitter) !== null; }

  /** Builds the programs that something needs, without holding up the page. */
  private async compile(what: T.Object3D): Promise<void> {
    const { renderer, scene, camera } = this, meshes: T.Object3D[] = [];
    // A program is built for the target it draws to, so ask for the one the film uses and not for the screen.
    const forFilm = <R>(ask: () => R): R => { renderer.setRenderTarget(this.composer.renderTarget1); try { return ask(); } finally { renderer.setRenderTarget(null); } };
    what.traverse((part) => { if (part instanceof T.Mesh) meshes.push(part); });
    // Start them one by one, so a phone isn't handed all of them at once, and wait for the lot.
    for (const mesh of meshes) { forFilm(() => renderer.compile(mesh, camera, scene)); await rest(); }
    await forFilm(() => renderer.compileAsync(what, camera, scene));
    // Where a browser can't build in the background, asking for the uniforms is what waits. So ask for one at a time.
    for (const program of renderer.info.programs ?? []) {
      if (this.built.has(program)) continue;
      this.built.add(program);
      const start = performance.now();
      program.getUniforms();
      if (performance.now() - start > 4) await breath();
    }
  }
  private readonly built = new WeakSet<object>();

  /** Waits for the graphics card to catch up, and leaves the page free in the meantime. */
  private async drawn(): Promise<void> {
    const gl = this.renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) throw new Error('The film needs WebGL 2');
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    gl.flush();
    for (;;) {
      await breath();
      const state = gl.clientWaitSync(fence, 0, 0);
      if (state !== gl.TIMEOUT_EXPIRED) break;
    }
    gl.deleteSync(fence);
  }

  /** Times the first shot, so a slow device starts at a size it can keep up with. */
  private async matchDevice(): Promise<void> {
    const middle = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 };
    const time = async (): Promise<number> => {
      const start = performance.now();
      this.draw({ f: 0, dt: 0, tau: 0, rate: 0, turn: 0 }, middle, { x: 0, y: 0 });
      await this.drawn();
      return performance.now() - start;
    };
    // The first one also sends the shapes and pictures to the graphics card, so it doesn't count.
    await time();
    const spent = await time();
    if (spent > 20) this.lowerQuality(spent > 38 ? 0.5 : 0.25);
  }

  setLook(look: Look): void { this.look = look; this.sitter?.style(look); }
  /** A picture of the last moment that was drawn. */
  photo(): Promise<Blob> {
    // The canvas is only readable in the same task that drew it.
    this.composer.render(0);
    return new Promise((done, fail) => this.canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('The browser made no picture'))), 'image/jpeg', 0.92));
  }

  resize(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    // Below three quarters of a pixel, edges turn into steps.
    const ratio = Math.max(Math.min(devicePixelRatio, 0.75), Math.min(devicePixelRatio, 2) * this.quality);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    if (this.finish.uniforms.uAspect) this.finish.uniforms.uAspect.value = w / h;
  }

  render(now: Moment, frame: Frame, look: Pointer): void {
    // Drawn over at once by the real picture, so nobody sees it.
    const next = this.unseen.shift();
    if (next === undefined) this.watchSpeed(now.dt); else this.draw({ ...now, f: next, dt: 0 }, frame, look);
    this.draw(now, frame, look);
  }

  private draw(now: Moment, frame: Frame, look: Pointer): void {
    const { f, dt, tau, rate } = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const inShop = f < 3 || (f >= 4 && f < 5) || f >= 6, tools = f >= 3 && f < 4, portrait = f >= 5 && f < 6, seated = inShop && f >= 4;

    const fov = shoot(f, this.eye, this.aim), camera = this.camera;
    // Narrow screens see less from side to side, so step back to keep the subject whole.
    const room = Math.min(1, (w - 2 * Math.abs(frame.x - w / 2)) / h), need = seated ? 0.62 : portrait ? 0.95 : tools ? 0.95 : f > 1 && f < 1.6 ? 0.5 : 1.05;
    const back = 1 + (1 / Math.min(1, Math.max(0.3, room / need)) - 1) * (f < 1 ? 0.35 : 0.8), upward = Math.max(1, h * 0.42 / Math.max(1, Math.min(frame.y, h - frame.y)));
    camera.position.copy(this.eye).sub(this.aim).multiplyScalar(back * lerp(1, upward, seated || portrait ? 0.75 : 0.3));
    const reach = camera.position.length();
    camera.position.applyAxisAngle(UP, -look.x * 0.07);
    camera.position.y += look.y * reach * 0.035;
    camera.position.add(this.aim);
    if (inShop) camera.position.y = Math.max(0.22, camera.position.y);
    if (seated) camera.position.x = Math.max(-3.1, camera.position.x);
    camera.lookAt(this.aim);
    camera.fov = fov;
    camera.setViewOffset(w, h, w / 2 - frame.x, h / 2 - frame.y, w, h);

    this.shop.room.visible = inShop; this.shop.street.visible = inShop && f < 4;
    this.wall.visible = inShop && f > 0.7; this.rain.mesh.visible = this.shop.street.visible && f < 1.9;
    this.chair.group.visible = inShop;
    if (this.sitter) this.sitter.group.visible = seated;
    if (this.bench) this.bench.group.visible = tools;
    if (this.portrait) this.portrait.mesh.visible = portrait;
    this.ground.position.y = tools ? TOOLS_Y - 0.62 : portrait ? PORTRAIT_Y - 1.27 : 0;
    this.ground.set('uMode', inShop ? 0 : 1); this.ground.set('uTime', tau);
    this.ground.on = !seated;

    if (inShop) this.shop.update(tau, doorAt(f));
    if (this.rain.mesh.visible) this.rain.update(tau, rate);
    if (seated && this.sitter) {
      this.sitter.ease(dt);
      const turn = this.sitter.cut(cutAt(f), tau);
      this.chair.group.rotation.y = f >= 6 ? 0.5 + now.turn : turn;
      this.chair.explode(0);
      this.chair.headrest.visible = false;
      this.sitter.showTools(f < 6);
    } else if (inShop) {
      this.chair.explode(chairApartAt(f));
      this.chair.headrest.visible = true;
      this.chair.group.rotation.y = lerp(-Math.PI / 2, 1.15, smooth(f, 1.5, 2.1)) + 0.7 * smooth(f, 2.1, 3);
    }
    if (tools && this.bench) this.showTools(this.bench, f, tau);
    if (portrait) this.portrait?.update(portraitAt(f), tau);
    this.light(f, inShop, seated, tools);
    // When time stands still so do the shadows, and drawing them again would only warm up the phone.
    const { shadowsAt } = this, turned = this.chair.group.rotation.y;
    if (Math.abs(f - shadowsAt.f) > 1e-5 || Math.abs(turned - shadowsAt.turn) > 1e-5) { this.renderer.shadowMap.needsUpdate = true; this.shadowsAt = { f, turn: turned }; }
    if (this.finish.uniforms.uSeed) this.finish.uniforms.uSeed.value = (performance.now() / 41) % 17;
    this.composer.render(dt);
  }

  private showTools({ clipper, scissors, razor, comb }: Bench, f: number, tau: number): void {
    const t = f - 3, apart = clipperApartAt(f);
    scissors.group.position.set(-1.95 - apart * 2, 0.55 + Math.sin(tau * 0.4) * 0.03, 0); scissors.group.rotation.set(0.1, 0.5 - t * 0.8, 0.35);
    scissors.open(0.06 + 0.2 * Math.abs(Math.sin(t * 38)));
    razor.position.set(-1.05 - apart * 2.4, 0.55 + Math.sin(tau * 0.4 + 1) * 0.03, -0.35); razor.rotation.set(0.15, 0.35 + t * 0.9, 0.25);
    comb.position.set(0.15, 0.1 - apart * 0.8 + Math.sin(tau * 0.4 + 2) * 0.02, -1.1); comb.rotation.set(-0.5, -0.35 + t * 0.4, 0.12);
    clipper.group.rotation.set(0, -0.65 + t * 1.6, 0);
    clipper.explode(apart);
    clipper.run(tau, true);
  }

  private light(f: number, inShop: boolean, seated: boolean, tools: boolean): void {
    const { key, rim, points, fill, scene } = this;
    const put = (i: number, x: number, y: number, z: number, power: number, color = '#ffad5c'): void => { const p = points[i]; if (p) { p.position.set(x, y, z); p.intensity = power; p.color.set(color); } };
    scene.environment = inShop ? this.shopEnv : this.studioEnv;
    if (inShop) {
      const hero = chairAt(HERO), inside = seated ? 1 : smooth(f, 1, 1.5);
      if (inside < 0.5) {
        key.position.set(-0.8, 2.62, 0.5); key.target.position.set(-0.8, 0, 1.3); key.color.set('#ffcf94'); key.intensity = 16; key.angle = 1; key.penumbra = 0.9;
      } else {
        key.position.set(hero.x + 1.15, 2.85, hero.z + 1.5); key.target.position.set(hero.x, seated ? 1.25 : 0.7, hero.z); key.color.set(seated ? '#fff0de' : '#ffe0bb'); key.intensity = (seated ? 19 : 34) * smooth(inside, 0.5, 1); key.angle = 0.42; key.penumbra = 0.85;
      }
      rim.position.set(hero.x - 1.15, 2.8, hero.z - 1.9); rim.target.position.set(hero.x, seated ? 1.35 : 0.7, hero.z); rim.color.set('#ff9d48'); rim.intensity = (seated ? 24 : 9) * inside; rim.angle = 0.75;
      put(0, -2, 4.1, 1.3, 9 * (1 - inside * 0.8)); put(1, 0.6, 4.1, 1.3, 7 * (1 - inside * 0.8)); put(2, 3, 2.5, 1.05, 2.2 * (1 - inside), '#fff0d8');
      put(3, 0.4, 1.95, -2.6, 6, '#ffc27d'); put(4, 0.4, 1.95, -7.2, 7, '#ffb060');
      fill.intensity = lerp(0.22, 0.12, inside); scene.environmentIntensity = seated ? 1 : lerp(0.6, 1.2, inside);
    } else {
      const y = tools ? TOOLS_Y : PORTRAIT_Y;
      key.position.set(1.8, y + 3.4, 2.6); key.target.position.set(-0.3, y + 0.5, 0); key.color.set('#ffe6c6'); key.intensity = tools ? 75 : 0; key.angle = 0.7; key.penumbra = 0.9;
      rim.position.set(-2.6, y + 2, -2.4); rim.target.position.set(0, y + 0.5, 0); rim.color.set('#ff9a45'); rim.intensity = tools ? 70 : 0; rim.angle = 0.9;
      put(0, 2.4, y + 0.8, -1.8, 6, '#ff8a35'); put(1, -2.6, y + 0.4, 1.8, 2, '#8fb0ff'); put(2, 0, y + 2.6, 0.4, 3); put(3, 0, y, 9, 0); put(4, 0, y, 9, 0);
      fill.intensity = 0.05; scene.environmentIntensity = 1.15;
    }
  }

  /** Lowers the resolution, then drops the glow, when a device can't keep up. */
  private watchSpeed(dt: number): void {
    if (document.hidden || dt <= 0) return;
    this.slowFrames = clamp(this.slowFrames + (dt > 1 / 32 ? 1 : -0.6), 0, 60);
    if (this.slowFrames < 60 || this.quality <= 0.5) return;
    this.slowFrames = 0;
    this.lowerQuality(0.25);
  }
  private lowerQuality(by: number): void {
    this.quality = Math.max(0.5, this.quality - by);
    if (this.quality <= 0.5) this.bloom.enabled = false;
    this.resize();
  }
}

const UP = v(0, 1, 0);
/** Waits until a frame has been drawn. Stops while the page is in the background. */
const frame = (): Promise<void> => new Promise((done) => { requestAnimationFrame(() => { setTimeout(done); }); });
// A sharp highlight on chrome can pass what a half-float pixel can hold, and one such pixel turns the glow and the reflections black.
T.ShaderChunk.opaque_fragment = `outgoingLight = min(outgoingLight, vec3(24.));\n${T.ShaderChunk.opaque_fragment}`;
/** Hair has its own light model, so these copy the seated scene's lamps. */
const HAIR_LIGHT = {
  dir: { value: [v(0.62, 0.85, 0.75), v(-0.85, 0.55, -0.7), v(0.9, 0.1, -0.35)].map((d) => d.normalize()) },
  color: { value: [new T.Color(2.7, 2.1, 1.5), new T.Color(5.2, 2.9, 1.25), new T.Color(0.7, 0.5, 0.36)] },
  ambient: { value: new T.Color(0.09, 0.062, 0.042) },
};

type Chairs = Awaited<ReturnType<typeof setChairs>>;
type Stage = Chairs & { readonly shop: Shop; readonly rain: ReturnType<typeof buildRain> };
type Bench = ReturnType<typeof layBench>;
type Portrait = ReturnType<typeof buildPortrait>;

async function setChairs(s: Surfaces) {
  const chair = await buildChair(s);
  await rest();
  // Nobody takes these three apart, so each is one mesh per material and not thirty small ones.
  const whole = still(chair.group);
  const others = STATIONS.flatMap((_, i) => {
    if (i === HERO) return [];
    const copy = whole.clone(); copy.position.copy(chairAt(i)); copy.rotation.y = -Math.PI / 2 + (i === 0 ? 0.35 : i === 2 ? -0.2 : 0.1);
    return [copy];
  });
  return { chair, others };
}

/** The tools on their own dark set. */
function layBench(s: Surfaces) {
  const clipper = buildClipper(s), scissors = buildScissors(s), razor = buildRazor(s), comb = buildComb(s), group = new T.Group(), glow = new Model();
  for (const x of [-3.4, -1.7, 1.7, 3.4]) glow.add(box(0.035, 3.2, 0.035, 0.01), s.strip, x, 1, -3.4);
  group.add(clipper.group, scissors.group, razor, comb, glow.build(false, false));
  group.position.y = TOOLS_Y;
  return { group, clipper, scissors, razor, comb };
}
