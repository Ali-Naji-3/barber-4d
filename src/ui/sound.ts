import { fetchBytes } from '../bytes';
import musicUrl from '../data/music.mp3?url';
import soundsUrl from '../data/sounds.mp3?url';
import { type Cue, type Loop, loopsAt, stepsAt } from '../film/cues';
import where from './sounds.json';

/** Safari only. 'playback' keeps the page audible when an iPhone is on silent, the way a video is. */
declare global { interface Navigator { readonly audioSession?: { type: 'auto' | 'playback' } } }

/** Where the loop sits inside music.mp3. tools/music.py writes the file with the same numbers. */
const MUSIC_START = 0.5, MUSIC_SECONDS = (64 * 60) / 63;
type Any = Cue | 'tick';
const LOOPS: Readonly<Record<Loop, readonly number[]>> = where.loops, CUES: Readonly<Record<Any, readonly number[]>> = where.cues;
const LEVEL: Readonly<Record<Any, number>> = { bell: 0.42, hiss: 0.32, part: 0.34, lock: 0.5, click: 0.4, snip: 0.5, drawn: 0.42, tick: 0.3 };
const names = <K extends string>(o: Readonly<Record<K, unknown>>): K[] => Object.keys(o) as K[];

interface Mix {
  update: (f: number, rate: number) => void;
  fade: (level: number, seconds: number) => void;
  playMusic: (music: AudioBuffer) => void;
  playSounds: (sounds: AudioBuffer) => void;
  cue: (name: Any, pitch?: number) => void;
}

/** Two layers: the piano behind, and in front of it whatever the picture shows. */
function mix(ctx: AudioContext): Mix {
  const gain = (value: number, to: AudioNode): GainNode => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.connect(ctx.destination);
  const out = gain(0, limit), piano = gain(0.8, out), front = gain(1, out), door = ctx.createBiquadFilter();
  door.type = 'lowpass'; door.frequency.value = 2200; door.Q.value = 0.3; door.connect(piano);
  const loops = new Map<Loop, { source: AudioBufferSourceNode; gain: GainNode }>();
  let sounds: AudioBuffer | null = null, steps: Record<Cue, number> | null = null, before = 0;

  const cue = (name: Any, pitch = 1): void => {
    const [start, seconds] = CUES[name];
    if (!sounds || start === undefined || seconds === undefined) return;
    const source = ctx.createBufferSource();
    source.buffer = sounds; source.playbackRate.value = pitch * (0.96 + Math.random() * 0.08);
    source.connect(gain(LEVEL[name], front)); source.start(0, start, seconds);
  };
  return {
    cue,
    fade: (to, seconds) => { out.gain.setTargetAtTime(to, ctx.currentTime, seconds / 3); },
    playMusic: (music) => {
      const source = ctx.createBufferSource();
      source.buffer = music; source.loop = true; source.loopStart = MUSIC_START; source.loopEnd = MUSIC_START + MUSIC_SECONDS;
      source.connect(door); source.start(0, MUSIC_START);
    },
    playSounds: (buffer) => {
      sounds = buffer;
      for (const name of names(LOOPS)) {
        const [start = 0, end = 0] = LOOPS[name], source = ctx.createBufferSource(), level = gain(0, front);
        source.buffer = buffer; source.loop = true; source.loopStart = start; source.loopEnd = end;
        source.connect(level); source.start(0, start); loops.set(name, { source, gain: level });
      }
    },
    update: (f, rate) => {
      const speed = Math.min(1, Math.abs(rate)), now = ctx.currentTime, levels = loopsAt(f), next = stepsAt(f);
      for (const [name, loop] of loops) {
        const tool = name === 'clipper' || name === 'trimmer';
        // A tool slows down with time, and drops in pitch the way a slowed film does.
        loop.gain.gain.setTargetAtTime(levels[name] * (tool ? 0.5 + 0.5 * speed : name === 'crackle' ? speed : name === 'shimmer' ? 0.35 + 0.65 * speed : 1), now, 0.06);
        if (tool || name === 'crackle') loop.source.playbackRate.setTargetAtTime(0.55 + 0.45 * speed, now, 0.12);
      }
      // A link can skip whole chapters, and that must not set off every sound on the way.
      if (steps && Math.abs(f - before) < 0.2) {
        for (const name of names(next)) if (next[name] !== steps[name]) cue(name, name === 'part' ? 0.86 + 0.07 * next.part : name === 'click' ? 0.9 + 0.05 * next.click : 1);
      }
      steps = next; before = f;
      // The piano makes room for a tool. When time stops it stays, as if heard from the next room.
      const busy = Math.min(1, (levels.clipper + levels.trimmer) * 2.4);
      door.frequency.setTargetAtTime(2200 * 6 ** speed, now, 0.5);
      piano.gain.setTargetAtTime((0.8 + 0.15 * speed) * (1 - 0.42 * busy), now, 0.35);
    },
  };
}

/** An offline context can decode before the visitor has touched the page. A real one would be blocked. */
const decode = async (url: string): Promise<AudioBuffer> => new OfflineAudioContext(1, 1, 44_100).decodeAudioData(await fetchBytes(url));

export interface Sound {
  readonly update: (f: number, rate: number) => void;
  /** Fetches and decodes everything. Rejects when that fails, and pressing the button tries again. */
  readonly load: () => Promise<void>;
  /** Turns the sound on, unless the visitor has already turned it off. */
  readonly start: () => void;
  /** The visitor asked for silence, so only the button turns the sound on. */
  readonly stayQuiet: () => void;
  readonly cue: (name: Any, pitch?: number) => void;
}

export function createSound(button: HTMLButtonElement): Sound {
  let context: AudioContext | null = null, sound: Mix | null = null, on = false, chosen = false, files: Promise<readonly [AudioBuffer, AudioBuffer]> | null = null;
  const show = (next: boolean): void => {
    on = next;
    button.setAttribute('aria-pressed', String(on));
    if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto';
  };
  const load = (): Promise<readonly [AudioBuffer, AudioBuffer]> => {
    files ??= Promise.all([decode(musicUrl), decode(soundsUrl)]).catch((error: unknown) => { files = null; throw error; });
    return files;
  };
  const failed = (error: unknown): void => { console.error(error); show(false); button.title = 'الصوت ما اشتغل. جرّب كمان مرة.'; };
  const wake = (): void => { if (context && context.state !== 'running') context.resume().catch(failed); };
  const turn = (next: boolean): void => {
    show(next);
    if (!next) {
      const ctx = context;
      sound?.fade(0, 0.4);
      setTimeout(() => { if (!on) void ctx?.suspend(); }, 700);
      return;
    }
    context ??= new AudioContext();
    const ctx = context;
    wake();
    if (sound) { sound.fade(1, 0.8); return; }
    button.setAttribute('aria-busy', 'true');
    load().then(([music, sounds]) => {
      if (sound) return;
      sound = mix(ctx);
      sound.playMusic(music); sound.playSounds(sounds); sound.fade(on ? 1 : 0, 2);
    }).catch(failed).finally(() => button.removeAttribute('aria-busy'));
  };
  button.addEventListener('click', () => { chosen = true; turn(!on); });
  // Phones stop the sound when the page is left or a call comes in, and it needs waking after that.
  document.addEventListener('visibilitychange', () => { if (document.hidden) void context?.suspend(); else if (on) wake(); });
  addEventListener('touchend', () => { if (on) wake(); }, { passive: true });
  return {
    load: async () => { await load(); },
    update: (f, rate) => { if (context?.state === 'running') sound?.update(f, rate); },
    start: () => { if (!on && !chosen) turn(true); },
    stayQuiet: () => { chosen = true; },
    cue: (name, pitch) => { if (on && context?.state === 'running') sound?.cue(name, pitch); },
  };
}
