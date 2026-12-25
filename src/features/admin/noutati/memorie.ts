/**
 * Ce știe dispozitivul ăsta despre noutăți: ce s-a citit în listă și ce s-a arătat deja pe ecran.
 * Ține numai id-uri, niciun nume.
 */
export type Memorie = { citite: string[]; aratate: string[] };

export const CHEIE = 'runlift_admin_noutati';
/** De două ori cât poate trimite serverul odată. */
const CATE = 400;

export const citesteMemoria = (): Memorie | null => {
  try {
    const m = JSON.parse(localStorage.getItem(CHEIE) ?? 'null') as Memorie | null;
    return m && Array.isArray(m.citite) && Array.isArray(m.aratate) ? m : null;
  } catch {
    return null;
  }
};

export const scrieMemoria = (m: Memorie) => {
  try {
    localStorage.setItem(CHEIE, JSON.stringify(m));
  } catch {
    // Fără stocare, ține minte doar cât e pagina deschisă.
  }
};

/**
 * Adaugă id-urile din listă la cele știute. O cerere de acces dispare din listă după răspuns; dacă
 * omul cere din nou, trebuie să fie iar o noutate, deci nu se ține minte cât lipsește.
 */
export const adauga = (stiute: string[], dinLista: string[]): string[] => {
  const acum = new Set(dinLista);
  return [...stiute.filter((id) => !acum.has(id) && !id.startsWith('cerere-')), ...dinLista].slice(-CATE);
};
