import { PHASE, stroke } from '../hair/model';
import { cutAt } from '../story';

/** Rain and clipper, made in the browser. Their pitch follows the speed of time. */
export function createSound(button: HTMLButtonElement): (f: number, rate: number) => void {
  let play: ((f: number, rate: number) => void) | null = null, context: AudioContext | null = null;
  const build = (ctx: AudioContext): ((f: number, rate: number) => void) => {
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const rain = ctx.createBufferSource(), soft = ctx.createBiquadFilter(), rainGain = ctx.createGain();
    rain.buffer = noise; rain.loop = true; soft.type = 'bandpass'; soft.frequency.value = 1400; soft.Q.value = 0.35; rainGain.gain.value = 0;
    rain.connect(soft).connect(rainGain).connect(ctx.destination); rain.start();
    const motor = ctx.createOscillator(), dull = ctx.createBiquadFilter(), motorGain = ctx.createGain();
    motor.type = 'sawtooth'; motor.frequency.value = 100; dull.type = 'lowpass'; dull.frequency.value = 900; motorGain.gain.value = 0;
    motor.connect(dull).connect(motorGain).connect(ctx.destination); motor.start();
    return (f, rate) => {
      const speed = Math.min(1, Math.abs(rate)), now = ctx.currentTime, t = cutAt(f), cutting = f >= 4 && f < 5 && (stroke(t)?.touching === true || (t > PHASE.beard[0] && t < PHASE.beard[1]));
      const shown = f >= 3.1 && f < 4;
      rainGain.gain.setTargetAtTime(f < 2 ? (0.02 + 0.13 * speed) * (f < 1.3 ? 1 : 0.35) : 0, now, 0.12);
      soft.frequency.setTargetAtTime(350 + 1500 * speed, now, 0.12);
      motorGain.gain.setTargetAtTime(cutting ? 0.035 * (0.25 + 0.75 * speed) : shown ? 0.014 * speed : 0, now, 0.05);
      motor.frequency.setTargetAtTime(28 + 78 * speed, now, 0.1);
    };
  };
  button.addEventListener('click', () => {
    if (!context) { context = new AudioContext(); play = build(context); }
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    void (on ? context.resume() : context.suspend());
  });
  return (f, rate) => { if (context?.state === 'running') play?.(f, rate); };
}
