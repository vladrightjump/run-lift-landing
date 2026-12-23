/**
 * Textele ediției de pe landing și din înscriere, scrise din `/admin` → Eveniment →
 * „Textele paginii” și ținute în documentul ediției, sub `texts`.
 *
 * Valorile implicite sunt textele de dinainte ca ele să fie editabile. Un document
 * publicat fără `texts`, sau cu un câmp gol, le arată pe acestea: pagina nu rămâne
 * niciodată fără titlu.
 */

/** O etapă din „Formatul”: RUN, LIFT, REPEAT. */
export type FormatStep = {
  /** Eticheta filei. */
  name: string;
  /** Fraza de deschidere a panoului. */
  intro: string;
  /** Detalii scurte, câte unul pe rând. */
  details: string[];
};

export type EventTexts = {
  /** Titlul mare din capul paginii. Ultimul cuvânt e colorat. */
  heroTitle: string;
  heroDescription: string;
  formatIntro: string;
  /** Mereu trei: fotografiile etapelor sunt legate de poziție. */
  steps: [FormatStep, FormatStep, FormatStep];
  /** „Pe scurt”, lângă formular și pe `/inscriere`. */
  summary: string[];
};

/** Peste atât, titlul nu mai încape pe primul ecran al unui telefon. */
export const MAX_HERO_TITLE = 40;

/** Fără cifre inventate (distanțe, număr de stații): textele rămân calitative. */
export const DEFAULT_TEXTS: EventTexts = {
  heroTitle: 'Hyrox Trial.',
  heroDescription:
    'Cursă în stil HYROX în aer liber: alergare combinată cu stații funcționale, contra ' +
    'cronometru, în ritmul tău. Stațiile și greutățile se adaptează nivelului tău.',
  formatIntro:
    'Aleargă. Ridică. Repetă. Segmente de alergare alternate cu stații de exerciții funcționale, în ' +
    'stil HYROX. Fără trucuri: doar tu, cronometrul și traseul. Stațiile și greutățile se adaptează ' +
    'nivelului tău de către antrenori la fața locului.',
  steps: [
    {
      name: 'RUN',
      intro: 'Alergarea leagă stațiile între ele. Același traseu pentru toți, prin parc.',
      details: [
        'Segmente de alergare între stații, nu o cursă lungă dintr-o bucată.',
        'Ritmul îl alegi tu: contează să ajungi, nu să sprintezi.',
        'Traseul e același pentru toți participanții.',
      ],
    },
    {
      name: 'LIFT',
      intro: 'La fiecare stație, un exercițiu funcțional: forță, împins, tras, cărat.',
      details: [
        'Mișcări simple, pe care le recunoști din sală.',
        'Antrenorii adaptează greutățile nivelului tău, la fața locului.',
        'Nu ai nevoie de experiență în competiții ca să termini.',
      ],
    },
    {
      name: 'REPEAT',
      intro: 'Alternezi alergarea cu stațiile până la finish, contra cronometru.',
      details: [
        'Contează timpul total, de la start până treci linia de sosire.',
        'Deschis oricui, indiferent de nivel.',
        'Adu apă pentru hidratare și bună dispoziție.',
      ],
    },
  ],
  summary: [
    'Stațiile și greutățile se adaptează nivelului tău',
    'Deschis oricui, indiferent de nivel',
    'Adu cu tine: apă pentru hidratare și bună dispoziție',
  ],
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const text = (raw: unknown, implicit: string): string =>
  typeof raw === 'string' && raw.trim() ? raw.trim() : implicit;

const randuri = (raw: unknown, implicite: string[]): string[] => {
  const pline = Array.isArray(raw)
    ? raw.filter((r): r is string => typeof r === 'string').map((r) => r.trim()).filter(Boolean)
    : [];
  return pline.length > 0 ? pline : [...implicite];
};

/** `texts` din document, câmp cu câmp: ce lipsește sau e gol cade pe textul implicit. */
export const parseTexts = (raw: unknown): EventTexts => {
  const t = isRecord(raw) ? raw : {};
  const etape = Array.isArray(t.steps) ? t.steps : [];
  const etapa = (i: 0 | 1 | 2): FormatStep => {
    const e = isRecord(etape[i]) ? etape[i] : {};
    const implicita = DEFAULT_TEXTS.steps[i];
    return {
      name: text(e.name, implicita.name),
      intro: text(e.intro, implicita.intro),
      details: randuri(e.details, implicita.details),
    };
  };
  return {
    heroTitle: text(t.heroTitle, DEFAULT_TEXTS.heroTitle),
    heroDescription: text(t.heroDescription, DEFAULT_TEXTS.heroDescription),
    formatIntro: text(t.formatIntro, DEFAULT_TEXTS.formatIntro),
    steps: [etapa(0), etapa(1), etapa(2)],
    summary: randuri(t.summary, DEFAULT_TEXTS.summary),
  };
};
