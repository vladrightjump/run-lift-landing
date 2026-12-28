import { rpc } from '../../../../../shared/lib/rpc';

/** `an` lipsește când se știu doar ziua și luna. */
export type ZiNastere = { zi: number; luna: number; an: number | null };
export type Inscriere = {
  id: string; nume: string; email: string; telefon: string;
  /** `YYYY-MM-DD`. Primele ediții n-au cerut-o. */
  nastere: string | null;
  editie: number;
  /** Membrul de care a legat-o organizatorul. */
  membru: string | null;
  /** Membrul din al cărui cont de pe site a plecat formularul. */
  din_cont: string | null;
  /** Data scrisă de un organizator pentru cine nu e în grup. */
  zi_organizator: ZiNastere | null;
};
export type ZiGrup = ZiNastere & { membru: string };
export type OameniDate = { inscrieri: Inscriere[]; zile_grup: ZiGrup[]; /** Membrii care au pornit urările din bot. */ cu_urari: string[] };

export const incarcaOameni = (token: string, signal?: AbortSignal) =>
  rpc<OameniDate>('admin_oameni', { p_token: token }, signal);

export const leagaInscrieri = (token: string, inscrieri: string[], membru: string) =>
  rpc<void>('admin_leaga_inscrieri', { p_token: token, p_inscrieri: inscrieri, p_membru: membru });

/** `membru` e cel de pe ecran: dacă altcineva a schimbat legătura între timp, serverul refuză. */
export const dezleagaInscrieri = (token: string, inscrieri: string[], membru: string) =>
  rpc<void>('admin_dezleaga_inscrieri', { p_token: token, p_inscrieri: inscrieri, p_membru: membru });

/**
 * `zi` gol șterge data. Pentru un membru se salvează în fișa lui, altfel lângă înscrieri. `era` e data
 * din fișă văzută pe ecran: dacă membrul a schimbat-o între timp, serverul refuză.
 */
export const salveazaZiNastere = (token: string, inscrieri: string[], membru: string | null, era: ZiNastere | null, zi: ZiNastere | null) =>
  rpc<void>('admin_oameni_zi_nastere', {
    p_token: token, p_inscrieri: inscrieri, p_membru: membru, p_era: era, p_zi: zi?.zi ?? null, p_luna: zi?.luna ?? null, p_an: zi?.an ?? null,
  });
