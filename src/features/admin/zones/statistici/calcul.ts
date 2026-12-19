/**
 * Statisticile de ansamblu: tot istoricul grupului din parc și al edițiilor,
 * nu o fereastră de 30/90/365 de zile ca „Istoric și analiză".
 *
 * Pur: primește ce au adus deja `admin_sala_date` (antrenamentele și
 * răspunsurile din ultimele ~800 de zile) și listele de înscriși ale fiecărei
 * ediții. Fără cereri, fără stare — se testează direct.
 *
 * „A venit" la un antrenament = răspuns „Vin" (sau bifat de mână, din admin ori
 * cu /prezenta din Telegram) la un antrenament neanulat, deja ținut. Organizatorii
 * (`is_admin`) nu intră în cifre, ca pe „Istoric și analiză".
 */

export type AntrenamentStat = { id: string; session_date: string; status: string };
export type RaspunsStat = { session_id: string; member_id: string; response: 'yes' | 'no' };
export type MembruStat = { id: string; full_name: string; is_admin: boolean; status: string };
export type InscrisStat = { email: string; nume: string; editie: number; prezent?: boolean | null };

const ZILE = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const LUNI = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const lunaScurta = (ym: string) => `${LUNI[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
export const dataScurtaAn = (iso: string) => `${Number(iso.slice(8, 10))} ${LUNI[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const ziuaSaptamanii = (iso: string) => new Date(iso + 'T00:00:00Z').getUTCDay();
const luna = (iso: string) => iso.slice(0, 7);
const rotunjit = (n: number) => Math.round(n * 10) / 10;

/** Luni consecutive de la prima la ultima, inclusiv cele fără niciun antrenament. */
const luniIntre = (prima: string, ultima: string): string[] => {
  const out: string[] = [];
  let y = Number(prima.slice(0, 4));
  let m = Number(prima.slice(5, 7));
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    out.push(ym);
    if (ym >= ultima) return out;
    m += 1;
    if (m === 13) { m = 1; y += 1; }
  }
};

export type Grupare = 'luna' | 'saptamana';

/** Ce intră în cifrele grupului. Lipsă = tot. */
export type FiltruGrup = {
  /** `YYYY-MM-DD`, inclusiv. */
  de?: string | null;
  pana?: string | null;
  /** Zilele săptămânii (0 = duminică). Gol = toate. */
  zile?: number[];
  /** `activi` = doar cine e membru activ acum. */
  membri?: 'toti' | 'activi';
  /** Organizatorii (`is_admin`) intră și ei. Implicit nu, ca pe „Istoric și analiză". */
  organizatori?: boolean;
};

export type PerioadaGrup = {
  /** `YYYY-MM` pentru o lună, data de luni pentru o săptămână. */
  cheie: string;
  eticheta: string;
  antrenamente: number;
  prezente: number;
  /** Media oamenilor la un antrenament; 0 într-o perioadă fără antrenamente. */
  medie: number;
  /** Oameni diferiți veniți cel puțin o dată. */
  oameni: number;
  /** Au venit prima dată (din tot istoricul) în perioada asta. */
  noi: number;
  /** Ultima lor venire (din tot istoricul) a fost în perioada asta; 0 pentru ultima perioadă. */
  pierduti: number;
  sesiuni: { id: string; data: string; oameni: number }[];
};

type MembruLoial = { id: string; nume: string; prezente: number; prima: string; ultima: string; serie: number };

export type StatisticiGrup = {
  antrenamente: number;
  prezente: number;
  oameni: number;
  medie: number;
  prima: string | null;
  /** Toate antrenamentele din filtru, cele mai pline primele. */
  topAntrenamente: { id: string; data: string; oameni: number }[];
  perioade: PerioadaGrup[];
  ceaMaiBuna: PerioadaGrup | null;
  zile: { zi: string; antrenamente: number; medie: number }[];
  /** Toți cei veniți în filtru, cei mai constanți primii. */
  loiali: MembruLoial[];
  /** Dintre cei veniți prima dată acum peste 30 de zile, câți au mai venit. */
  retentie: { noi: number; revenitDupaO_luna: number; activi: number } | null;
};

const lunesi = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};
const plusZile = (iso: string, n: number) =>
  new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Săptămâni consecutive (data de luni), de la prima la ultima. */
const saptamaniIntre = (prima: string, ultima: string): string[] => {
  const out: string[] = [];
  for (let s = lunesi(prima); s <= lunesi(ultima); s = plusZile(s, 7)) out.push(s);
  return out;
};

/** Cea mai lungă serie de săptămâni la rând cu cel puțin o venire; săptămânile fără antrenament nu rup seria. */
const ceaMaiLungaSerie = (ale: string[], saptamaniTinute: string[]): number => {
  const mele = new Set(ale.map(lunesi));
  let best = 0;
  let run = 0;
  for (const s of saptamaniTinute) {
    if (mele.has(s)) { run += 1; best = Math.max(best, run); } else run = 0;
  }
  return best;
};

export const statisticiGrup = (
  antrenamente: AntrenamentStat[],
  raspunsuri: RaspunsStat[],
  membri: MembruStat[],
  azi: string,
  filtru: FiltruGrup = {},
  grupare: Grupare = 'luna',
): StatisticiGrup => {
  // Tot istoricul ținut: de aici vin „prima dată" și „ultima dată" ale fiecăruia.
  const tinuteToate = antrenamente
    .filter((a) => a.status !== 'cancelled' && a.session_date <= azi)
    .sort((a, b) => a.session_date.localeCompare(b.session_date));
  const zileAlese = filtru.zile?.length ? new Set(filtru.zile) : null;
  const tinute = tinuteToate.filter((a) =>
    (!filtru.de || a.session_date >= filtru.de) &&
    (!filtru.pana || a.session_date <= filtru.pana) &&
    (!zileAlese || zileAlese.has(ziuaSaptamanii(a.session_date))));
  const dataLui = new Map(tinuteToate.map((a) => [a.id, a.session_date]));
  const inFiltru = new Set(tinute.map((a) => a.id));
  const sportivi = new Map(membri
    .filter((m) => (filtru.organizatori || !m.is_admin) && (filtru.membri !== 'activi' || m.status === 'active'))
    .map((m) => [m.id, m]));

  const toate: { membru: string; data: string; sesiune: string }[] = [];
  const vazute = new Set<string>();
  for (const r of raspunsuri) {
    const data = dataLui.get(r.session_id);
    const cheie = r.session_id + '|' + r.member_id;
    if (r.response !== 'yes' || !data || !sportivi.has(r.member_id) || vazute.has(cheie)) continue;
    vazute.add(cheie);
    toate.push({ membru: r.member_id, data, sesiune: r.session_id });
  }
  const vizite = toate.filter((v) => inFiltru.has(v.sesiune));

  const primaVenire = new Map<string, string>();
  const ultimaVenire = new Map<string, string>();
  for (const v of toate) {
    if (!primaVenire.has(v.membru) || v.data < primaVenire.get(v.membru)!) primaVenire.set(v.membru, v.data);
    if (!ultimaVenire.has(v.membru) || v.data > ultimaVenire.get(v.membru)!) ultimaVenire.set(v.membru, v.data);
  }

  const peSesiune = new Map<string, number>();
  for (const v of vizite) peSesiune.set(v.sesiune, (peSesiune.get(v.sesiune) ?? 0) + 1);

  const peMembru = new Map<string, string[]>();
  for (const v of vizite) peMembru.set(v.membru, [...(peMembru.get(v.membru) ?? []), v.data]);
  for (const lista of peMembru.values()) lista.sort();

  const cheieLui = grupare === 'luna' ? luna : lunesi;
  const chei = !tinute.length ? []
    : grupare === 'luna'
      ? luniIntre(luna(tinute[0].session_date), luna(tinute[tinute.length - 1].session_date))
      : saptamaniIntre(tinute[0].session_date, tinute[tinute.length - 1].session_date);
  const ultimaCheie = chei.at(-1);
  const perioade: PerioadaGrup[] = chei.map((cheie) => {
    const sesiuni = tinute.filter((a) => cheieLui(a.session_date) === cheie);
    const ale = vizite.filter((v) => cheieLui(v.data) === cheie);
    const aiLor = new Set(ale.map((v) => v.membru));
    return {
      cheie,
      eticheta: grupare === 'luna' ? lunaScurta(cheie) : `${Number(cheie.slice(8, 10))} ${LUNI[Number(cheie.slice(5, 7)) - 1]}`,
      antrenamente: sesiuni.length,
      prezente: ale.length,
      medie: sesiuni.length ? rotunjit(ale.length / sesiuni.length) : 0,
      oameni: aiLor.size,
      noi: [...aiLor].filter((id) => cheieLui(primaVenire.get(id)!) === cheie).length,
      pierduti: cheie === ultimaCheie ? 0 : [...aiLor].filter((id) => cheieLui(ultimaVenire.get(id)!) === cheie).length,
      sesiuni: sesiuni.map((a) => ({ id: a.id, data: a.session_date, oameni: peSesiune.get(a.id) ?? 0 })),
    };
  });

  const ceaMaiBuna = perioade.reduce<PerioadaGrup | null>(
    (best, l) => (l.antrenamente && (!best || l.medie > best.medie) ? l : best), null);

  const zile = [1, 2, 3, 4, 5, 6, 0]
    .map((zi) => {
      const sesiuni = tinute.filter((a) => ziuaSaptamanii(a.session_date) === zi);
      const total = sesiuni.reduce((n, a) => n + (peSesiune.get(a.id) ?? 0), 0);
      return { zi: ZILE[zi], antrenamente: sesiuni.length, medie: sesiuni.length ? rotunjit(total / sesiuni.length) : 0 };
    })
    .filter((z) => z.antrenamente > 0);

  const saptamani = [...new Set(tinute.map((a) => lunesi(a.session_date)))].sort();
  const loiali = [...peMembru]
    .map(([id, ale]) => ({
      id,
      nume: sportivi.get(id)!.full_name,
      prezente: ale.length,
      prima: ale[0],
      ultima: ale[ale.length - 1],
      serie: ceaMaiLungaSerie(ale, saptamani),
    }))
    .sort((a, b) => b.prezente - a.prezente || b.serie - a.serie || a.nume.localeCompare(b.nume, 'ro'));

  // Retenția, pe cei veniți în filtru: au început (în tot istoricul) acum peste 30 de zile.
  const prag = plusZile(azi, -30);
  const veterani = [...peMembru.keys()].filter((id) => primaVenire.get(id)! < prag);
  const toateDatele = new Map<string, string[]>();
  for (const v of toate) toateDatele.set(v.membru, [...(toateDatele.get(v.membru) ?? []), v.data]);
  const retentie = veterani.length
    ? {
        noi: veterani.length,
        revenitDupaO_luna: veterani.filter((id) => {
          const prima = primaVenire.get(id)!;
          const limita = plusZile(prima, 30);
          return toateDatele.get(id)!.some((d) => d > prima && d <= limita);
        }).length,
        activi: veterani.filter((id) => ultimaVenire.get(id)! >= prag).length,
      }
    : null;

  return {
    antrenamente: tinute.length,
    prezente: vizite.length,
    oameni: peMembru.size,
    medie: tinute.length ? rotunjit(vizite.length / tinute.length) : 0,
    prima: tinute[0]?.session_date ?? null,
    topAntrenamente: tinute
      .map((a) => ({ id: a.id, data: a.session_date, oameni: peSesiune.get(a.id) ?? 0 }))
      .sort((a, b) => b.oameni - a.oameni || a.data.localeCompare(b.data)),
    perioade,
    ceaMaiBuna,
    zile,
    loiali,
    retentie,
  };
};

type EditieStat = {
  editie: number;
  inscrisi: number;
  /** `null` cât timp nimeni n-a fost bifat la check-in în ediția asta. */
  prezenti: number | null;
  /** Înscriși care mai fuseseră la o ediție anterioară. */
  revenire: number;
  noi: number;
};

export type StatisticiEvenimente = {
  editii: EditieStat[];
  inscrieri: number;
  oameni: number;
  /** Oameni la cel puțin două ediții. */
  revin: number;
  record: EditieStat | null;
  /** Cei mai fideli: la câte ediții alese au fost (cel puțin două). */
  fideli: { nume: string; editii: number }[];
};

/** Emailul normalizat; fără email, numele (un rând fără niciunul nu se poate lega). */
const persoana = (r: InscrisStat) => r.email.trim().toLowerCase() || 'nume:' + r.nume.trim().toLowerCase();

/**
 * `alese` = edițiile din cifre (gol sau lipsă = toate). „Noi" și „reveniți" se
 * judecă tot pe istoricul întreg: cine a fost la ediția 2 rămâne „revenit" la 5,
 * chiar dacă ediția 2 nu e aleasă.
 */
export const statisticiEvenimente = (inscrisi: InscrisStat[], alese: number[] = []): StatisticiEvenimente => {
  const numere = [...new Set(inscrisi.map((r) => r.editie))].sort((a, b) => a - b);
  const ales = (e: number) => !alese.length || alese.includes(e);
  const vazuti = new Set<string>();
  const editiiPePersoana = new Map<string, { nume: string; editii: Set<number> }>();
  const editii = numere.map((editie) => {
    const ale = inscrisi.filter((r) => r.editie === editie);
    const chei = [...new Set(ale.map(persoana))];
    const revenire = chei.filter((k) => vazuti.has(k)).length;
    for (const r of ale) {
      const k = persoana(r);
        if (!ales(editie)) continue;
      const p = editiiPePersoana.get(k) ?? { nume: r.nume.trim(), editii: new Set<number>() };
      p.editii.add(editie);
      editiiPePersoana.set(k, p);
    }
    for (const k of chei) vazuti.add(k);
    const bifati = ale.filter((r) => r.prezent === true || r.prezent === false);
    return {
      editie,
      inscrisi: ale.length,
      prezenti: bifati.length ? ale.filter((r) => r.prezent === true).length : null,
      revenire,
      noi: chei.length - revenire,
    };
  });
  const persoane = [...editiiPePersoana.values()];
  const alesele = editii.filter((e) => ales(e.editie));
  return {
    editii: alesele,
    inscrieri: alesele.reduce((n, e) => n + e.inscrisi, 0),
    oameni: persoane.length,
    revin: persoane.filter((p) => p.editii.size >= 2).length,
    record: alesele.reduce<EditieStat | null>((best, e) => (!best || e.inscrisi > best.inscrisi ? e : best), null),
    fideli: persoane
      .filter((p) => p.editii.size >= 2)
      .map((p) => ({ nume: p.nume, editii: p.editii.size }))
      .sort((a, b) => b.editii - a.editii || a.nume.localeCompare(b.nume, 'ro')),
  };
};
