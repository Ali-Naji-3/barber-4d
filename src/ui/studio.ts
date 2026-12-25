import type { Look } from '../film/sitter';
import { FRESH, type Style, dayFadeIsGone } from '../hair/model';
import { SHOP } from '../shop';
import { byId } from './dom';
import { COMBS, HAIRS, PRESETS, SKINS, TEXTURES, beardWord, fadeWord, orderLines, orderText, sidesWord, topWord, weekWord } from './order';

const WEEKS = 8, GROW_SECONDS = 6;

export interface StudioHooks {
  readonly onLook: (look: Look) => void;
  readonly tick: () => void;
  /** Null when this browser can't show the film. */
  readonly photo: (() => Promise<Blob>) | null;
}

/** A row of radio buttons. Returns a function that marks one without a click. */
function choices<O extends { readonly id: string; readonly name: string }>(box: HTMLElement, list: readonly O[], first: string | null, pick: (o: O) => void, dot?: (o: O) => string): (id: string | null) => void {
  const inputs = list.map((o) => {
    const label = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span');
    input.type = 'radio'; input.name = box.id; input.value = o.id; input.checked = o.id === first; text.textContent = o.name;
    input.addEventListener('change', () => pick(o));
    label.append(input);
    if (dot) { const i = document.createElement('i'); i.style.background = dot(o); label.append(i); }
    label.append(text); box.append(label);
    return input;
  });
  return (id) => { for (const input of inputs) input.checked = input.value === id; };
}

function tabs(list: HTMLElement, onOpen: () => void): void {
  const all = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const open = (tab: HTMLButtonElement): void => {
    for (const t of all) {
      const chosen = t === tab, pane = document.getElementById(t.getAttribute('aria-controls') ?? '');
      if (!pane) throw new Error(`The tab ${t.id} has no panel`);
      t.setAttribute('aria-selected', String(chosen)); t.tabIndex = chosen ? 0 : -1; pane.hidden = !chosen;
    }
  };
  for (const [i, tab] of all.entries()) {
    tab.addEventListener('click', () => { open(tab); onOpen(); });
    tab.addEventListener('keydown', (e) => {
      // The page runs right to left, so the left arrow goes on.
      const way = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0, next = all[(i + way + all.length) % all.length];
      if (way && next) { e.preventDefault(); open(next); next.focus(); }
    });
  }
}

/** On a phone the share sheet can send the picture straight to a chat. Elsewhere it is downloaded. */
async function keepPicture(blob: Blob): Promise<void> {
  const file = new File([blob], 'ahmad-touza.jpg', { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; }
    return;
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export function createStudio(hooks: StudioHooks): (dt: number) => void {
  const range = (id: string): HTMLInputElement => byId(id, HTMLInputElement), box = (id: string): HTMLElement => byId(id, HTMLElement);
  const fade = range('fade'), top = range('topLen'), sides = range('sides'), beard = range('beard'), days = range('days');
  const grow = byId('grow', HTMLButtonElement), send = byId('send', HTMLAnchorElement), save = byId('save', HTMLButtonElement), note = box('note'), summary = box('summary'), wish = byId('wish', HTMLTextAreaElement);
  let hair: (typeof HAIRS)[number] = HAIRS[0], skin: (typeof SKINS)[number] = SKINS[1], texture = FRESH.texture, comb = FRESH.comb, growing = false;
  days.max = String(WEEKS * 7);

  const show = (): void => {
    const style: Style = { fade: fade.valueAsNumber, top: top.valueAsNumber, sides: sides.valueAsNumber, beard: beard.valueAsNumber, days: days.valueAsNumber, texture, comb };
    const words = [[fade, fadeWord(style.fade)], [top, topWord(style.top)], [sides, sidesWord(style.sides)], [beard, beardWord(style.beard)], [days, weekWord(style.days)]] as const;
    for (const [input, text] of words) {
      const out = document.querySelector(`output[for="${input.id}"]`); if (out) out.textContent = text;
      input.setAttribute('aria-valuetext', text);
      input.style.setProperty('--at', `${((input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
    }
    note.textContent = style.days >= dayFadeIsGone() ? 'الفيد تعبّا. صار وقت ترجع لعنّا.' : `الفيد بيضل مرتّب تقريباً ${dayFadeIsGone()} يوم.`;
    summary.replaceChildren(...orderLines(style, hair.name).map(([what, how]) => {
      const line = document.createElement('div');
      line.append(Object.assign(document.createElement('dt'), { textContent: what }), Object.assign(document.createElement('dd'), { textContent: how }));
      return line;
    }));
    send.href = `https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(orderText(style, hair.name, wish.value))}`;
    hooks.onLook({ style, hair: hair.hair, skin: skin.skin });
  };
  const stop = (): void => { growing = false; grow.textContent = 'شغّل شهرين'; };

  const markPreset = choices(box('presets'), PRESETS, PRESETS[0]?.id ?? null, ({ style }) => {
    fade.valueAsNumber = style.fade; top.valueAsNumber = style.top; sides.valueAsNumber = style.sides; beard.valueAsNumber = style.beard;
    texture = style.texture; comb = style.comb; markTexture(texture); markComb(comb);
    stop(); days.value = '0'; hooks.tick(); show();
  });
  /** Any change by hand means the look is no longer the ready-made one. */
  const own = (): void => { markPreset(null); hooks.tick(); show(); };
  const markTexture = choices(box('texture'), TEXTURES, texture, (o) => { texture = o.id; own(); });
  const markComb = choices(box('comb'), COMBS, comb, (o) => { comb = o.id; own(); });
  choices(box('hairs'), HAIRS, hair.id, (o) => { hair = o; hooks.tick(); show(); }, (o) => o.dot);
  choices(box('skins'), SKINS, skin.id, (o) => { skin = o; hooks.tick(); show(); }, (o) => o.skin);
  tabs(box('tabs'), hooks.tick);

  fade.value = String(FRESH.fade); top.value = String(FRESH.top); sides.value = String(FRESH.sides); beard.value = String(FRESH.beard);
  let ticked = 0;
  for (const input of [fade, top, sides, beard]) input.addEventListener('input', () => { markPreset(null); show(); if (performance.now() - ticked > 70) { ticked = performance.now(); hooks.tick(); } });
  days.addEventListener('input', () => { stop(); show(); });
  wish.addEventListener('input', show);
  grow.addEventListener('click', () => {
    if (growing) { stop(); return; }
    if (days.valueAsNumber >= WEEKS * 7) days.value = '0';
    growing = true; grow.textContent = 'وقّف';
  });
  const { photo } = hooks;
  save.hidden = photo === null;
  if (photo) save.addEventListener('click', () => {
    photo().then(keepPicture).catch((error: unknown) => { console.error(error); save.textContent = 'ما زبطت، جرّب كمان'; });
  });
  show();
  let at = 0;
  return (dt) => {
    if (!growing) { at = days.valueAsNumber; return; }
    at = Math.min(WEEKS * 7, at + (dt / GROW_SECONDS) * WEEKS * 7);
    days.value = String(at);
    if (at >= WEEKS * 7) stop();
    show();
  };
}
