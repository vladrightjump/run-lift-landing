import { rpc } from '../../../../../shared/lib/rpc';

export type Inscriere = {
  id: string; nume: string; email: string; telefon: string;
  /** `YYYY-MM-DD`. Primele ediții n-au cerut-o. */
  nastere: string | null;
  editie: number;
  /** Membrul de care a legat-o organizatorul. */
  membru: string | null;
  /** Membrul din al cărui cont de pe site a plecat formularul. */
  din_cont: string | null;
};
export type ZiGrup = { membru: string; zi: number; luna: number };
export type OameniDate = { inscrieri: Inscriere[]; zile_grup: ZiGrup[] };

export const incarcaOameni = (token: string, signal?: AbortSignal) =>
  rpc<OameniDate>('admin_oameni', { p_token: token }, signal);

export const leagaInscrieri = (token: string, inscrieri: string[], membru: string) =>
  rpc<void>('admin_leaga_inscrieri', { p_token: token, p_inscrieri: inscrieri, p_membru: membru });

/** `membru` e cel de pe ecran: dacă altcineva a schimbat legătura între timp, serverul refuză. */
export const dezleagaInscrieri = (token: string, inscrieri: string[], membru: string) =>
  rpc<void>('admin_dezleaga_inscrieri', { p_token: token, p_inscrieri: inscrieri, p_membru: membru });
