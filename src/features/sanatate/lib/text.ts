import type { Training } from '../../../shared/lib/member';
import { bandaIncarcarii, fataDeBanda, fataDeObicei, procente, saptamanaDin, type Metrica, type Zi } from './zile';

const ZILE = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const LUNI = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const ziData = (z: Pick<Zi, 'nr' | 'luna'>) => `${z.nr} ${LUNI[z.luna]}`;
export const ziNume = (z: Pick<Zi, 'w'>) => ZILE[z.w];
export const ore = (minute: number) => `${Math.floor(minute / 60)} h ${String(Math.round(minute) % 60).padStart(2, '0')}`;
export const ceas = (h: number) => {
  const m = Math.min(1439, Math.round(h * 60));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const km = (v: number) => v.toFixed(1).replace('.', ',') + ' km';
const miiFmt = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 });
/** 1.188, cu punct la mii. */
export const mii = (v: number) => miiFmt.format(v);
/** Un cronometru: 4:56 sau 1:02:30. */
export const durata = (secunde: number) => {
  const s = Math.round(secunde), rest = `${String(Math.floor(s / 60) % 60).padStart(s < 3600 ? 1 : 2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return s < 3600 ? rest : `${Math.floor(s / 3600)}:${rest}`;
};
export const ritm = (secunde: number) => durata(secunde) + ' /km';
/** „1 minut”, „12 minute”, „20 de minute”. */
export const minute = (n: number) => n === 1 ? '1 minut' : `${n} ${n % 100 >= 20 || (n && n % 100 === 0) ? 'de ' : ''}minute`;

export const METRICI: Record<Metrica, { nume: string; arata: (v: number) => string; pas: number; treapta: (v: number) => string; interval: (b: [number, number]) => string }> = {
  somn: { nume: 'Somn', arata: ore, pas: 60, treapta: (v) => v / 60 + ' h', interval: ([a, b]) => `${ore(a)} – ${ore(b)}` },
  puls: { nume: 'Puls în repaus', arata: (v) => v + ' bpm', pas: 5, treapta: String, interval: ([a, b]) => `${a}–${b}` },
  hrv: { nume: 'HRV în somn', arata: (v) => v + ' ms', pas: 10, treapta: String, interval: ([a, b]) => `${a}–${b}` },
};
export const FATA_DE = { '-1': 'sub ce ai de obicei', 0: 'ca de obicei', 1: 'peste ce ai de obicei' };

/** Numele date de COROS treptelor de recuperare și de stres. */
export const numeRecuperare = (v: number) => v < 20 ? 'epuizat' : v < 70 ? 'obosit' : v < 90 ? 'normal' : 'odihnit';
export const numeStres = (v: number) => v <= 25 ? 'în repaus' : v <= 50 ? 'mic' : v <= 75 ? 'mediu' : 'mare';

/** Câte dintre valorile zilei arată oboseală. O recuperare sub 20% ajunge și singură. */
const slabe = (zile: Zi[], i: number) => {
  const { recovery = 100 } = zile[i].cifre;
  return [
    fataDeObicei(zile, 'somn', i) === -1, fataDeObicei(zile, 'puls', i) === 1, fataDeObicei(zile, 'hrv', i) === -1,
    recovery < 70, recovery < 20, fataDeBanda(zile[i].cifre) === 1,
  ].filter(Boolean).length;
};

export function titlulZilei(zile: Zi[], i: number, eAzi: boolean): { titlu: string; rezumat: string } {
  const z = zile[i], { recovery, load7 } = z.cifre, banda = bandaIncarcarii(z.cifre), fata = fataDeBanda(z.cifre);
  const parti = [
    z.somn !== null && `${ore(z.somn)} de somn`, z.puls !== null && `puls în repaus ${z.puls}`, z.hrv !== null && `HRV ${z.hrv} ms`,
    recovery !== undefined && `recuperare ${recovery}%`, load7 !== undefined && `încărcare ${load7} pe 7 zile` + (banda ? `, obișnuit ${banda[0]}–${banda[1]}` : ''),
  ].filter((p) => p !== false);
  if (!parti.length) {
    const antr = z.antr.map((a) => `${a.nume}, ${minute(a.minute)}`).join('; ');
    if (antr) return { titlu: eAzi ? 'Te-ai mișcat azi' : 'O zi cu mișcare', rezumat: `${antr}. Poartă ceasul și noaptea, ca să vezi cum te odihnești.` };
    if (z.inima) return { titlu: eAzi ? 'Ziua ta de până acum' : 'O zi fără antrenament', rezumat: 'Ceasul nu a înregistrat somnul. Poartă-l noaptea, ca să vezi cum te odihnești.' };
    return eAzi
      ? { titlu: 'Încă nu avem datele de azi', rezumat: 'Deschide aplicația ceasului pe telefon, ca ceasul să se sincronizeze, apoi revino aici.' }
      : { titlu: 'Nimic de la ceas', rezumat: 'În ziua asta ceasul nu a trimis nimic.' };
  }
  const somn = fataDeObicei(zile, 'somn', i), text = parti.join(', ');
  const titlu = slabe(zile, i) > 1 ? (eAzi ? 'O zi bună pentru ceva ușor' : 'Corpul cerea o zi ușoară')
    : somn === -1 ? 'Ai dormit mai puțin ca de obicei'
    : fataDeObicei(zile, 'puls', i) === 1 ? 'Pulsul e peste ce ai de obicei'
    : fataDeObicei(zile, 'hrv', i) === -1 ? 'HRV e sub ce ai de obicei'
    : fata === 1 ? 'Ai încărcat mai mult ca de obicei'
    : fata === -1 ? 'Ai loc pentru mai mult'
    : somn === 1 ? 'Ai dormit mai mult ca de obicei'
    : fata === 0 ? (eAzi ? 'Ești în ritmul tău' : 'O zi în ritmul tău')
    : (['somn', 'puls', 'hrv'] as const).every((m) => fataDeObicei(zile, m, i) === null) ? 'Încă învățăm ce e obișnuit pentru tine'
    : eAzi ? 'Ești în ritmul tău' : 'O zi în ritmul tău';
  return { titlu, rezumat: text[0].toUpperCase() + text.slice(1) + '.' };
}

export const STARI = ['Fără energie', 'Normal', 'În formă'] as const;
/** Starea propusă la deschidere; omul o schimbă, iar alegerea nu se salvează nicăieri. */
export const stareaDeStart = (zile: Zi[], i: number) => slabe(zile, i) > 1 ? 0 : 1;

export type Sfat = { titlu: string; motiv: string };
/** `h` e ora de acum, iar `usor` pulsul de la care efortul nu mai e ușor. */
export function sfatulDeAzi(zile: Zi[], stare: number, urmatoarele: Training[], h: number, usor?: number): Sfat {
  const azi = zile[zile.length - 1], ritmUsor = usor ? `Ține pulsul sub ${usor}, adică un ritm la care poți vorbi.` : 'Ține un ritm la care poți vorbi.';
  const urm = urmatoarele.find((t) => t.status === 'scheduled' && t.date >= azi.iso && !(t.date === azi.iso && Number(t.starts_at.slice(0, 2)) < h));
  if (azi.antr.length) return {
    titlu: 'Ajunge pe azi',
    motiv: `Ai deja ${azi.antr.map((a) => `${a.nume}, ${minute(a.minute)}`).join('; ')}. Restul zilei e pentru apă, mâncare și somn.`,
  };
  if (urm?.date === azi.iso) return {
    titlu: 'Azi e Run + Lift',
    motiv: `Începe la ${urm.starts_at.slice(0, 5)}. ` + (stare === 0 ? 'Dacă te simți la fel și atunci, mergi mai ușor sau sari peste.' : 'Până atunci ajunge o plimbare.'),
  };
  if (h >= 21) return { titlu: 'Culcă-te la timp', motiv: 'E târziu pentru antrenament. Poartă ceasul la noapte și vezi mâine aici cum ai dormit.' };
  const cand = urm && (Date.parse(urm.date) - Date.parse(azi.iso) === 86_400_000 ? 'mâine' : ZILE[new Date(urm.date + 'T12:00:00Z').getUTCDay()]);
  if (stare === 0) return {
    titlu: 'Plimbare de 20 de minute',
    motiv: `Atât ajunge azi. Alergarea poate aștepta până ${cand ? `${cand}, la Run + Lift` : 'mâine'}.`,
  };
  if (stare === 2) return {
    titlu: 'Aleargă ușor 40 de minute',
    motiv: `${ritmUsor} La final adaugă 6 accelerări de câte 20 de secunde.` + (cand ? ` Următorul Run + Lift e ${cand}.` : ''),
  };
  const efort = saptamanaDin(zile, azi.i).reduce<[number, number, number]>((s, z) => [s[0] + z.efort[0], s[1] + z.efort[1], s[2] + z.efort[2]], [0, 0, 0]);
  const acum = procente(efort)[0], cu30 = procente([efort[0] + 30, efort[1], efort[2]])[0];
  return {
    titlu: 'Aleargă ușor 30 de minute',
    motiv: (cu30 > acum && acum + efort[1] + efort[2] > 0 ? `Săptămâna asta ai mers ușor ${acum}% din timp. Cu încă 30 de minute ajungi la ${cu30}%. ` : '') + ritmUsor,
  };
}

export function sfatulZilei(z: Zi): Sfat {
  const a = z.antr.find((x) => x.grup) ?? z.antr[0];
  if (!a) return { titlu: 'Zi de pauză', motiv: z.inima ? 'Ceasul nu a înregistrat niciun antrenament.' : 'Nu avem un antrenament de la ceas în ziua asta.' };
  return {
    titlu: a.nume + (a.km ? ', ' + km(a.km) : ''),
    motiv: `${minute(a.minute)[0].toUpperCase()}${minute(a.minute).slice(1)}${a.bpm ? `, cu puls mediu ${a.bpm}` : ''}.`,
  };
}
