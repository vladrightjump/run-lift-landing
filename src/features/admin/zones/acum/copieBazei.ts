import { useQuery } from '@tanstack/react-query';
import { aziLaChisinau, oraLocala, ziLunaOra } from '../../../../shared/lib/formatare';
import { mutaZile } from '../../../../shared/lib/zile';
import type { ElementDeRezolvat } from './acum';

/**
 * Când s-a făcut ultima copie de siguranță a bazei. O face o rulare din GitHub, cu un
 * utilizator care poate doar citi, deci baza nu știe de ea. Repo-ul e public: rulările se
 * citesc direct, fără cheie. O rulare reușită înseamnă copie urcată în R2 și verificată.
 */
const REPO = 'vladrightjump/run-lift-landing';
const FLUX = 'actions/workflows/copie-baza.yml';
export const ADRESA_RULARI = `https://api.github.com/repos/${REPO}/${FLUX}/runs`;
export const PAGINA_COPIEI = `https://github.com/${REPO}/${FLUX}`;

/** Copia e săptămânală, iar GitHub pornește uneori rulările programate cu ore întârziere. */
const ZILE_PANA_INTARZIE = 8;
/** Fără cheie, GitHub răspunde de cel mult 60 de ori pe oră. */
const PROASPAT_MS = 10 * 60_000;

export type RulareCopie = { id: number; status: string; conclusion: string | null; run_started_at: string };

export type StareCopie =
  | { fel: 'buna'; la: string }
  /** `la`: ultima reușită, dacă există. */
  | { fel: 'picata'; la: string | null; id: number }
  | { fel: 'veche'; la: string | null };

/** Rulările vin cu cea mai nouă prima. Una care încă merge nu schimbă starea. */
export const stareaCopiei = (rulari: RulareCopie[], acum: number): StareCopie => {
  const incheiate = rulari.filter((r) => r.status === 'completed');
  const la = incheiate.find((r) => r.conclusion === 'success')?.run_started_at ?? null;
  if (incheiate.length && incheiate[0].conclusion !== 'success') return { fel: 'picata', la, id: incheiate[0].id };
  if (!la || acum - Date.parse(la) > ZILE_PANA_INTARZIE * 86_400_000) return { fel: 'veche', la };
  return { fel: 'buna', la };
};

/** „azi, 11:13”, „ieri, 22:17” sau „20 dec., 22:17”. */
export const candCopia = (la: string, acum: number): string => {
  const zi = aziLaChisinau(Date.parse(la));
  const azi = aziLaChisinau(acum);
  if (zi === azi) return `azi, ${oraLocala(la)}`;
  if (zi === mutaZile(azi, -1)) return `ieri, ${oraLocala(la)}`;
  return ziLunaOra(la);
};

/** Rândul din „De rezolvat”; o copie bună nu cere nimic. */
export const copieDeRezolvat = (stare: StareCopie, acum: number): ElementDeRezolvat | null => {
  if (stare.fel === 'buna') return null;
  const ultima = stare.la ? `Ultima reușită: ${candCopia(stare.la, acum)}.` : 'Nu găsesc nicio copie reușită.';
  return stare.fel === 'picata'
    ? { cheie: 'copie', titlu: 'Copia bazei a picat', detaliu: `${ultima} Cauza e în jurnalul rulării.`, urgent: true, actiune: { eticheta: 'Vezi jurnalul', link: `https://github.com/${REPO}/actions/runs/${stare.id}` } }
    : { cheie: 'copie', titlu: 'Copia bazei întârzie', detaliu: `${ultima} Se face singură duminică seara; o poți porni și de mână, cu „Run workflow”.`, urgent: true, actiune: { eticheta: 'Deschide GitHub', link: PAGINA_COPIEI } };
};

const incarcaRulari = async (signal: AbortSignal): Promise<RulareCopie[]> => {
  const raspuns = await fetch(`${ADRESA_RULARI}?branch=main&per_page=20`, { signal });
  if (!raspuns.ok) throw new Error(`GitHub a răspuns cu ${raspuns.status}`);
  const corp = await raspuns.json() as { workflow_runs?: RulareCopie[] };
  if (!Array.isArray(corp.workflow_runs)) throw new Error('Răspuns nevalid de la GitHub');
  return corp.workflow_runs;
};

/** `null` cât se încarcă; `eroare` dacă GitHub n-a răspuns, ceea ce nu spune nimic despre copie. */
export const useCopieBazei = (acum: number): { stare: StareCopie | null; eroare: boolean } => {
  const { data, isError } = useQuery({
    queryKey: ['copie-baza'],
    queryFn: ({ signal }) => incarcaRulari(signal),
    staleTime: PROASPAT_MS,
    gcTime: PROASPAT_MS,
    refetchInterval: PROASPAT_MS,
  });
  return { stare: data ? stareaCopiei(data, acum) : null, eroare: isError && !data };
};
