import { aziLaChisinau, dinCalendar, oraLaChisinau, ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';

/**
 * Cele șapte zile de pe cadranul homepage-ului, de azi încolo. Botul creează antrenamentul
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
  /** Antrenamentul zilei n-a început încă. */
  grupInainte: boolean;
  /** Ce arată cadranul că urmează în zi. Evenimentul trece înaintea antrenamentului obișnuit. */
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
    return { i, iso, grup, grupInainte, eveniment: peZi, urmeaza: peZi ? 'eveniment' : grupInainte ? 'grup' : null };
  });
}

/** Ziua pe care stă lupa la început: evenimentul, altfel următorul antrenament. */
export const ziuaDePornire = (zile: Zi[]) =>
  (zile.find((z) => z.urmeaza === 'eveniment') ?? zile.find((z) => z.urmeaza))?.i ?? 0;

export const minutulZilei = (z: Zi): number | null => (z.eveniment ?? z.grup)?.minut ?? null;

const dataLunga = dinCalendar({ day: 'numeric', month: 'long' });
const mare = (text: string) => text[0].toUpperCase() + text.slice(1);
export const ceasul = (minut: number) => `${String(Math.floor(minut / 60)).padStart(2, '0')}:${String(minut % 60).padStart(2, '0')}`;
export const litera = (z: Zi) => ziuaSaptamanii(z.iso)[0].toUpperCase();
export const nrZilei = (z: Zi) => Number(z.iso.slice(8));

function peste(z: Zi, minutAcum: number): string {
  if (!z.urmeaza) return z.grup ? 'gata pe azi' : 'fără antrenament';
  if (z.eveniment?.inCurs) return 'acum';
  if (z.i === 1) return 'mâine';
  if (z.i === 2) return 'poimâine';
  if (z.i > 2) return `peste ${z.i} zile`;
  const ore = Math.round((minutulZilei(z)! - minutAcum) / 60);
  return ore < 1 ? 'în mai puțin de o oră' : ore === 1 ? 'peste o oră' : `peste ${ore}${ore >= 20 ? ' de' : ''} ore`;
}

/** Textele unei zile: cele din mijlocul cadranului și cele de lângă el. */
export function descrie(zile: Zi[], ales: number, acum: number, program: string) {
  const z = zile[ales], minut = z.urmeaza && minutulZilei(z), nume = ziuaSaptamanii(z.iso);
  const urmator = zile.find((x) => x.grupInainte), dupa = zile.find((x) => x.i > ales && x.grupInainte);
  return {
    zi: z.i ? mare(nume) : 'Azi',
    cifra: minut === null ? String(nrZilei(z)) : ceasul(minut),
    peste: peste(z, minutul(acum)),
    scurt: `${z.i ? mare(nume) : 'Azi'}, ${ziScurta(z.iso)}`,
    data: `${z.i ? mare(nume) : `Azi, ${nume}`}, ${dataLunga(z.iso)}${minut === null ? '' : `, ora ${ceasul(minut)}`}`,
    titlu: z.urmeaza === 'eveniment' ? z.eveniment!.nume
      : z.urmeaza ? (z === urmator ? 'Următorul antrenament' : 'Antrenament în grup')
        : z.i ? 'Nu e antrenament' : z.grup ? 'Azi nu mai e antrenament' : 'Azi nu e antrenament',
    text: z.urmeaza ? z.grup?.loc ?? program : dupa ? `Următorul antrenament e ${ziuaSaptamanii(dupa.iso)}, la ${ceasul(dupa.grup!.minut)}.` : program,
  };
}
