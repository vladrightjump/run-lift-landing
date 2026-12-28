import type { NumeIcon } from '../../../shared/ui/Icon';
import { aziLaChisinau, dinCalendar, ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import { mutaZile } from '../../../shared/lib/zile';
import type { EcranAdmin } from '../data/stareCurenta';
import type { FelNoutate, Noutate } from './api';

type Descriere = {
  /** Ce urmează după nume. */
  fapt: string;
  semn: '+1' | '−1' | NumeIcon;
  /** Ecranul unde se vede faptul întreg. */
  ecran: EcranAdmin;
};

const FELURI: Record<FelNoutate, Descriere> = {
  vine: { fapt: 'vine la antrenament', semn: '+1', ecran: 'grup-prezente' },
  nu_mai_vine: { fapt: 'nu mai vine la antrenament', semn: '−1', ecran: 'grup-prezente' },
  proba: { fapt: 'vine la un antrenament de probă', semn: '+1', ecran: 'grup-probe' },
  intrebare: { fapt: 'are o întrebare', semn: 'mesaj', ecran: 'grup-probe' },
  vine_eveniment: { fapt: 'a răspuns „Vin” la eveniment', semn: '+1', ecran: 'participanti' },
  inscriere: { fapt: 's-a înscris la eveniment', semn: '+1', ecran: 'participanti' },
  renunt: { fapt: 'a renunțat la locul de la eveniment', semn: '−1', ecran: 'participanti' },
  asteptare: { fapt: 'e pe lista de așteptare', semn: 'ceas', ecran: 'participanti' },
  anunt: { fapt: 'vrea să afle când se deschid înscrierile', semn: 'mail', ecran: 'lansare' },
  giveaway: { fapt: 'participă la giveaway', semn: 'persoana', ecran: 'giveaway' },
  parere: { fapt: 'Părere nouă de la grup', semn: 'mesaj', ecran: 'grup-feedback' },
  obiectiv: { fapt: 'are un obiectiv nou', semn: 'tinta', ecran: 'grup-obiective' },
  mesaj: { fapt: 'v-a scris', semn: 'mesaj', ecran: 'grup-mesaje' },
  cont: { fapt: 'și-a făcut cont', semn: 'persoana', ecran: 'conturi' },
  cerere_grup: { fapt: 'cere acces în grup', semn: 'persoana', ecran: 'conturi' },
  cerere_online: { fapt: 'cere antrenamentele online', semn: 'persoana', ecran: 'conturi' },
};

/** Serverul poate ajunge înaintea site-ului: un fel pe care nu-l știm încă se sare. */
export const cunoscute = (randuri: Noutate[]) => randuri.filter((n) => Object.hasOwn(FELURI, n.fel));

export const semnulNoutatii = (n: Noutate) => FELURI[n.fel].semn;
export const ecranulNoutatii = (n: Noutate) => FELURI[n.fel].ecran;
export const titlulNoutatii = (n: Noutate) =>
  n.fel === 'parere' ? FELURI.parere.fapt : `${n.nume?.trim() || 'Cineva'} ${FELURI[n.fel].fapt}`;

const cati = (n: number, unu: string, multi: string) =>
  n === 1 ? `1 ${unu}` : `${n} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}${multi}`;

/** `cuTotal`: numărul e cel de acum, deci are sens doar cât noutatea e proaspătă. */
export const detaliulNoutatii = (n: Noutate, cuTotal = false): string => {
  if (n.fel === 'parere') return 'Anonimă';
  const inscrisi = n.fel === 'inscriere' || n.fel === 'renunt';
  return [
    n.text,
    n.antrenament && `${ziuaSaptamanii(n.antrenament)}, ${ziScurta(n.antrenament)}${n.ora ? `, ${n.ora}` : ''}`,
    n.editie !== null && `Ediția ${n.editie}`,
    cuTotal && n.total !== null && (inscrisi ? cati(n.total, 'înscris', 'înscriși') : n.total === 1 ? '1 vine' : `${n.total} vin`),
  ].filter(Boolean).join(' · ');
};

const ziLunga = dinCalendar({ weekday: 'long', day: 'numeric', month: 'long' });
/** „Azi”, „Ieri” sau „marți, 23 decembrie”. Cererile n-au zi: așteaptă un răspuns. */
export const numeleZilei = (zi: string | null, acum = Date.now()): string => {
  if (zi === null) return 'Așteaptă un răspuns';
  const azi = aziLaChisinau(acum);
  return zi === azi ? 'Azi' : zi === mutaZile(azi, -1) ? 'Ieri' : ziLunga(zi);
};

/** Pe zile, cu cererile deasupra. În aceeași zi, ce n-are oră stă primul. */
export const peZile = (randuri: Noutate[]): { zi: string | null; randuri: Noutate[] }[] => {
  const zile = new Map<string | null, Noutate[]>();
  for (const n of randuri) zile.set(n.zi, [...(zile.get(n.zi) ?? []), n]);
  return [...zile].map(([zi, ale]) => ({ zi, randuri: ale }))
    .sort((a, b) => (a.zi === null ? -1 : b.zi === null ? 1 : b.zi.localeCompare(a.zi)));
};

/** „5 vin la antrenament, 2 s-au înscris și încă 1”, pentru mai multe deodată. */
export const rezumatulNoutatilor = (randuri: Noutate[]): string => {
  const numara = (...feluri: FelNoutate[]) => randuri.filter((n) => feluri.includes(n.fel)).length;
  const antrenament = numara('vine', 'proba');
  const inscrieri = numara('inscriere', 'vine_eveniment');
  const pareri = numara('parere');
  const parti = [
    antrenament && `${antrenament} ${antrenament === 1 ? 'vine' : 'vin'} la antrenament`,
    inscrieri && `${inscrieri} la eveniment`,
    pareri && cati(pareri, 'părere', 'păreri'),
  ].filter(Boolean) as string[];
  const rest = randuri.length - antrenament - inscrieri - pareri;
  if (rest) parti.push(parti.length ? `încă ${rest}` : cati(rest, 'schimbare', 'schimbări'));
  return parti.join(' · ');
};
export const titlulRezumatului = (n: number) => cati(n, 'noutate', 'noutăți');
