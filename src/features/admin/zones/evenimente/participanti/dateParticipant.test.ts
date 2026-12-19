import { describe, it, expect } from 'vitest';
import { participant } from '../../../../../../tests/support/builders/registrations';
import { randuriCsv, verificaParticipant } from './dateParticipant';

const ANA = { id: 'r1', nume: 'Ana Popescu', email: 'ana@exemplu.ro' };
const VALID = { nume: 'Ana Popescu', telefon: '069111222', email: 'ana@exemplu.ro' };

describe('verificaParticipant', () => {
  it('spune primul câmp greșit, în ordinea nume, telefon, email', () => {
    expect(verificaParticipant({ nume: 'Ana', telefon: 'x', email: 'x' })).toEqual({
      eroare: 'Scrie numele complet (nume și prenume).',
    });
    expect(verificaParticipant({ ...VALID, telefon: 'x', email: 'x' })).toEqual({
      eroare: 'Numărul de telefon nu arată valid.',
    });
    expect(verificaParticipant({ ...VALID, email: 'x' })).toEqual({ eroare: 'Emailul nu arată valid.' });
  });

  it('întoarce datele curățate', () => {
    const curat = verificaParticipant(VALID);
    expect(curat).toHaveProperty('date.nume', 'Ana Popescu');
    expect(
      verificaParticipant({ nume: '  Ana Popescu ', telefon: ' 069 111 222 ', email: ' ana@exemplu.ro ' })
    ).toEqual(curat);
  });
});

describe('randuriCsv', () => {
  const prezenta = (camp: object) => randuriCsv([participant({ ...ANA, ...camp })])[1].slice(5);

  it('prezența necompletată e celulă goală, nu „nu"', () => {
    expect(prezenta({ prezent: null, numar: null, timp_final: null })).toEqual(['', '', '']);
    expect(prezenta({ prezent: false })[0]).toBe('nu');
    expect(prezenta({ prezent: true, numar: 7, timp_final: '00:32:15' })).toEqual(['da', '7', '32m 15s']);
  });

  it('numerotează de la 1 și pune câte o celulă sub fiecare antet', () => {
    const [antet, ...randuri] = randuriCsv([participant(ANA), participant({ ...ANA, id: 'r2' })]);
    expect(randuri.map((r) => r[0])).toEqual(['1', '2']);
    expect(randuri.every((r) => r.length === antet.length)).toBe(true);
  });
});
