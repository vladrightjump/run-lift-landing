import { useState } from 'react';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';

/** O scriere care spune ce s-a întâmplat și reîncarcă lista. `erori` leagă codul serverului de textul lui. */
export function useSalvare<Args extends unknown[]>(
  scrie: (token: string, ...args: Args) => Promise<unknown>, dupa: () => Promise<unknown>, erori: Record<string, string>,
) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const mutatie = useAdminMutation(scrie);
  const [ocupat, setOcupat] = useState(false);
  const [problema, setProblema] = useState('');
  const salveaza = async (reusita: string, ...args: Args) => {
    setOcupat(true);
    setProblema('');
    try {
      await mutatie(token, ...args);
      showToast({ kind: 'success', msg: reusita });
      await dupa();
      return true;
    } catch (err) {
      if (onAuthError(err)) return false;
      const cunoscuta = Object.entries(erori).find(([cod]) => String(err).includes(cod))?.[1];
      setProblema(cunoscuta ?? 'Nu s-a salvat. Încearcă din nou.');
      // Serverul știe ceva ce ecranul nu arată încă.
      if (cunoscuta) void dupa();
      return false;
    } finally { setOcupat(false); }
  };
  return { ocupat, problema, salveaza };
}
