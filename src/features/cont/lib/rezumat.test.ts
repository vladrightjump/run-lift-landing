import { describe, expect, it } from 'vitest';
import { REGULI_IMPLICITE, type Reguli } from '../../../shared/lib/reguliRealizari';
import { inAcum, rezumat } from './rezumat';

const zi = (date: string, came = true) => ({ date, came });
/** Câte un antrenament pe săptămână, lunea, de la data dată. */
const saptamani = (deLa: string, venit: boolean[]) =>
  venit.map((came, i) => zi(new Date(Date.parse(deLa) + i * 7 * 86_400_000).toISOString().slice(0, 10), came));
const cifra = (r: ReturnType<typeof rezumat>, text: string) => r?.cifre?.find((c) => c.text.includes(text))?.valoare;
const venite = (cate: number) => Array<boolean>(cate).fill(true);

describe('rezumatul perioadei', () => {
  it('lipsește când omul n-a venit deloc în perioadă', () => {
    expect(rezumat([])).toBeUndefined();
    expect(rezumat([zi('2026-06-30'), zi('2026-09-01', false), zi('2027-01-01')])).toBeUndefined();
  });

  it('are doar totalul sub 10 antrenamente și cifrele de la 10 în sus', () => {
    expect(rezumat(saptamani('2026-08-03', venite(9)))).toEqual({ total: 9 });
    const r = rezumat(saptamani('2026-08-03', venite(10)));
    expect(r?.total).toBe(10);
    expect(r?.cifre).toHaveLength(3);
  });

  it('ține 31 decembrie înăuntru și 1 ianuarie afară', () => {
    expect(rezumat([zi('2026-12-31'), zi('2027-01-01')])?.total).toBe(1);
  });

  it('antrenamentele din afara perioadei nu schimbă nicio cifră', () => {
    const inPerioada = saptamani('2026-08-03', venite(12));
    const inainte = Array.from({ length: 30 }, (_, i) => zi(`2026-06-${String(i + 1).padStart(2, '0')}`));
    const dupa = saptamani('2027-01-04', venite(20));
    expect(rezumat([...inainte, ...inPerioada, ...dupa], REGULI_IMPLICITE)).toEqual(rezumat(inPerioada, REGULI_IMPLICITE));
  });

  it('la egalitate alege luna cea mai recentă', () => {
    // Câte cinci antrenamente în august și noiembrie, câte patru în septembrie și octombrie.
    const r = rezumat(saptamani('2026-08-03', venite(18)));
    expect(r?.cifre?.[1]).toEqual({ valoare: 'noiembrie', text: 'luna cea mai plină, cu 5 antrenamente' });
  });

  it('o săptămână fără antrenamente ținute nu rupe seria, una ratată o rupe', () => {
    const inainte = saptamani('2026-08-03', venite(5));
    const dupa = saptamani('2026-09-14', venite(6));
    expect(cifra(rezumat([...inainte, ...dupa]), 'la rând')).toBe('11');
    expect(cifra(rezumat([...inainte, zi('2026-09-07', false), ...dupa]), 'la rând')).toBe('6');
  });

  it('arată seria cea mai lungă, nu pe cea de la sfârșit', () => {
    const r = rezumat(saptamani('2026-08-03', [...venite(8), false, ...venite(3)]));
    expect(cifra(r, 'la rând')).toBe('8');
  });

  it('numără și luna decembrie venită întreagă, care se obține pe 1 ianuarie', () => {
    const doarLuna: Reguli = { active: true, lista: REGULI_IMPLICITE.lista.map((r) => ({ ...r, activa: r.fel === 'luna' })) };
    const noiembrieRatat = [...saptamani('2026-11-02', [false]), ...saptamani('2026-11-09', venite(8))];
    const r = rezumat([...noiembrieRatat, zi('2026-12-30'), zi('2026-12-31')], doarLuna);
    expect(r?.cifre?.[3]).toEqual({ valoare: '1', text: 'realizare' });
  });

  it('fără reguli, sau cu ele oprite, rămâne fără rândul realizărilor', () => {
    const zile = saptamani('2026-08-03', venite(12));
    const cu = rezumat(zile, REGULI_IMPLICITE);
    expect(cifra(cu, 'realizări')).toBeDefined();
    const fara = cu?.cifre?.slice(0, 3);
    expect(rezumat(zile)?.cifre).toEqual(fara);
    expect(rezumat(zile, { ...REGULI_IMPLICITE, active: false })?.cifre).toEqual(fara);
  });

  it('stă în Acum până pe 31 ianuarie inclusiv', () => {
    expect(inAcum('2027-01-31')).toBe(true);
    expect(inAcum('2027-02-01')).toBe(false);
  });
});
