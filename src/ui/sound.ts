import { PHASE, stroke } from '../hair/model';
import { cutAt } from '../story';

/** Safari only. 'playback' keeps the page audible when an iPhone is on silent, the way a video is. */
declare global { interface Navigator { readonly audioSession?: { type: 'auto' | 'playback' } } }

const SNIPS = 8;
/** How much of the rain is heard at film position f: all of it in the street, less behind the glass. */
export const rainAt = (f: number): number => (f < 1.3 ? 1 : f < 3 ? 0.42 : 0.3);
/** Which snip of the scissors t falls in, or -1 while they are away. */
export const snipAt = (t: number): number => { const [from, to] = PHASE.top; return t < from || t >= to ? -1 : Math.floor(((t - from) / (to - from)) * SNIPS); };

interface Mix { update: (f: number, rate: number) => void; snip: (after: number) => void }

/** Phone speakers play almost nothing under 400 Hz, so every sound here has its weight above that. */
function mix(ctx: AudioContext): Mix {
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const rain = ctx.createBufferSource(), soft = ctx.createBiquadFilter(), rainGain = ctx.createGain();
  rain.buffer = noise; rain.loop = true; soft.type = 'bandpass'; soft.frequency.value = 1400; soft.Q.value = 0.35; rainGain.gain.value = 0;
  rain.connect(soft).connect(rainGain).connect(out); rain.start();
  const motor = ctx.createOscillator(), buzz = ctx.createBiquadFilter(), dull = ctx.createBiquadFilter(), motorGain = ctx.createGain();
  motor.type = 'sawtooth'; motor.frequency.value = 100; buzz.type = 'highshelf'; buzz.frequency.value = 700; buzz.gain.value = 12;
  dull.type = 'lowpass'; dull.frequency.value = 4200; motorGain.gain.value = 0;
  motor.connect(buzz).connect(dull).connect(motorGain).connect(out); motor.start();

  const snip = (after: number): void => {
    const blade = ctx.createBufferSource(), ring = ctx.createBiquadFilter(), gain = ctx.createGain(), at = ctx.currentTime + after;
    blade.buffer = noise; ring.type = 'bandpass'; ring.frequency.value = 5200; ring.Q.value = 2.2;
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.9, at + 0.004); gain.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
    blade.connect(ring).connect(gain).connect(out); blade.start(at, Math.random() * 2, 0.1);
  };
  let last = -1;
  return {
    snip,
    update: (f, rate) => {
      const speed = Math.min(1, Math.abs(rate)), now = ctx.currentTime, t = cutAt(f), seated = f >= 4 && f < 5;
      const cutting = seated && (stroke(t)?.touching === true || (t > PHASE.beard[0] && t < PHASE.beard[1])), shown = f >= 3.1 && f < 4;
      rainGain.gain.setTargetAtTime((0.2 + 0.24 * speed) * rainAt(f), now, 0.12);
      soft.frequency.setTargetAtTime(900 + 1100 * speed, now, 0.12);
      motorGain.gain.setTargetAtTime(cutting ? 0.05 + 0.06 * speed : shown ? 0.02 + 0.03 * speed : 0, now, 0.05);
      motor.frequency.setTargetAtTime(48 + 66 * speed, now, 0.1);
      const at = seated ? snipAt(t) : -1;
      if (at !== last && at >= 0) snip(0);
      last = at;
    },
  };
}

/** Rain, clipper and scissors, made in the browser. Their pitch follows the speed of time. */
export function createSound(button: HTMLButtonElement): (f: number, rate: number) => void {
  let context: AudioContext | null = null, sound: Mix | null = null, on = false;
  const show = (next: boolean): void => {
    on = next;
    button.setAttribute('aria-pressed', String(on));
    if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto';
  };
  const wake = (): void => {
    if (!context || context.state === 'running') return;
    context.resume().catch((error: unknown) => { console.error(error); show(false); });
  };
  button.addEventListener('click', () => {
    show(!on);
    if (!context) { context = new AudioContext(); sound = mix(context); }
    if (!on) { void context.suspend(); return; }
    wake();
    // Two snips, so it is clear at once that the sound is on.
    sound?.snip(0.12); sound?.snip(0.32);
  });
  // Phones stop the sound when the page is left or a call comes in, and it needs waking after that.
  document.addEventListener('visibilitychange', () => { if (document.hidden) void context?.suspend(); else if (on) wake(); });
  addEventListener('touchend', () => { if (on) wake(); }, { passive: true });
  return (f, rate) => { if (context?.state === 'running') sound?.update(f, rate); };
}
