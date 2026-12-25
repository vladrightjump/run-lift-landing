import { aziLaChisinau, cuDe } from '../../../../../shared/lib/formatare';
import { insignaRegulii, realizari } from '../../../../../shared/lib/realizari';
import { cheiaRegulii, type Fel, type Regula, type Reguli, type ReguliSalvate } from '../../../../../shared/lib/reguliRealizari';
import { rpc } from '../../../../../shared/lib/rpc';
import type { SalaDate } from '../api';
import { zileleMembrului } from '../model';

/** `revizie` e cea citită: serverul refuză dacă alt organizator a salvat între timp. */
export const salveazaReguli = (token: string, revizie: number, reguli: Reguli) =>
  rpc<ReguliSalvate>('admin_set_achievement_settings', { p_token: token, p_revision: revizie, p_settings: reguli });

/** Limitele pragului sunt cele de pe server. */
export const FELURI: Record<Fel, { titlu: string; camp: string; de: number; la: number; pas: number }> = {
  total: { titlu: 'Total de antrenamente', camp: 'La câte antrenamente', de: 1, la: 1000, pas: 50 },
  serie: { titlu: 'Săptămâni la rând', camp: 'După câte săptămâni', de: 2, la: 104, pas: 4 },
  luna: { titlu: 'Toată luna', camp: 'Doar dacă luna a avut cel puțin atâtea antrenamente', de: 1, la: 31, pas: 1 },
  luni: { titlu: 'Luni întregi', camp: 'La câte luni întregi', de: 2, la: 60, pas: 3 },
  an: { titlu: 'Într-un an', camp: 'La câte antrenamente într-un an', de: 2, la: 366, pas: 25 },
};
export const MAX_REGULI = 80;
export const MAX_NUME = 60;
export const MAX_URARE = 200;

/** Secțiunile ecranului. `nou` e felul adăugat de butonul lor. */
export const GRUPE: { titlu: string; explicatie: string; feluri: Fel[]; nou: Fel; adauga: string }[] = [
  { titlu: FELURI.total.titlu, explicatie: 'Câte antrenamente cu „Vin” are de la început.', feluri: ['total'], nou: 'total', adauga: 'Adaugă un total' },
  { titlu: FELURI.serie.titlu, explicatie: 'Cel puțin un antrenament în fiecare săptămână. O săptămână fără antrenamente nu rupe seria.', feluri: ['serie'], nou: 'serie', adauga: 'Adaugă o serie' },
  { titlu: FELURI.luni.titlu, explicatie: 'A venit la toate antrenamentele ținute într-o lună. Se dă pe 1 ale lunii următoare.', feluri: ['luna', 'luni'], nou: 'luni', adauga: 'Adaugă un număr de luni' },
  { titlu: FELURI.an.titlu, explicatie: 'Se numără din ianuarie, iar insigna se poate lua din nou în fiecare an.', feluri: ['an'], nou: 'an', adauga: 'Adaugă un total pe an' },
];

const ordine: Fel[] = ['total', 'serie', 'luna', 'luni', 'an'];
export const inOrdine = ({ active, lista }: Reguli): Reguli => ({
  active,
  lista: [...lista].sort((a, b) => ordine.indexOf(a.fel) - ordine.indexOf(b.fel) || a.prag - b.prag)
    .map(({ fel, prag, nume, urare, activa }) => ({ fel, prag, nume: nume.trim(), urare: urare.trim(), activa })),
});

/** Un prag peste cel mai mare de până acum, ca regula nouă să fie bună din prima. */
export const pragNou = (fel: Fel, lista: Regula[]): number =>
  Math.min(FELURI[fel].la, Math.max(FELURI[fel].de, ...lista.filter((r) => r.fel === fel).map((r) => r.prag + FELURI[fel].pas)));

export function problemeReguli({ lista }: Reguli): string[] {
  const bun = ({ fel, prag }: Regula) => Number.isInteger(prag) && prag >= FELURI[fel].de && prag <= FELURI[fel].la;
  const chei = lista.map(cheiaRegulii);
  return [...new Set(lista.flatMap((r, i) => {
    const { titlu, de, la } = FELURI[r.fel];
    return !bun(r) ? [`${titlu}: numărul trebuie să fie între ${de} și ${la}.`]
      : chei.indexOf(chei[i]) !== i ? [`${titlu}: ${r.prag} e deja în listă.`] : [];
  }))];
}

const zileleActivilor = (sala: SalaDate, acum: number) =>
  sala.membri.filter((m) => m.status === 'active').map((m) => zileleMembrului(sala, m.id, acum));

/** Câți membri activi au sau ar avea fiecare realizare, pornită ori oprită, după cheia regulii. */
export function cateAu(sala: SalaDate, { lista }: Reguli, acum: number): Map<string, number> {
  const cate = new Map<string, number>();
  const azi = aziLaChisinau(acum);
  const toate: Reguli = { active: true, lista: lista.map((r) => ({ ...r, activa: true })) };
  for (const zile of zileleActivilor(sala, acum)) {
    const { obtinute } = realizari(zile, azi, toate);
    for (const cheie of new Set(obtinute.map((r) => r.regula))) cate.set(cheie, (cate.get(cheie) ?? 0) + 1);
  }
  return cate;
}

const membri = (n: number) => n === 1 ? 'un membru' : cuDe(n, 'membri');
export const catiMembri = (n: number, activa: boolean) =>
  n === 0 ? (activa ? 'Nu o are nimeni încă' : 'Oprită') : activa ? `${n === 1 ? 'O are' : 'O au'} ${membri(n)}` : `Oprită. Ar primi-o ${membri(n)}`;

/** Ce pierd membrii dacă se salvează, comparat insignă cu insignă: și un minim mai mare la lună poate lua din ele. */
export function pierdute(sala: SalaDate, inainte: Reguli, dupa: Reguli, acum: number): string[] {
  if (!inainte.active) return [];
  const azi = aziLaChisinau(acum);
  const cati = new Map<string, number>();
  for (const zile of zileleActivilor(sala, acum)) {
    const raman = new Set(dupa.active ? realizari(zile, azi, dupa).obtinute.map((r) => r.id) : []);
    const pleaca = realizari(zile, azi, inainte).obtinute.filter((r) => !raman.has(r.id)).map((r) => r.regula);
    for (const cheie of new Set(pleaca)) cati.set(cheie, (cati.get(cheie) ?? 0) + 1);
  }
  if (!dupa.active) return cati.size ? ['toate realizările, cât timp sunt ascunse'] : [];
  return inainte.lista.flatMap((r) => {
    const n = cati.get(cheiaRegulii(r));
    return n ? [`${r.fel === 'luna' ? FELURI.luna.titlu : insignaRegulii(r, azi).nume}: de la ${membri(n)}`] : [];
  });
}
