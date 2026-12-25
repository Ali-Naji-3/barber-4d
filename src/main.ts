import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/aref-ruqaa/latin-700.css';
import '@fontsource-variable/readex-pro';
import './style.css';
import type { Film } from './film/film';
import type { Look } from './film/sitter';
import { CUTS } from './film/shots';
import { SHOP } from './shop';
import { CHAPTERS, SECONDS_PER_CHAPTER, timeStep } from './story';
import { createClock } from './ui/clock';
import { byId } from './ui/dom';
import { createGate } from './ui/gate';
import { Scroll } from './ui/scroll';
import { type Sound, createSound } from './ui/sound';
import { createStudio } from './ui/studio';

const gate = createGate();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = byId('view', HTMLCanvasElement), veil = byId('veil', HTMLElement), soon = byId('soon', HTMLElement), body = document.body;
const sections = CHAPTERS.map((name) => {
  const found = document.querySelector<HTMLElement>(`[data-ch="${name}"]`);
  if (!found) throw new Error(`No section for chapter ${name}`);
  return found;
});

function showDetails(): void {
  const list = byId('details', HTMLElement);
  const add = (text: string, url?: string): void => {
    if (!text) return;
    list.append(url ? Object.assign(document.createElement('a'), { textContent: text, href: url }) : Object.assign(document.createElement('span'), { textContent: text }));
  };
  add(SHOP.name); add(SHOP.address, SHOP.map || undefined); add(SHOP.hours);
  if (SHOP.whatsapp) add('واتساب', `https://wa.me/${SHOP.whatsapp}`);
  if (SHOP.instagram) add(`@${SHOP.instagram}`, `https://www.instagram.com/${SHOP.instagram}/`);
}

/** Resolves once what is on the page now has been drawn. */
const painted = (): Promise<void> => new Promise((done) => { requestAnimationFrame(() => { setTimeout(done); }); });

async function openFilm(sound: Sound): Promise<Film | null> {
  try {
    // The doors come first. Building the film may only start once they are on screen.
    await painted();
    const { Film } = await import('./film/film');
    // The music comes right behind the code, and joins in when it is ready.
    sound.load().catch((error: unknown) => { console.error(error); });
    return await Film.open(canvas);
  } catch (error) {
    console.error(error);
    return null;
  }
}

async function start(): Promise<void> {
  showDetails();
  const toggle = byId('toggle', HTMLButtonElement);
  const scroll = new Scroll(sections, (playing) => {
    body.classList.toggle('playing', playing);
    toggle.setAttribute('aria-label', playing ? 'وقّف الفيلم' : 'شغّل الفيلم');
  });
  toggle.addEventListener('click', () => (scroll.playing ? scroll.stop() : scroll.play()));
  const clock = createClock(scroll), sound = createSound(byId('sound', HTMLButtonElement));
  byId('play', HTMLButtonElement).addEventListener('click', () => { sound.start(); scroll.play(); });

  let film: Film | null = null, wanted: Look | null = null;
  const studio = createStudio({
    onLook: (next) => { wanted = next; film?.setLook(next); }, tick: () => sound.cue('tick'),
    photo: () => (film ? film.photo() : Promise.reject(new Error('The film is not here yet'))),
  });
  const resize = (): void => { scroll.measure(); film?.resize(); };
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(byId('top', HTMLElement));

  const look = { x: 0, y: 0 }, pointer = { x: 0, y: 0 }, frame = { x: 0, y: 0 }, spin = { at: 0, speed: 0, from: null as number | null };
  addEventListener('pointermove', (e) => {
    if (spin.from !== null) { const d = e.clientX - spin.from; spin.from = e.clientX; spin.at += d * 0.009; spin.speed = d * 0.35; return; }
    if (e.pointerType !== 'mouse' || calm) return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });
  const grab = byId('grab', HTMLElement);
  grab.addEventListener('pointerdown', (e) => { spin.from = e.clientX; grab.setPointerCapture(e.pointerId); });
  for (const type of ['pointerup', 'pointercancel'] as const) grab.addEventListener(type, () => { spin.from = null; });
  grab.addEventListener('keydown', (e) => {
    const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (way) { e.preventDefault(); spin.at += way * 0.35; }
  });

  let f = scroll.position, last = performance.now(), tau = 0, rate = 0;
  const captions = sections.map((s) => s.querySelector<HTMLElement>('.cap'));
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    scroll.tick(dt);
    studio(dt);
    const target = scroll.position, before = f;
    // Glide towards the scroll position, but jump when a link skips whole chapters.
    const jump = Math.abs(target - f) > 1.1;
    f = calm || jump ? target : f + (target - f) * (1 - Math.exp(-dt * 6));
    const step = jump ? 0 : timeStep(f - before, dt);
    tau += step;
    const paceNow = Math.max(-1, Math.min(1, ((f - before) * SECONDS_PER_CHAPTER) / dt / 1.2));
    rate += ((jump ? 0 : paceNow) - rate) * (1 - Math.exp(-dt * 7));
    body.classList.toggle('free', target >= 5.9);
    body.classList.toggle('drawn', f > 5.6 && f < 5.97);
    clock(f, rate, dt); sound.update(f, rate);
    if (spin.from === null) { spin.at += spin.speed * dt; spin.speed *= Math.exp(-dt * 3); }
    const end = sections.at(-1)?.getBoundingClientRect();
    // The poster is the first shot, so it can stand in for that one alone.
    const here = film?.has(f) ?? false;
    soon.hidden = here || f < 0.6; body.classList.toggle('early', !here && f >= 0.6);
    if (!film || !here || !end || end.bottom < 0) return;

    const w = canvas.clientWidth, h = innerHeight, wide = w >= 900;
    const cap = captions[Math.min(captions.length - 1, Math.floor(f))], capTop = cap?.getBoundingClientRect().top ?? h;
    const aimX = wide ? w * 0.36 : w / 2;
    const aimY = wide ? h * (f >= 5 && f < 6 ? 0.43 : 0.5) : f >= 5.95 ? h * 0.27 : Math.max(h * 0.32, Math.min(capTop, h * 0.8) * 0.5);
    const ease = frame.x === 0 ? 1 : 1 - Math.exp(-dt * 4);
    frame.x += (aimX - frame.x) * ease; frame.y += (aimY - frame.y) * ease;
    const follow = 1 - Math.exp(-dt * 3);
    look.x += (pointer.x - look.x) * follow; look.y += (pointer.y - look.y) * follow;
    veil.style.opacity = String(calm ? 0 : Math.max(0, ...CUTS.map((c) => 1 - Math.abs(f - c) / 0.035)));
    film.render({ f, dt, tau, rate, turn: spin.at }, frame, look);
    if (!body.classList.contains('film')) { body.classList.add('film'); performance.mark('film on screen'); }
  };
  const inside = gate.open();
  performance.mark('doors open');
  openFilm(sound).then((opened) => {
    if (!opened) { gate.fail('هالمتصفّح ما قدر يشغّل الـ3D. فيك تختار قصّتك وتبعتها عادي.'); return; }
    if (wanted) opened.setLook(wanted);
    opened.resize();
    film = opened;
    opened.loadRest().then(() => { byId('save', HTMLButtonElement).hidden = false; performance.mark('everything here'); }).catch((error: unknown) => {
      console.error(error);
      soon.textContent = 'هالمشهد ما قدر ينزل. اعمل Reload وجرّب مرة تانية.';
    });
  }).catch(broken);
  // The poster is the first shot, so the visitor can come in before the film is there.
  if (await inside) sound.start(); else sound.stayQuiet();
  body.classList.add('ready');
  requestAnimationFrame((t) => { last = t; loop(t); });
}

function broken(error: unknown): void {
  console.error(error);
  gate.fail('صار في مشكلة بالتحميل. اعمل Reload وجرّب مرة تانية.');
}

if (new URLSearchParams(location.search).has('speed')) import('./ui/speed').then(({ showSpeed }) => { showSpeed(); }).catch(broken);
start().catch(broken);
