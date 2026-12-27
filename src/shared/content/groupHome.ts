import gallery from './runLiftGallery.json';

const LOCAL_HREF = /^\/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$/;
const HTTPS_HREF = /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$/;
const ENCODED_UNSAFE = /%0[\da-f]|%1[\da-f]|%20|%5c|%7f|^\/[^/?#]*%2f/i;
/** Un link gol, o cale a site-ului sau o adresă https. Aceeași regulă ca în `admin_set_group_home_settings`. */
export function validPageHref(href: string): boolean {
  return href === '' || (!/[\s\\]/.test(href) && !ENCODED_UNSAFE.test(href) && (LOCAL_HREF.test(href) || HTTPS_HREF.test(href)));
}

export const groupPhotos = gallery;
export const groupText = {
  heading: 'Noi suntem Run + Lift',
  intro: 'Suntem o comunitate care se antrenează în stil HYROX. Ne susținem și ne încurajăm unii pe alții ca să fim mai buni în fiecare zi.',
  story: 'Am pornit de la ideea de a ne antrena împreună. La început eram trei prieteni și ne întâlneam într-un parc din Chișinău. Cu timpul ni s-au alăturat și alții. Așa am devenit comunitatea Run + Lift.',
  approach: 'Combinăm exercițiile de forță cu cardio. Lucrăm la stabilitate, forță și anduranță.',
  visit: 'Poți veni singur la probă. Ia apă și alege o zi în botul de Telegram. Primești confirmarea în aceeași conversație.',
  programUrl: '/antrenament',
  schedule: 'Marți și joi, de la 06:10',
} as const;
export const groupFields = Object.keys(groupText) as (keyof typeof groupText)[];
export const GROUP_LIMITS: Record<keyof typeof groupText, number> = {
  heading: 100, intro: 560, story: 700, approach: 700, visit: 700, programUrl: 300, schedule: 120,
};
export type PhotoCrop = { x: number; y: number; zoom: number };
export type GroupSettings = Record<keyof typeof groupText, string> & { crops: Record<string, PhotoCrop>; hiddenPhotos: string[] };
export const groupDefaults: GroupSettings = { ...groupText, crops: {}, hiddenPhotos: [] };
export const defaultCrop = (fit: number): PhotoCrop => ({ x: 50, y: fit, zoom: 100 });
export const photoSource = (id: string, size = '') => '/run-lift/' + (size ? size + '/' : '') + id + '.webp';

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const integerIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export function readGroupSettings(value: unknown) {
  const data = record(value);
  const saved = record(data.settings);
  const settings: GroupSettings = { ...groupDefaults, crops: {} };
  for (const key of groupFields) {
    const text = saved[key];
    if (typeof text === 'string' && [...text].length <= GROUP_LIMITS[key] &&
      (key !== 'programUrl' || validPageHref(text))) settings[key] = text;
  }
  const crops = record(saved.crops);
  const hiddenPhotos = Array.isArray(saved.hiddenPhotos) ? saved.hiddenPhotos : [];
  settings.hiddenPhotos = groupPhotos.filter(({ id }) => hiddenPhotos.includes(id)).map(({ id }) => id);
  for (const { id } of groupPhotos) {
    const { x, y, zoom } = record(crops[id]);
    if (integerIn(x, 0, 100) && integerIn(y, 0, 100) && integerIn(zoom, 100, 200)) settings.crops[id] = { x, y, zoom };
  }
  return { revision: integerIn(data.revision, 0, Number.MAX_SAFE_INTEGER) ? data.revision : 0, settings };
}
