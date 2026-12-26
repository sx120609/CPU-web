import { SCHEDULE_PALETTES, SchedulePalette } from './SchedulePalettes';

export interface ScheduleCourseTone { top: string; bottom: string; border: string; text: string; }

export function schedulePalette(key: string): SchedulePalette {
  const custom = scheduleCustomColor(key);
  if (custom) return customPalette(key, custom);
  return SCHEDULE_PALETTES.find((item: SchedulePalette) => item.key === key) ?? SCHEDULE_PALETTES[8];
}

/**
 * A colour the user picked (iOS 4.22's 自定义) rides in the palette key itself, `custom-RRGGBB`, so
 * everything that already follows the key follows the colour too. Only this device knows it.
 */
export const SCHEDULE_CUSTOM_PREFIX: string = 'custom-';

/** `#RRGGBB` of a custom palette key, or '' for any other key. */
export function scheduleCustomColor(key: string): string {
  return /^custom-[0-9A-Fa-f]{6}$/.test(key ?? '') ? '#' + key.substring(SCHEDULE_CUSTOM_PREFIX.length).toUpperCase() : '';
}

/** The palette key of a hue (0–359) at a lightness (percent), at the saturation of the built-in themes. */
export function scheduleCustomPaletteKey(hue: number, lightness: number): string {
  return SCHEDULE_CUSTOM_PREFIX + hsla(((hue % 360) + 360) % 360, 72, Math.max(20, Math.min(62, lightness))).substring(3).toUpperCase();
}

// Built like the Web single-colour themes: a near-white page tint, the colour as border and accent, a deep shade for text.
function customPalette(key: string, brand: string): SchedulePalette {
  const deep = mixScheduleColor(brand, '#000000', 0.62);
  return { key, label: '自定义', accent: brand, accentStrong: deep, accentPale: mixScheduleColor('#FFFFFF', brand, 0.92),
    accentBorder: mixScheduleColor('#FFFFFF', brand, 0.55), courseBg: mixScheduleColor('#FFFFFF', brand, 0.96),
    courseBorder: brand, courseText: deep };
}

function byte(value: number): string {
  return Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
}

export function mixScheduleColor(first: string, second: string, weight: number): string {
  let result = '#';
  for (let index = 1; index < 7; index += 2) {
    result += byte(parseInt(first.substring(index, index + 2), 16) * weight +
      parseInt(second.substring(index, index + 2), 16) * (1 - weight));
  }
  return result;
}

function hsla(hue: number, saturation: number, lightness: number, alpha: number = 1): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (offset: number): number => {
    const k = (offset + hue / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return '#' + byte(alpha * 255) + byte(channel(0)) + byte(channel(8)) + byte(channel(4));
}

export function scheduleCourseTone(name: string, key: string, dark: boolean): ScheduleCourseTone {
  const palette = schedulePalette(key);
  if (key !== 'color-glass') {
    const background = dark ? mixScheduleColor(palette.courseBg, '#101c19', 0.32) : palette.courseBg;
    return { top: background, bottom: background,
      border: dark ? mixScheduleColor(palette.courseBorder, '#ffffff', 0.72) : palette.courseBorder,
      text: dark ? mixScheduleColor(palette.courseText, '#ffffff', 0.22) : palette.courseText };
  }
  // Match getColorGlassCourseTone, including its normalization and unsigned hash.
  let hash = 0;
  const seed = name.trim().replace(/\s+/g, ' ');
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  const hue = hash % 360;
  const saturation = 58 + ((hash >>> 8) % 18);
  // Mirror courseToneLightness so yellow and green stay readable on photo backgrounds.
  const bright = hue >= 35 && hue <= 195;
  const fill = bright ? 24 : 31;
  const ink = bright ? 20 : 26;
  if (dark) return {
    top: hsla(hue, Math.min(82, saturation + 4), fill, 0.94),
    bottom: hsla(hue, Math.min(82, saturation + 4), fill - 6, 0.96),
    border: hsla(hue, Math.min(86, saturation + 8), 72, 0.72), text: '#f8fffd'
  };
  const background = hsla(hue, saturation, 89 + ((hash >>> 16) % 5), 0.86);
  return { top: background, bottom: background,
    border: hsla(hue, Math.min(82, saturation + 8), 48 + ((hash >>> 20) % 10), 0.48),
    text: hsla(hue, Math.min(76, saturation + 4), Math.min(ink, 25 + ((hash >>> 24) % 8))) };
}

export function scheduleCardTone(name: string, key: string, dark: boolean): ScheduleCourseTone {
  const tone = scheduleCourseTone(name, key, dark);
  // Opaque light ink keeps small native labels readable on dark single-color themes.
  const ink = tone.text.length === 9 ? '#' + tone.text.substring(3) : tone.text;
  // Dim the bright end of the web's dark gradient for compact yellow/green labels.
  const top = dark && key === 'color-glass'
    ? tone.top.substring(0, 3) + mixScheduleColor('#' + tone.top.substring(3), '#000000', 0.82).substring(1) : tone.top;
  return { top, bottom: tone.bottom, border: tone.border,
    text: dark ? '#F8FFFD' : key === 'color-glass' ? mixScheduleColor(ink, '#000000', 0.85) : ink };
}
