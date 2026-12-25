import { rpcStrict } from './rpc';
import { usePublicQuery } from './usePublicQuery';

/**
 * Ce se numără: `total` antrenamente de la început, `serie` de săptămâni, `luna` venită întreagă,
 * câte `luni` întregi cu totul și câte antrenamente într-un `an`.
 */
export type Fel = 'total' | 'serie' | 'luna' | 'luni' | 'an';

/**
 * O realizare din lista adminului. `nume` și `urare` goale se scriu singure. La `luna`, `prag` e
 * numărul de antrenamente de la care o lună se pune.
 */
export interface Regula { fel: Fel; prag: number; nume: string; urare: string; activa: boolean }
export interface Reguli { active: boolean; lista: Regula[] }

const gata = (fel: Fel, pornite: number[], oprite: number[] = []): Regula[] =>
  [...pornite, ...oprite].sort((a, b) => a - b).map((prag) => ({ fel, prag, nume: '', urare: '', activa: pornite.includes(prag) }));

/** Lista gata făcută. Cele oprite se pot porni din admin; până la prima salvare, asta e și lista în vigoare. */
export const REGULI_IMPLICITE: Reguli = {
  active: true,
  lista: [
    ...gata('total', [1, 10, 25, 50, 75, 100, 150, 200], [5, 250, 300, 500]),
    ...gata('serie', [4, 12, 26], [2, 8, 52]),
    ...gata('luna', [4]),
    ...gata('luni', [], [3, 6, 12]),
    ...gata('an', [], [25, 50, 100]),
  ],
};
export const cheiaRegulii = (r: Pick<Regula, 'fel' | 'prag'>) => `${r.fel}:${r.prag}`;
const DIN_LISTA = new Set(REGULI_IMPLICITE.lista.map(cheiaRegulii));
export const eDinLista = (r: Regula) => r.fel === 'luna' || DIN_LISTA.has(cheiaRegulii(r));

/** Cele gata făcute rămân mereu de ales: dacă lipsesc din ce s-a salvat, apar oprite. */
function cuListaGata({ active, lista }: Reguli): Reguli {
  const are = new Set(lista.map(cheiaRegulii));
  const areLuna = lista.some((r) => r.fel === 'luna');
  return { active, lista: [...lista, ...REGULI_IMPLICITE.lista
    .filter((r) => r.fel === 'luna' ? !areLuna : !are.has(cheiaRegulii(r))).map((r) => ({ ...r, activa: false }))] };
}

/** `settings` lipsește până la prima salvare din admin. */
export interface ReguliSalvate { revision: number; settings: Reguli | null }

export const dinRaspuns = ({ revision, settings }: ReguliSalvate) =>
  ({ revizie: revision, reguli: settings ? cuListaGata(settings) : REGULI_IMPLICITE });
const incarca = async (signal: AbortSignal) => dinRaspuns(await rpcStrict<ReguliSalvate>('public_achievement_settings', {}, signal));

/**
 * Regulile realizărilor, aceleași pentru cont și admin. Fără răspuns de la server `reguli` lipsește:
 * mai bine nicio insignă decât una pe care organizatorii au oprit-o.
 */
export function useReguliRealizari() {
  const { data, isError, refresh } = usePublicQuery('reguli-realizari', incarca);
  return { ...data?.value, eroare: isError && !data, reincarca: refresh };
}
