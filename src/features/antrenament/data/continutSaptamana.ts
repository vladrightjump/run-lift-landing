export const FAZE_SAPTAMANA = [
  { cheie: 'incalzire', eticheta: 'Încălzire', exemplu: 'De ex. 10 min alergare ușoară, apoi mobilitate' },
  { cheie: 'alergare', eticheta: 'Alergare', exemplu: 'De ex. 6 × 400 m, cu 60 s de pauză' },
  { cheie: 'forta', eticheta: 'Forță', exemplu: 'De ex. 3 × 8 genuflexiuni, cu 90 s de pauză' },
  { cheie: 'revenire', eticheta: 'Revenire', exemplu: 'De ex. 5 min mers ușor' },
  { cheie: 'notite', eticheta: 'Notițe', exemplu: 'Echipament, variante sau instrucțiuni pentru grup' },
] as const;

export type CheieFaza = typeof FAZE_SAPTAMANA[number]['cheie'];
type Faze = Partial<Record<CheieFaza, string>>;

export type ContinutSaptamana = { mod: 'text'; text: string } | { mod: 'faze'; faze: Faze };

export const textSaptamana = (continut: ContinutSaptamana): string => {
  if (continut.mod === 'text') return continut.text;

  return FAZE_SAPTAMANA.flatMap(({ cheie, eticheta }) => {
    const instructiuni = continut.faze[cheie];
    if (!instructiuni?.trim()) return [];
    // Rândurile indentate pot conține chiar titlul unei faze, fără să deschidă un bloc nou.
    const randuri = instructiuni.split('\n').map((rand) => `  ${rand}`);
    return [[eticheta.toUpperCase(), ...randuri].join('\n')];
  }).join('\n\n');
};

export const continutSaptamana = (text: string): ContinutSaptamana => {
  const faze: Faze = {};
  for (const bloc of text.split(/\n\n(?=\S)/)) {
    const [titlu, ...randuri] = bloc.split('\n');
    const faza = FAZE_SAPTAMANA.find(({ eticheta }) => eticheta.toUpperCase() === titlu);
    if (!faza || randuri.length === 0 || randuri.some((rand) => !rand.startsWith('  '))) {
      return { mod: 'text', text };
    }
    faze[faza.cheie] = randuri.map((rand) => rand.slice(2)).join('\n');
  }

  const continut = { mod: 'faze', faze } as const;
  // Textul vechi rămâne intact dacă nu provine din forma pe care o putem recompune.
  return textSaptamana(continut) === text ? continut : { mod: 'text', text };
};
