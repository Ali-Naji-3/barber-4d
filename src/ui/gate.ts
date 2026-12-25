import { byId } from './dom';

export interface Gate {
  /** Resolves when the visitor comes in, to whether they want to hear the music. */
  readonly open: () => Promise<boolean>;
  /** Takes the screen away and leaves a message in its place. */
  readonly fail: (message: string) => void;
}

/** The opening screen. It waits for nothing but the visitor, whose tap is what lets a browser play sound. */
export function createGate(): Gate {
  const screen = byId('loading', HTMLElement), doors = byId('doors', HTMLElement);
  const enter = byId('enter', HTMLButtonElement), quiet = byId('quiet', HTMLButtonElement);
  const behind = Array.from(document.querySelectorAll<HTMLElement>('body > header, body > main, body > footer, body > .skip'));
  for (const node of behind) node.inert = true;

  let come: (music: boolean) => void = () => {};
  const inside = new Promise<boolean>((resolve) => { come = resolve; });
  const release = (): void => { for (const node of behind) node.inert = false; };
  return {
    open: () => {
      doors.inert = false;
      enter.addEventListener('click', () => { release(); come(true); }, { once: true });
      quiet.addEventListener('click', () => { release(); come(false); }, { once: true });
      doors.focus({ preventScroll: true });
      return inside;
    },
    fail: (message) => { release(); screen.textContent = message; document.body.classList.add('flat', 'ready'); come(false); },
  };
}
