import { FRESH, type Style, dayFadeIsGone } from '../hair/model';
import { SHOP } from '../shop';
import { byId } from './dom';

const COLORS = [
  { id: 'black', name: 'أسود', hair: '#120b08', dot: '#120b08' }, { id: 'brown', name: 'بنّي', hair: '#1f1007', dot: '#4a2a14' },
  { id: 'fair', name: 'أشقر', hair: '#3b2410', dot: '#b98545' }, { id: 'silver', name: 'فضّي', hair: '#2f2e2d', dot: '#a5a39f' },
] as const;
const WEEKS = 8, GROW_SECONDS = 6;

export const fadeWord = (fade: number): string => (fade < 0.34 ? 'واطي' : fade < 0.67 ? 'وسط' : 'عالي');
export const weekWord = (days: number): string => {
  const weeks = Math.round(days / 7);
  return weeks === 0 ? 'يوم القصّة' : weeks === 1 ? 'بعد أسبوع' : weeks === 2 ? 'بعد أسبوعين' : `بعد ${weeks} أسابيع`;
};
export function orderText(style: Style, color: string): string {
  const beard = style.beard < 0.5 ? 'حلاقة كاملة' : `${Math.round(style.beard)} ملم`;
  return ['مرحبا، بدي هالقصّة:', `الفيد: ${fadeWord(style.fade)}`, `طول الشعر من فوق: ${(style.top / 10).toFixed(1)} سم`, `اللحية: ${beard}`, `اللون: ${color}`].join('\n');
}

export function createStudio(onChange: (style: Style, hair: string) => void): (dt: number) => void {
  const range = (id: string): HTMLInputElement => byId(id, HTMLInputElement);
  const fade = range('fade'), top = range('topLen'), beard = range('beard'), days = range('days');
  const grow = byId('grow', HTMLButtonElement), send = byId('send', HTMLAnchorElement), note = byId('note', HTMLElement), swatches = byId('swatches', HTMLElement);
  let color: (typeof COLORS)[number] = COLORS[0], growing = false;
  days.max = String(WEEKS * 7);
  fade.value = String(FRESH.fade); top.value = String(FRESH.top); beard.value = String(FRESH.beard);

  const show = (): void => {
    const style: Style = { fade: fade.valueAsNumber, top: top.valueAsNumber, beard: beard.valueAsNumber, days: days.valueAsNumber };
    const words = [[fade, fadeWord(style.fade)], [top, `${(style.top / 10).toFixed(1)} سم`], [beard, style.beard < 0.5 ? 'حلاقة كاملة' : `${Math.round(style.beard)} ملم`], [days, weekWord(style.days)]] as const;
    for (const [input, text] of words) {
      const out = document.querySelector(`output[for="${input.id}"]`); if (out) out.textContent = text;
      input.setAttribute('aria-valuetext', text);
      input.style.setProperty('--at', `${((input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
    }
    note.textContent = style.days >= dayFadeIsGone() ? 'الفيد تعبّا. صار وقت ترجع لعنّا.' : `الفيد بيضل مرتّب تقريباً ${dayFadeIsGone()} يوم.`;
    send.href = `https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(orderText(style, color.name))}`;
    onChange(style, color.hair);
  };
  const stop = (): void => { growing = false; grow.textContent = 'شغّل شهرين'; };

  for (const c of COLORS) {
    const label = document.createElement('label'), input = document.createElement('input'), dot = document.createElement('i');
    input.type = 'radio'; input.name = 'color'; input.value = c.id; input.checked = c === color; dot.style.background = c.dot;
    input.addEventListener('change', () => { color = c; show(); });
    label.append(input, dot, c.name); swatches.append(label);
  }
  for (const input of [fade, top, beard]) input.addEventListener('input', show);
  days.addEventListener('input', () => { stop(); show(); });
  grow.addEventListener('click', () => {
    if (growing) { stop(); return; }
    if (days.valueAsNumber >= WEEKS * 7) days.value = '0';
    growing = true; grow.textContent = 'وقّف';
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
