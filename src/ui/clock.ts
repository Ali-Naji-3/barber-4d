import { CHAPTER_NAMES, CHAPTERS, type Pace, paceOf } from '../story';
import { byId } from './dom';
import type { Scroll } from './scroll';

const WORDS: Readonly<Record<Pace, string>> = { still: 'الوقت واقف', forward: 'الوقت ماشي', back: 'الوقت راجع لورا' };

/** The strip that shows where the film is and which way time runs. */
export function createClock(scroll: Scroll): (f: number, rate: number, dt: number) => void {
  const list = byId('marks', HTMLOListElement), word = byId('pace', HTMLElement), hand = byId('hand', SVGElement);
  const items = CHAPTERS.map((name, i) => {
    const li = document.createElement('li'), button = document.createElement('button'), fill = document.createElement('i'), label = document.createElement('span');
    button.type = 'button'; label.textContent = CHAPTER_NAMES[name]; button.append(fill, label);
    button.addEventListener('click', () => { scroll.stop(); scrollTo({ top: scroll.offsetOf(i === 0 ? 0 : i + 0.12), behavior: 'smooth' }); });
    li.append(button); list.append(li);
    return { button, fill };
  });
  let shown: Pace | null = null, chapter = -1, angle = 0, held = 0;
  return (f, rate, dt) => {
    angle = (angle + rate * dt * 300) % 360;
    hand.style.transform = `rotate(${angle.toFixed(1)}deg)`;
    items.forEach(({ fill }, i) => { fill.style.transform = `scaleX(${Math.min(1, Math.max(0, f - i)).toFixed(3)})`; });
    const at = Math.min(CHAPTERS.length - 1, Math.floor(f));
    if (at !== chapter) { chapter = at; items.forEach(({ button }, i) => { if (i === at) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current'); }); }
    const next = paceOf(rate);
    held = next === shown ? 0 : held + dt;
    if (shown === null || held > 0.12) { shown = next; held = 0; word.textContent = WORDS[next]; document.body.dataset.pace = next; }
  };
}
