import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { MARCI, type Marca } from '../lib/marci';
import { ACORD, cereCeas, citesteCeas, EroareCeas, iaIntoarcerea, raspunsulMarcii, type DateCeas } from './api';

type Problema = 'refuzat' | 'conectare' | 'citire' | 'acord' | 'deconectare';

/**
 * Datele de la ceas ale contului deschis. Se aduc de la marcă numai cât membrul are tabul deschis:
 * câte o bucată de zile pe cerere, până nu mai lipsește nimic.
 */
export function useSanatate(id: string, deschis: boolean) {
  const client = useQueryClient();
  const [lucreaza, setLucreaza] = useState<'conectare' | 'acord' | 'deconectare' | undefined>(() => googleMembers && raspunsulMarcii() === 'acceptat' ? 'conectare' : undefined);
  const [problema, setProblema] = useState<Problema | undefined>(() => googleMembers && raspunsulMarcii() === 'refuzat' ? 'refuzat' : undefined);
  const queryKey = ['cont', 'ceas', id];
  const { data, refetch } = useQuery<DateCeas>({
    queryKey, gcTime: 0, enabled: googleMembers, refetchOnWindowFocus: 'always',
    queryFn: ({ signal }) => citesteCeas(id, signal),
  });

  const intors = useRef(false);
  useEffect(() => {
    if (!googleMembers || intors.current) return;
    const intoarcere = iaIntoarcerea();
    if (!intoarcere) return;
    intors.current = true;
    if (!intoarcere.code) return;
    cereCeas(id, 'finish', { code: intoarcere.code, state: intoarcere.state })
      .then(() => refetch()).catch(() => setProblema('conectare')).finally(() => setLucreaza(undefined));
  }, [id, refetch]);

  const link = data?.link;
  // Cât se leagă alt ceas, cel vechi nu se mai citește.
  const lipsesc = !!link && !link.lost && link.agreed && link.left > 0 && lucreaza !== 'conectare';
  const aduce = useRef(false);
  const seVede = useRef(deschis);
  useEffect(() => { seVede.current = deschis; }, [deschis]);
  useEffect(() => {
    if (!deschis || !lipsesc || problema === 'citire' || aduce.current) return;
    aduce.current = true;
    void (async () => {
      try {
        // Fiecare bucată apare pe pagină cum vine. Dacă numărul nu scade, ne oprim.
        for (let inainte = Infinity; seVede.current;) {
          const { left } = await cereCeas<{ left: number }>(id, 'sync');
          await refetch();
          if (left === 0 || left >= inainte) break;
          inainte = left;
        }
      } catch (e) {
        // `busy`: altă filă citește deja. `lost` și `consent` se văd din datele recitite.
        if (e instanceof EroareCeas && ['busy', 'lost', 'consent'].includes(e.message)) void refetch(); else setProblema('citire');
      } finally { aduce.current = false; }
    })();
  }, [deschis, lipsesc, problema, id, refetch]);

  const conecteaza = async (marca: Marca) => {
    setProblema(undefined);
    setLucreaza('conectare');
    try {
      const { url } = await cereCeas<{ url: string }>(id, 'start', { provider: marca, consent: ACORD });
      const tinta = new URL(url);
      if (tinta.protocol !== 'https:' || !tinta.hostname.endsWith('.' + MARCI[marca].domeniu)) throw new EroareCeas('url');
      window.location.assign(tinta.href);
    } catch { setProblema('conectare'); setLucreaza(undefined); }
  };
  /** Acordul la textul nou, pentru un ceas legat deja. Zilele se aduc singure după el. */
  const accepta = async () => {
    setProblema(undefined);
    setLucreaza('acord');
    try {
      await cereCeas(id, 'consent', { consent: ACORD });
      await refetch();
    } catch { setProblema('acord'); }
    finally { setLucreaza(undefined); }
  };
  const deconecteaza = async () => {
    setProblema(undefined);
    setLucreaza('deconectare');
    try {
      await cereCeas(id, 'disconnect');
      await client.cancelQueries({ queryKey });
      client.setQueryData<DateCeas>(queryKey, (vechi) => vechi && { ...vechi, link: null, days: [], workouts: [] });
      void refetch();
    } catch { setProblema('deconectare'); }
    finally { setLucreaza(undefined); }
  };
  return {
    /** Tabul apare numai când serverul spune că acest cont are acces. */
    acces: data?.access === true, date: data, lucreaza, problema, conecteaza, accepta, deconecteaza,
    reincearca: useCallback(() => setProblema(undefined), []),
  };
}
export type Sanatate = ReturnType<typeof useSanatate>;
