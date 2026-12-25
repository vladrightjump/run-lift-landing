/**
 * Zile de calendar ca text `AAAA-LL-ZZ`, fără fus orar: exact ce dă și ce cere un
 * `<input type="date">`. Calculele trec prin UTC, deci ora de vară nu mută nicio zi.
 */
export const ZILE_SCURTE = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'];

const dinZi = (zi: string): Date => new Date(`${zi}T00:00:00Z`);
const laZi = (data: Date): string => data.toISOString().split('T')[0];

export const mutaZile = (zi: string, cate: number): string => {
  const data = dinZi(zi);
  data.setUTCDate(data.getUTCDate() + cate);
  return laZi(data);
};

/** Aceeași zi, peste `cate` luni. 31 ianuarie plus o lună e ultima zi din februarie. */
export const mutaLuni = (zi: string, cate: number): string => {
  const data = dinZi(zi);
  const ziua = data.getUTCDate();
  data.setUTCDate(1);
  data.setUTCMonth(data.getUTCMonth() + cate);
  const ultima = new Date(data);
  ultima.setUTCMonth(ultima.getUTCMonth() + 1, 0);
  data.setUTCDate(Math.min(ziua, ultima.getUTCDate()));
  return laZi(data);
};

/** Zilele unei luni, cu goluri în față ca ziua 1 să cadă sub ziua ei din săptămână. */
export const zileLuna = (zi: string): (string | null)[] => {
  const prima = `${zi.slice(0, -2)}01`;
  const goluri = (dinZi(prima).getUTCDay() + 6) % 7;
  const cate = dinZi(mutaZile(`${mutaLuni(prima, 1)}`, -1)).getUTCDate();
  return [...Array<null>(goluri).fill(null), ...Array.from({ length: cate }, (_, i) => mutaZile(prima, i))];
};
