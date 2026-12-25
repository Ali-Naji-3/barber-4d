import { byId } from './dom';

export interface Gate {
  /** Adds work to wait for. The bigger the weight, the more of the logo it lights up. */
  readonly part: (weight: number) => (done: number) => void;
  /** Resolves when the visitor comes in, to whether they want to hear the music. */
  readonly open: () => Promise<boolean>;
  /** Takes the screen away and leaves a message in its place. */
  readonly fail: (message: string) => void;
}

/** The opening screen: the shop's sign lights up while everything loads. The tap that ends it is what lets a browser play sound. */
export function createGate(): Gate {
  const screen = byId('loading', HTMLElement), sign = byId('sign', HTMLElement), percent = byId('percent', HTMLElement), doors = byId('doors', HTMLElement);
  const enter = byId('enter', HTMLButtonElement), quiet = byId('quiet', HTMLButtonElement);
  const behind = Array.from(document.querySelectorAll<HTMLElement>('body > header, body > main, body > footer, body > .skip'));
  const parts: Array<{ readonly weight: number; done: number }> = [];
  for (const node of behind) node.inert = true;

  const show = (): void => {
    const all = parts.reduce((sum, p) => sum + p.weight, 0), at = Math.round((parts.reduce((sum, p) => sum + p.weight * p.done, 0) / all) * 100);
    sign.style.setProperty('--at', `${at}%`); sign.setAttribute('aria-valuenow', String(at)); percent.textContent = `${at}%`;
  };
  const release = (): void => { for (const node of behind) node.inert = false; };
  return {
    part: (weight) => {
      const mine = { weight, done: 0 };
      parts.push(mine);
      return (done) => { mine.done = done; show(); };
    },
    open: () => new Promise((resolve) => {
      screen.classList.add('lit'); percent.hidden = true; doors.hidden = false;
      const come = (music: boolean) => (): void => { release(); resolve(music); };
      enter.addEventListener('click', come(true), { once: true }); quiet.addEventListener('click', come(false), { once: true });
      doors.focus({ preventScroll: true });
    }),
    fail: (message) => { release(); screen.textContent = message; document.body.classList.add('flat', 'ready'); },
  };
}
