import { aziLaChisinau, dinCalendar, oraLaChisinau, ziuaSaptamanii } from '../../../shared/lib/formatare';

/**
 * Cele șapte zile de pe pista homepage-ului, de azi încolo. Botul creează antrenamentul
 * abia cu câteva zile înainte, deci restul săptămânii se citește din textul programului
 * („Marți și joi, de la 06:10"), același pe care îl scrie organizatorul în admin.
 */
const ZILE_IN_TEXT = /\b(?:(dumini)c[aă]|(lun)(?:i|ea)|(mart)(?:i|ea)|(miercur)(?:i|ea)|(joi)a?|(viner)(?:i|ea)|(samb)ata)\b/g;
/** Ora de început; cea de sfârșit („06:10–07:30") e citită odată cu ea și lăsată deoparte. */
const ORE_IN_TEXT = /\b([01]?\d|2[0-3]):([0-5]\d)\b(?:\s*(?:[-–\u2014]|pana(?: la)?)\s*\d{1,2}:\d{2}\b)?/g;
const minutul = (ms: number) => Math.round(oraLaChisinau(ms) * 60);

/** Ziua săptămânii (0 = duminică) și minutul la care începe antrenamentul ei. */
export function programul(text: string): Map<number, number> {
  const simplu = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ore = [...simplu.matchAll(ORE_IN_TEXT)].map((m) => ({ loc: m.index, minut: Number(m[1]) * 60 + Number(m[2]) }));
  const zile = [...simplu.matchAll(ZILE_IN_TEXT)].map((m) => ({ loc: m.index, sfarsit: m.index + m[0].length, w: m.slice(1).findIndex(Boolean) }));
  const program = new Map<number, number>();
  if (!ore.length || !zile.length) return program;
  // Ora stă de obicei după zi; „06:10, marți" o are înainte.
  const inaintea = ore[0].loc < zile[0].loc;
  zile.forEach(({ loc, w }, i) => {
    const minut = (inaintea ? ore.filter((o) => o.loc < loc).pop()! : ore.find((o) => o.loc > loc) ?? ore[ore.length - 1]).minut;
    const inainte = zile[i - 1];
    // „luni–vineri" și „de luni până vineri" cuprind și zilele dintre ele.
    if (inainte && /^\s*(?:[-–\u2014]|pana(?: la)?)\s*$/.test(simplu.slice(inainte.sfarsit, loc))) {
      for (let z = inainte.w; z !== w; z = (z + 1) % 7) program.set(z, minut);
    }
    program.set(w, minut);
  });
  return program;
}

export type Eveniment = { nume: string; start: number; inCurs: boolean };
export type Zi = {
  /** Câte zile sunt până la ea; 0 e azi. */
  i: number; iso: string;
  grup: { minut: number; loc: string | null } | null;
  eveniment: { minut: number; nume: string; inCurs: boolean } | null;
  /** Ce arată pista că urmează în zi. Evenimentul trece înaintea antrenamentului obișnuit. */
  urmeaza: 'eveniment' | 'grup' | null;
};

export function saptamana({ acum, program, sesiune, eveniment }: {
  acum: number; program: string; sesiune: { starts_at: string; location: string } | null; eveniment: Eveniment | null;
}): Zi[] {
  const orar = programul(program), azi = aziLaChisinau(acum), minutAcum = minutul(acum);
  const inceput = sesiune && Date.parse(sesiune.starts_at);
  const ziSesiune = inceput && aziLaChisinau(inceput);
  return Array.from({ length: 7 }, (_, i) => {
    const data = new Date(azi + 'T12:00:00Z');
    data.setUTCDate(data.getUTCDate() + i);
    const iso = data.toISOString().slice(0, 10), minut = orar.get(data.getUTCDay());
    const trecut = i === 0 && minut !== undefined && minut <= minutAcum;
    let grup: Zi['grup'] = null;
    if (inceput && iso === ziSesiune) grup = { minut: minutul(inceput), loc: sesiune.location };
    // Botul știe care e următorul antrenament: zilele din program dinaintea lui nu se țin.
    else if (minut !== undefined && (!ziSesiune || iso > ziSesiune || trecut)) grup = { minut, loc: null };
    const peZi = eveniment && aziLaChisinau(eveniment.start) === iso ? { minut: minutul(eveniment.start), nume: eveniment.nume, inCurs: eveniment.inCurs } : null;
    const grupInainte = grup !== null && !(i === 0 && grup.minut <= minutAcum);
    return { i, iso, grup, eveniment: peZi, urmeaza: peZi ? 'eveniment' : grupInainte ? 'grup' : null };
  });
}

/** Ziua aleasă la început: evenimentul, altfel următorul antrenament. */
export const ziuaDePornire = (zile: Zi[]) =>
  (zile.find((z) => z.urmeaza === 'eveniment') ?? zile.find((z) => z.urmeaza))?.i ?? 0;

const minutulZilei = (z: Zi): number => (z.eveniment ?? z.grup)!.minut;
/** Momentul unui minut dintr-o zi de la Chișinău. Fusul e cel de la prânzul zilei, deci ține și de ora de vară. */
function momentul(iso: string, minut: number) {
  const amiaza = Date.parse(iso + 'T12:00:00Z');
  return amiaza + (minut / 60 - oraLaChisinau(amiaza)) * 3_600_000;
}

const dataLunga = dinCalendar({ day: 'numeric', month: 'long' });
const mare = (text: string) => text[0].toUpperCase() + text.slice(1);
const ceasul = (minut: number) => `${String(Math.floor(minut / 60)).padStart(2, '0')}:${String(minut % 60).padStart(2, '0')}`;

/** Ce scrie pe butonul zilei: ziua și, dacă urmează ceva, ora. */
export function eticheta(z: Zi) {
  const zi = z.i ? mare(ziuaSaptamanii(z.iso)).slice(0, 3) : 'Azi', nr = String(Number(z.iso.slice(8)));
  return z.urmeaza ? { sus: `${zi} ${nr}`, jos: ceasul(minutulZilei(z)) } : { sus: zi, jos: nr };
}

export const dataZilei = (z: Zi) =>
  `${z.i ? mare(ziuaSaptamanii(z.iso)) : `Azi, ${ziuaSaptamanii(z.iso)}`}, ${dataLunga(z.iso)}${z.urmeaza ? `, ora ${ceasul(minutulZilei(z))}` : ''}`;

/** Ce spune mijlocul pistei despre ziua aleasă. Locul, detaliile și butonul evenimentului vin din configurația lui. */
export function descrie(zile: Zi[], ales: number) {
  const z = zile[ales], dupa = zile.find((x) => x.i > ales && x.urmeaza), tinta = z.urmeaza ? z : dupa;
  return {
    data: dataZilei(z),
    titlu: z.urmeaza === 'eveniment' ? z.eveniment!.nume
      : z.urmeaza ? 'Forță și cardio în grup'
        : !z.i && z.grup ? 'Azi nu mai e antrenament' : 'Zi fără antrenament în grup',
    detalii: z.urmeaza ? ['Poți veni singur la probă', 'Ia cu tine: apă']
      : dupa ? [`Urmează ${ziuaSaptamanii(dupa.iso)}, ${ceasul(minutulZilei(dupa))}`, dupa.urmeaza === 'eveniment' ? 'Eveniment' : 'Antrenament în grup'] : [],
    numara: tinta ? { text: z.urmeaza ? 'Începe în' : 'Următorul începe în', pana: momentul(tinta.iso, minutulZilei(tinta)) } : null,
  };
}

/**
 * Următorul antrenament al grupului: cel știut de bot, altfel primul din textul programului.
 * Botul tace cât timp probele sunt oprite, dar grupul se antrenează și atunci.
 */
export function urmatorulAntrenament(zile: Zi[], sesiune: { starts_at: string } | null, acum: number): number | null {
  if (sesiune) return Date.parse(sesiune.starts_at);
  return zile.flatMap((z) => z.grup ? [momentul(z.iso, z.grup.minut)] : []).find((start) => start > acum) ?? null;
}

/** „Mâine, 06:10” cu „marți, 29 decembrie”, iar mai încolo „Marți, 06:10” cu „29 decembrie”. */
export function candIncepe(start: number, acum: number) {
  const iso = aziLaChisinau(start), zi = ziuaSaptamanii(iso);
  const peste = Math.round((Date.parse(iso) - Date.parse(aziLaChisinau(acum))) / 86_400_000);
  const apropiat = ['Azi', 'Mâine'][peste], data = dataLunga(iso);
  return { scurt: `${apropiat ?? mare(zi)}, ${ceasul(minutul(start))}`, data: apropiat ? `${zi}, ${data}` : data };
}

const cate = (n: number, una: string, multe: string) => n === 1 ? una : `${n}${n >= 20 ? ' de' : ''} ${multe}`;
/** Cât a rămas: „4 zile 18 ore”, iar din ultima zi ceasul, cu secunde. */
export function ramas(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), ore = Math.floor(s / 3600), zile = Math.floor(ore / 24);
  if (zile) return [cate(zile, '1 zi', 'zile'), ore % 24 && cate(ore % 24, '1 oră', 'ore')].filter(Boolean).join(' ');
  return [ore, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
