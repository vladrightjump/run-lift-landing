import { describe, expect, it } from 'vitest';
import { descrie, programul, saptamana, ziuaDePornire, type Eveniment } from './saptamana';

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

describe('săptămâna de pe cadran', () => {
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
  const text = (i: number, acum = vineri, z = zile({ acum })) => descrie(z, i, acum, PROGRAM);

  it('spune ce e în ziua aleasă și peste cât timp', () => {
    expect(text(0)).toMatchObject({ zi: 'Azi', cifra: '25', peste: 'fără antrenament', data: 'Azi, vineri, 25 decembrie', titlu: 'Azi nu e antrenament', text: 'Următorul antrenament e marți, la 06:10.' });
    expect(text(1)).toMatchObject({ zi: 'Sâmbătă', cifra: '11:00', peste: 'mâine', scurt: 'Sâmbătă, 26 dec', data: 'Sâmbătă, 26 decembrie, ora 11:00', titlu: 'Antrenament special' });
    expect(text(4)).toMatchObject({ cifra: '06:10', peste: 'peste 4 zile', titlu: 'Următorul antrenament', text: 'Sala grupului' });
    expect(text(2, vineri, zile({ sesiune: { ...sesiune, starts_at: '2026-12-27T04:10:00Z' } })).peste).toBe('poimâine');
    expect(text(5)).toMatchObject({ titlu: 'Nu e antrenament', text: 'Următorul antrenament e joi, la 06:10.' });
    expect(text(6)).toMatchObject({ titlu: 'Antrenament în grup', text: PROGRAM });
  });

  it('antrenamentul din ziua evenimentului rămâne următorul', () => {
    const z = zile({ eveniment: { ...eveniment, start: Date.parse('2026-12-29T11:00:00+02:00') } });
    expect(z[4]).toMatchObject({ urmeaza: 'eveniment', grupInainte: true });
    expect(text(0, vineri, z).text).toBe('Următorul antrenament e marți, la 06:10.');
    expect(text(6, vineri, z).titlu).toBe('Antrenament în grup');
  });

  it('în ziua antrenamentului numără orele, apoi spune că azi nu mai e', () => {
    const la = (ora: string) => Date.parse(`2026-12-29T${ora}:00+02:00`);
    expect(text(0, la('00:05')).peste).toBe('peste 6 ore');
    const seara = la('00:05'), z = zile({ acum: seara, eveniment: null, sesiune: { ...sesiune, starts_at: '2026-12-29T18:30:00Z' } });
    expect(text(0, seara, z).peste).toBe('peste 20 de ore');
    expect(text(0, la('05:10')).peste).toBe('peste o oră');
    expect(text(0, la('06:00')).peste).toBe('în mai puțin de o oră');
    const dupa = la('08:00');
    expect(text(0, dupa, zile({ acum: dupa, eveniment: null, sesiune: { ...sesiune, starts_at: '2026-12-31T04:10:00Z' } })))
      .toMatchObject({ cifra: '29', peste: 'gata pe azi', titlu: 'Azi nu mai e antrenament', text: 'Următorul antrenament e joi, la 06:10.' });
  });

  it('evenimentul în curs rămâne pe cadran', () => {
    const z = zile({ acum: eveniment.start + 60_000, eveniment: { ...eveniment, inCurs: true } });
    expect(ziuaDePornire(z)).toBe(0);
    expect(text(0, eveniment.start + 60_000, z)).toMatchObject({ zi: 'Azi', peste: 'acum', titlu: 'Antrenament special' });
  });
});
