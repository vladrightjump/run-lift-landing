import { rpc } from '../../../shared/lib/rpc';

export type FelNoutate =
  | 'vine' | 'nu_mai_vine' | 'proba' | 'intrebare'
  | 'vine_eveniment' | 'inscriere' | 'renunt' | 'asteptare' | 'anunt' | 'giveaway'
  | 'parere' | 'obiectiv' | 'mesaj' | 'cont' | 'cerere_grup' | 'cerere_online';

/** Un rând din `runlift.admin_noutati`, cele mai noi primele. */
export type Noutate = {
  /** Același cât timp faptul e același. */
  id: string;
  fel: FelNoutate;
  nume: string | null;
  /** Începutul unei întrebări, al unui mesaj sau al unui obiectiv. */
  text: string | null;
  /** Momentul; lipsește la păreri, care au doar ziua, și la cererile care așteaptă. */
  la: string | null;
  zi: string | null;
  antrenament: string | null;
  ora: string | null;
  editie: number | null;
  /** Câți vin acum la același antrenament sau eveniment. */
  total: number | null;
};

export const incarcaNoutati = async (token: string, signal?: AbortSignal): Promise<Noutate[]> => {
  const randuri = await rpc<Noutate[]>('admin_noutati', { p_token: token }, signal);
  if (!Array.isArray(randuri)) throw new Error('Răspuns nevalid la noutăți');
  return randuri;
};
