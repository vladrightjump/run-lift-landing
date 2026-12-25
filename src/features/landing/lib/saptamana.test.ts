import { describe, expect, it } from 'vitest';
import { dataZilei, descrie, eticheta, programul, ramas, saptamana, ziuaDePornire, type Eveniment } from './saptamana';

const PROGRAM = 'Marți și joi, de la 06:10';
const vineri = Date.parse('2026-12-25T11:30:00+02:00');
const sesiune = { starts_at: '2026-12-29T04:10:00Z', location: 'Sala grupului' };
const eveniment: Eveniment = { nume: 'Antrenament special', start: Date.parse('2026-12-26T11:00:00+02:00'), inCurs: false };
const zile = (peste: Partial<Parameters<typeof saptamana>[0]> = {}) => saptamana({ acum: vineri, program: PROGRAM, sesiune, eveniment, ...peste });
const cuAntrenament = (z: ReturnType<typeof zile>) => z.filter((x) => x.grup).map((x) => x.iso.slice(8));

describe('programul scris de organizator', () => {
  it.each([
    [PROGRAM, [[2, 370], [4, 370]]],
    ['Ne vedem marțea și joia la 6:10', [[2, 370], [4, 370]]],
    ['Marți la 06:10, sâmbătă la 09:00', [[2, 370], [6, 540]]],
    ['06:10, miercuri', [[3, 370]]],
    ['Luni–miercuri, 18:30', [[1, 1110], [2, 1110], [3, 1110]]],
    ['De vineri până duminică, de la 08:00', [[5, 480], [6, 480], [0, 480]]],
    ['06:10–07:30, marți și joi', [[2, 370], [4, 370]]],
    ['Marți de la 06:10 până la 07:30, joi de la 18:30', [[2, 370], [4, 1110]]],
    ['06:10 marți, 09:00 sâmbătă', [[2, 370], [6, 540]]],
    ['De luni până la miercuri, 18:30', [[1, 1110], [2, 1110], [3, 1110]]],
    ['Marți și joi', []],
    ['Programul se anunță în grup, după ora 18:00', []],
  ])('%s', (text, asteptat) => { expect([...programul(text)]).toEqual(asteptat); });
});

describe('săptămâna de pe pistă', () => {
  it('pune antrenamentul din bot, restul programului și evenimentul', () => {
    const z = zile();
    expect(z.map((x) => x.iso.slice(8))).toEqual(['25', '26', '27', '28', '29', '30', '31']);
    expect(cuAntrenament(z)).toEqual(['29', '31']);
    expect([z[4].grup, z[6].grup]).toEqual([{ minut: 370, loc: 'Sala grupului' }, { minut: 370, loc: null }]);
    expect(ziuaDePornire(z)).toBe(1);
    expect(ziuaDePornire(zile({ eveniment: null }))).toBe(4);
  });

  it('zilele din program dinaintea următorului antrenament nu se arată', () => {
    expect(cuAntrenament(zile({ sesiune: { ...sesiune, starts_at: '2026-12-31T04:10:00Z' } }))).toEqual(['31']);
    expect(cuAntrenament(zile({ sesiune: { ...sesiune, starts_at: '2099-01-06T04:10:00Z' } }))).toEqual([]);
    expect(cuAntrenament(zile({ sesiune: null }))).toEqual(['29', '31']);
  });

  it('ora se socotește la Chișinău, și vara', () => {
    const vara = saptamana({ acum: Date.parse('2026-07-06T22:30:00Z'), program: PROGRAM, sesiune: { starts_at: '2026-07-07T03:10:00Z', location: 'Parc' }, eveniment: null });
    expect([vara[0].iso, vara[0].grup, vara[0].urmeaza]).toEqual(['2026-07-07', { minut: 370, loc: 'Parc' }, 'grup']);
  });
});

describe('textele zilei', () => {
  const la = (moment: string) => Date.parse(moment + ':00+02:00');

  it('pe butoane stau ziua și ora, sau doar data când nu urmează nimic', () => {
    expect(zile().map(eticheta).map(({ sus, jos }) => `${sus} ${jos}`)).toEqual(['Azi 25', 'Sâm 26 11:00', 'Dum 27', 'Lun 28', 'Mar 29 06:10', 'Mie 30', 'Joi 31 06:10']);
    expect(dataZilei(zile()[0])).toBe('Azi, vineri, 25 decembrie');
    expect(dataZilei(zile()[4])).toBe('Marți, 29 decembrie, ora 06:10');
  });

  it('spune ce e în ziua aleasă și de la ce moment se numără', () => {
    expect(descrie(zile(), 1)).toMatchObject({ data: 'Sâmbătă, 26 decembrie, ora 11:00', titlu: 'Antrenament special', numara: { text: 'Începe în', pana: eveniment.start } });
    expect(descrie(zile(), 4)).toMatchObject({ titlu: 'Forță și cardio în grup', detalii: ['Poți veni singur la probă', 'Ia cu tine: apă'], numara: { pana: Date.parse(sesiune.starts_at) } });
    expect(descrie(zile(), 6).numara).toEqual({ text: 'Începe în', pana: la('2026-12-31T06:10') });
  });

  it('o zi liberă trimite la ce urmează după ea', () => {
    expect(descrie(zile(), 0)).toEqual({ data: 'Azi, vineri, 25 decembrie', titlu: 'Zi fără antrenament în grup', detalii: ['Urmează sâmbătă, 11:00', 'Eveniment'], numara: { text: 'Următorul începe în', pana: eveniment.start } });
    expect(descrie(zile(), 5).detalii).toEqual(['Urmează joi, 06:10', 'Antrenament în grup']);
    expect(descrie(zile({ program: '', sesiune: null }), 3)).toMatchObject({ detalii: [], numara: null });
  });

  it('după antrenamentul de azi spune că azi nu mai e', () => {
    const z = zile({ acum: la('2026-12-29T08:00'), eveniment: null, sesiune: { ...sesiune, starts_at: '2026-12-31T04:10:00Z' } });
    expect(eticheta(z[0])).toEqual({ sus: 'Azi', jos: '29' });
    expect(descrie(z, 0)).toMatchObject({ titlu: 'Azi nu mai e antrenament', detalii: ['Urmează joi, 06:10', 'Antrenament în grup'] });
  });

  it('evenimentul în curs rămâne pe pistă', () => {
    const z = zile({ acum: eveniment.start + 60_000, eveniment: { ...eveniment, inCurs: true } });
    expect(ziuaDePornire(z)).toBe(0);
    expect(descrie(z, 0).titlu).toBe('Antrenament special');
  });

  it('ora de vară nu mută numărătoarea', () => {
    const vara = saptamana({ acum: Date.parse('2026-07-06T09:00:00Z'), program: PROGRAM, sesiune: null, eveniment: null });
    expect(descrie(vara, 1).numara!.pana).toBe(Date.parse('2026-07-07T03:10:00Z'));
  });

  it.each([
    [23 * 3600 + 600, '23:10:00'], [59, '00:00:59'], [-5, '00:00:00'], [86400, '1 zi'],
    [90000, '1 zi 1 oră'], [4 * 86400 + 18 * 3600, '4 zile 18 ore'], [2 * 86400 + 21 * 3600, '2 zile 21 de ore'],
  ])('%i secunde: %s', (secunde, text) => { expect(ramas(secunde * 1000)).toBe(text); });
});
