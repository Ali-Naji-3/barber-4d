import type { Style } from '../hair/model';

interface Option<K extends string> { readonly id: K; readonly name: string }
export const TEXTURES: ReadonlyArray<Option<Style['texture']>> = [{ id: 'natural', name: 'طبيعي' }, { id: 'sleek', name: 'كرياتين أملس' }, { id: 'curly', name: 'مجعّد' }];
export const COMBS: ReadonlyArray<Option<Style['comb']>> = [{ id: 'back', name: 'لورا' }, { id: 'side', name: 'عجنب' }, { id: 'front', name: 'لقدّام' }];

/** hair is what the light model needs, dot is what the eye expects to see on the button. */
export const HAIRS = [
  { id: 'black', name: 'أسود', hair: '#120b08', dot: '#120b08' }, { id: 'dark', name: 'بنّي غامق', hair: '#1a0e07', dot: '#33200f' },
  { id: 'brown', name: 'بنّي', hair: '#25140a', dot: '#5b3519' }, { id: 'copper', name: 'نحاسي', hair: '#2e1408', dot: '#96471f' },
  { id: 'fair', name: 'أشقر', hair: '#3b2410', dot: '#b98545' }, { id: 'platinum', name: 'بلاتين', hair: '#544736', dot: '#e2d2b0' }, { id: 'silver', name: 'فضّي', hair: '#2f2e2d', dot: '#a5a39f' },
] as const;
export const SKINS = [
  { id: 'light', name: 'فاتح', skin: '#d3a288' }, { id: 'wheat', name: 'حنطي', skin: '#b98468' }, { id: 'tan', name: 'أسمر', skin: '#8f5e43' }, { id: 'deep', name: 'داكن', skin: '#55331f' },
] as const;

export const PRESETS: ReadonlyArray<Option<string> & { readonly style: Omit<Style, 'days'> }> = [
  { id: 'classic', name: 'كلاسيك', style: { fade: 0.35, top: 48, sides: 13, beard: 5, texture: 'natural', comb: 'back' } },
  { id: 'skin', name: 'سكين فيد', style: { fade: 1, top: 38, sides: 7, beard: 3, texture: 'natural', comb: 'back' } },
  { id: 'buzz', name: 'عالصفر تقريباً', style: { fade: 0.5, top: 7, sides: 4, beard: 2, texture: 'natural', comb: 'back' } },
  { id: 'side', name: 'فرق عجنب', style: { fade: 0.15, top: 66, sides: 16, beard: 0, texture: 'sleek', comb: 'side' } },
  { id: 'curly', name: 'كيرلي وفيد', style: { fade: 0.85, top: 78, sides: 9, beard: 4, texture: 'curly', comb: 'front' } },
  { id: 'long', name: 'طويل لورا', style: { fade: 0, top: 120, sides: 34, beard: 14, texture: 'sleek', comb: 'back' } },
];

export const fadeWord = (fade: number): string => (fade < 0.34 ? 'واطي' : fade < 0.67 ? 'وسط' : 'عالي');
export const topWord = (mm: number): string => `${(mm / 10).toFixed(1)} سم`;
export const sidesWord = (mm: number): string => (mm < 10 ? `${Math.round(mm)} ملم` : topWord(mm));
export const beardWord = (mm: number): string => (mm < 0.5 ? 'حلاقة كاملة' : `${Math.round(mm)} ملم`);
export const weekWord = (days: number): string => {
  const weeks = Math.round(days / 7);
  return weeks === 0 ? 'يوم القصّة' : weeks === 1 ? 'بعد أسبوع' : weeks === 2 ? 'بعد أسبوعين' : `بعد ${weeks} أسابيع`;
};
const nameOf = <K extends string>(list: ReadonlyArray<Option<K>>, id: K): string => {
  const found = list.find((o) => o.id === id);
  if (!found) throw new Error(`No option called ${id}`);
  return found.name;
};

/** What the visitor chose, one line for each thing the barber needs to know. */
export function orderLines(style: Style, color: string): ReadonlyArray<readonly [string, string]> {
  return [
    ['الفيد', fadeWord(style.fade)], ['فوق', topWord(style.top)], ['الجوانب', sidesWord(style.sides)], ['اللحية', beardWord(style.beard)],
    ['الشعر', nameOf(TEXTURES, style.texture)], ['التسريحة', nameOf(COMBS, style.comb)], ['اللون', color],
  ];
}
export function orderText(style: Style, color: string, note: string): string {
  const lines = ['مرحبا، بدي هالقصّة:', ...orderLines(style, color).map(([what, how]) => `${what}: ${how}`)];
  if (note.trim()) lines.push(`ملاحظة: ${note.trim()}`);
  return lines.join('\n');
}
