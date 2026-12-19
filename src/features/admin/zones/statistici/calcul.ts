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

export const lunaScurta = (ym: string) => `${LUNI[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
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

export type LunaGrup = {
  luna: string;
  antrenamente: number;
  prezente: number;
  /** Media oamenilor la un antrenament; 0 într-o lună fără antrenamente. */
  medie: number;
  /** Oameni diferiți veniți cel puțin o dată în lună. */
  oameni: number;
  /** Au venit prima dată în luna asta. */
  noi: number;
  /** Ultima venire a fost în luna dinainte și n-au mai venit de atunci (doar pentru lunile încheiate). */
  pierduti: number;
};

type MembruLoial = { id: string; nume: string; prezente: number; prima: string; ultima: string; serie: number };

export type StatisticiGrup = {
  antrenamente: number;
  prezente: number;
  oameni: number;
  medie: number;
  prima: string | null;
  topAntrenamente: { id: string; data: string; oameni: number }[];
  luni: LunaGrup[];
  ceaMaiBunaLuna: LunaGrup | null;
  zile: { zi: string; antrenamente: number; medie: number }[];
  loiali: MembruLoial[];
  /** Dintre cei veniți prima dată acum 1–3 luni, câți mai vin. */
  retentie: { noi: number; revenitDupaO_luna: number; activi: number } | null;
};

const lunesi = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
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
): StatisticiGrup => {
  const tinute = antrenamente
    .filter((a) => a.status !== 'cancelled' && a.session_date <= azi)
    .sort((a, b) => a.session_date.localeCompare(b.session_date));
  const dataLui = new Map(tinute.map((a) => [a.id, a.session_date]));
  const sportivi = new Map(membri.filter((m) => !m.is_admin).map((m) => [m.id, m]));

  const vizite: { membru: string; data: string; sesiune: string }[] = [];
  const vazute = new Set<string>();
  for (const r of raspunsuri) {
    const data = dataLui.get(r.session_id);
    const cheie = r.session_id + '|' + r.member_id;
    if (r.response !== 'yes' || !data || !sportivi.has(r.member_id) || vazute.has(cheie)) continue;
    vazute.add(cheie);
    vizite.push({ membru: r.member_id, data, sesiune: r.session_id });
  }

  const peSesiune = new Map<string, number>();
  for (const v of vizite) peSesiune.set(v.sesiune, (peSesiune.get(v.sesiune) ?? 0) + 1);

  const peMembru = new Map<string, string[]>();
  for (const v of vizite) peMembru.set(v.membru, [...(peMembru.get(v.membru) ?? []), v.data]);
  for (const lista of peMembru.values()) lista.sort();

  const primaVenire = new Map([...peMembru].map(([id, l]) => [id, l[0]]));
  const ultimaVenire = new Map([...peMembru].map(([id, l]) => [id, l[l.length - 1]]));

  const lunaCurenta = luna(azi);
  const luni: LunaGrup[] = tinute.length
    ? luniIntre(luna(tinute[0].session_date), luna(tinute[tinute.length - 1].session_date)).map((ym) => {
        const sesiuni = tinute.filter((a) => luna(a.session_date) === ym);
        const ale = vizite.filter((v) => luna(v.data) === ym);
        const incheiata = ym < lunaCurenta;
        return {
          luna: ym,
          antrenamente: sesiuni.length,
          prezente: ale.length,
          medie: sesiuni.length ? rotunjit(ale.length / sesiuni.length) : 0,
          oameni: new Set(ale.map((v) => v.membru)).size,
          noi: [...primaVenire.values()].filter((d) => luna(d) === ym).length,
          pierduti: incheiata ? [...ultimaVenire.values()].filter((d) => luna(d) === ym).length : 0,
        };
      })
    : [];
  // „Pierduți" are sens doar dacă după luna aceea au mai fost antrenamente.
  const ultimaLunaTinuta = luni.at(-1)?.luna;
  for (const l of luni) if (l.luna === ultimaLunaTinuta) l.pierduti = 0;

  const ceaMaiBunaLuna = luni.reduce<LunaGrup | null>(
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
    .sort((a, b) => b.prezente - a.prezente || b.serie - a.serie || a.nume.localeCompare(b.nume, 'ro'))
    .slice(0, 10);

  // Retenția: cine a venit prima dată în lunile încheiate de dinaintea ultimelor 30 de zile.
  const prag = new Date(new Date(azi + 'T00:00:00Z').getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const veterani = [...peMembru].filter(([, l]) => l[0] < prag);
  const retentie = veterani.length
    ? {
        noi: veterani.length,
        revenitDupaO_luna: veterani.filter(([, l]) => {
          const limita = new Date(new Date(l[0] + 'T00:00:00Z').getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
          return l.some((d) => d > l[0] && d <= limita);
        }).length,
        activi: veterani.filter(([, l]) => l[l.length - 1] >= prag).length,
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
      .sort((a, b) => b.oameni - a.oameni || a.data.localeCompare(b.data))
      .slice(0, 10),
    luni,
    ceaMaiBunaLuna,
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
  /** Cei mai fideli: la câte ediții au fost. */
  fideli: { nume: string; editii: number }[];
};

/** Emailul normalizat; fără email, numele (un rând fără niciunul nu se poate lega). */
const persoana = (r: InscrisStat) => r.email.trim().toLowerCase() || 'nume:' + r.nume.trim().toLowerCase();

export const statisticiEvenimente = (inscrisi: InscrisStat[]): StatisticiEvenimente => {
  const numere = [...new Set(inscrisi.map((r) => r.editie))].sort((a, b) => a - b);
  const vazuti = new Set<string>();
  const editiiPePersoana = new Map<string, { nume: string; editii: Set<number> }>();
  const editii = numere.map((editie) => {
    const ale = inscrisi.filter((r) => r.editie === editie);
    const chei = [...new Set(ale.map(persoana))];
    const revenire = chei.filter((k) => vazuti.has(k)).length;
    for (const r of ale) {
      const k = persoana(r);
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
  return {
    editii,
    inscrieri: inscrisi.length,
    oameni: persoane.length,
    revin: persoane.filter((p) => p.editii.size >= 2).length,
    record: editii.reduce<EditieStat | null>((best, e) => (!best || e.inscrisi > best.inscrisi ? e : best), null),
    fideli: persoane
      .filter((p) => p.editii.size >= 2)
      .map((p) => ({ nume: p.nume, editii: p.editii.size }))
      .sort((a, b) => b.editii - a.editii || a.nume.localeCompare(b.nume, 'ro'))
      .slice(0, 10),
  };
};
