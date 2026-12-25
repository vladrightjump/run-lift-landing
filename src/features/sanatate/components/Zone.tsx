import { peTrepte, procente, type Antrenament, type Repere } from '../lib/zile';
import { Bare, TREPTE } from './Bare';

const NUME = ['Refacere', 'Ușor', 'Mediu', 'Aproape de prag', 'Peste prag'];
/** Treapta de efort a fiecărei zone: primele două sunt ușoare, ultimele două grele. */
const TREAPTA = [0, 0, 1, 2, 2];

/** Cele cinci zone, după pulsul de prag; fără prag, cele trei trepte de efort. `null` când nu există puls. */
export function Zone({ antr, repere }: { antr: Pick<Antrenament, 'inima' | 'bpm' | 'minute'>[]; repere: Repere | null }) {
  if (!repere) return null;
  const margini = repere.zone ?? [repere.usor, repere.greu];
  const minute = Array<number>(margini.length + 1).fill(0);
  for (const a of antr) peTrepte({ heart: a.inima, bpm: a.bpm }, a.minute, margini)?.forEach((v, k) => { minute[k] += v; });
  if (!minute.some((v) => v > 0)) return null;
  const pct = procente(minute);
  const interval = (k: number) => k === 0 ? `sub ${margini[0]}` : k === margini.length ? `de la ${margini[k - 1]}` : `${margini[k - 1]}–${margini[k] - 1}`;
  return <Bare bare={minute.map((v, k) => ({
    nume: repere.zone ? NUME[k] : TREPTE[k].nume, nota: `puls ${interval(k)}`, minute: v, pct: pct[k], culoare: TREPTE[repere.zone ? TREAPTA[k] : k].culoare,
  }))} />;
}
