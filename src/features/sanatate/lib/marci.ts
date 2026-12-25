/** Mărcile de ceas. Care dintre ele se pot conecta acum spune serverul. */
export type Marca = 'coros' | 'garmin' | 'suunto';

type Descriere = {
  nume: string;
  /** Unde poate trimite pagina omul ca să accepte. */
  domeniu: string;
  ofera: string;
  /** Ce scrie în acord că păstrăm. Schimbi textul, schimbi și `ACORD` din `data/api.ts`: cine l-a acceptat pe cel vechi îl vede pe cel nou. */
  pastram: string;
};
export const MARCI: Record<Marca, Descriere> = {
  coros: {
    nume: 'COROS', domeniu: 'coros.com', ofera: 'Antrenamente, formă, calorii și somn',
    pastram: 'somnul, pulsul, HRV, stresul, pașii, caloriile, încărcarea, recuperarea, nivelul de formă și antrenamentele cu turele lor',
  },
  garmin: {
    nume: 'Garmin', domeniu: 'garmin.com', ofera: 'Antrenamente, calorii, stres și somn',
    pastram: 'somnul, pulsul, HRV, stresul, pașii, caloriile, VO2 max și antrenamentele cu turele lor',
  },
  suunto: {
    nume: 'Suunto', domeniu: 'suunto.com', ofera: 'Antrenamente, recuperare și somn',
    pastram: 'somnul, pulsul, HRV, stresul, pașii, caloriile, recuperarea și antrenamentele cu încărcarea și turele lor',
  },
};
