import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { memberRequest, type DashAction, type Dashboard } from '../../../shared/lib/member';

/** Cu un minut mai puțin decât codul de pe server (15 minute). */
const VALABIL_MS = 14 * 60_000;

/**
 * Panoul personal. Se recitește la un minut și la revenirea în pagină: așa apare legătura cu
 * Telegram imediat ce omul se întoarce din bot.
 */
export function usePanou(id: string) {
  const client = useQueryClient();
  const [ocupat, setOcupat] = useState<DashAction>();
  // Un cont are un singur cod activ, deci toate butoanele „Conectează” arată același link.
  const [link, setLink] = useState<{ adresa: string; expira: number }>();
  const queryKey = ['cont', 'panou', id];
  const query = useQuery({
    queryKey, gcTime: 0, refetchInterval: 60_000, refetchOnWindowFocus: 'always',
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
      return nou;
    } finally { setOcupat(undefined); }
  };
  /** Cere un cod nou; cel vechi nu mai merge din clipa asta. */
  const cereLink = async () => {
    setLink(undefined);
    const { link: cod } = await trimite('dash_link');
    const bot = cod?.bot_username?.replace(/^@/, '') ?? '';
    if (!cod || !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot)) throw new Error('invalid_link');
    setLink({ adresa: `https://t.me/${bot}?start=cont_${cod.code}`, expira: Date.now() + VALABIL_MS });
  };
  return {
    link, cereLink,
    panou: query.data, eroare: query.isError && !query.data, ocupat, trimite,
    reincarca: useCallback(() => { void refetch(); }, [refetch]),
  };
}
export type Panou = ReturnType<typeof usePanou>;
