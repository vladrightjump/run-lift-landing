import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { memberRequest, type DashAction, type Dashboard } from '../../../shared/lib/member';

/**
 * Panoul personal. Se recitește la un minut și la revenirea în pagină: așa apare legătura cu
 * Telegram imediat ce omul se întoarce din bot.
 */
export function usePanou(id: string) {
  const client = useQueryClient();
  const [ocupat, setOcupat] = useState<DashAction>();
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
  return {
    panou: query.data, eroare: query.isError && !query.data, ocupat, trimite,
    reincarca: useCallback(() => { void refetch(); }, [refetch]),
  };
}
export type Panou = ReturnType<typeof usePanou>;
