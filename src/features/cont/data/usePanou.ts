import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { memberRequest, type DashAction, type Dashboard } from '../../../shared/lib/member';

/** Codul ține 15 minute pe server. Neapăsat, se schimbă din timp, ca omul să aibă când confirma. */
const NEAPASAT_MS = 10 * 60_000;
const APASAT_MS = 14 * 60_000;
const CHEIE = 'runlift-link-telegram';

interface LinkTelegram { id: string; adresa: string; creat: number; apasat: boolean }

/**
 * Linkul supraviețuiește reîncărcării: telefonul poate reîncărca pagina la întoarcerea din
 * Telegram, iar un cod nou l-ar anula pe cel pe care omul tocmai îl confirmă.
 */
function citesteLink(id: string): LinkTelegram | undefined {
  try {
    const link = JSON.parse(sessionStorage.getItem(CHEIE) ?? 'null') as LinkTelegram | null;
    return link?.id === id ? link : undefined;
  } catch { return undefined; }
}
function pastreazaLink(link?: LinkTelegram) {
  try {
    if (link) sessionStorage.setItem(CHEIE, JSON.stringify(link)); else sessionStorage.removeItem(CHEIE);
  } catch { /* fără stocare, linkul trăiește cât pagina */ }
}
export const linkValabil = (link: LinkTelegram | undefined, acum: number) =>
  !!link && acum < link.creat + (link.apasat ? APASAT_MS : NEAPASAT_MS);

/**
 * Panoul personal. Se recitește la un minut și la revenirea în pagină, iar după deschiderea botului
 * la câteva secunde: așa apare legătura cu Telegram imediat ce omul confirmă.
 */
export function usePanou(id: string) {
  const client = useQueryClient();
  const [ocupat, setOcupat] = useState<DashAction>();
  // Un cont are un singur cod activ, deci toate butoanele „Conectează” arată același link.
  const [link, setLinkStare] = useState(() => citesteLink(id));
  const [linkEsuat, setLinkEsuat] = useState(false);
  const seCere = useRef(false);
  const setLink = (nou?: LinkTelegram) => { setLinkStare(nou); pastreazaLink(nou); };
  const queryKey = ['cont', 'panou', id];
  const query = useQuery<Dashboard>({
    queryKey, gcTime: 0, refetchOnWindowFocus: 'always',
    refetchInterval: ({ state }) => (link?.apasat && !state.data?.linked ? 5_000 : 60_000),
    queryFn: ({ signal }) => memberRequest(id, 'dashboard', {}, signal),
  });
  const { refetch } = query;
  /** Întoarce panoul nou sau aruncă. O citire pornită înainte nu are voie să-l suprascrie. */
  const trimite = async (actiune: DashAction, date: object = {}): Promise<Dashboard> => {
    setOcupat(actiune);
    try {
      const nou = await memberRequest(id, actiune, date);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, nou);
      // Deconectarea șterge codul de pe server, deci linkul păstrat nu mai duce nicăieri.
      if (actiune === 'dash_unlink') setLink(undefined);
      return nou;
    } finally { setOcupat(undefined); }
  };
  /** Cere un cod nou; cel vechi nu mai merge din clipa asta. */
  const cereLink = async () => {
    if (seCere.current) return;
    seCere.current = true;
    setLinkEsuat(false);
    setLink(undefined);
    try {
      const { link: cod } = await trimite('dash_link');
      const bot = cod?.bot_username?.replace(/^@/, '') ?? '';
      if (!cod || !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot)) throw new Error('invalid_link');
      setLink({ id, adresa: `https://t.me/${bot}?start=cont_${cod.code}`, creat: Date.now(), apasat: false });
    } catch (e) { setLinkEsuat(true); throw e; } finally { seCere.current = false; }
  };
  return {
    link, linkEsuat, cereLink,
    linkApasat: () => { if (link) setLink({ ...link, apasat: true }); },
    panou: query.data, eroare: query.isError && !query.data, ocupat, trimite,
    reincarca: useCallback(() => { void refetch(); }, [refetch]),
  };
}
export type Panou = ReturnType<typeof usePanou>;
