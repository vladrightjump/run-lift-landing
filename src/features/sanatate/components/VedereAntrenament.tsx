import { useMemo, useState } from 'react';
import { saptamanile } from '../lib/performanta';
import { ziData } from '../lib/text';
import type { Antrenament, Repere, Zi } from '../lib/zile';
import { Antrenamente } from './Antrenamente';
import { AtunciSiAcum } from './AtunciSiAcum';
import { Saptamani } from './Saptamani';
import { Zone } from './Zone';
import suprafete from './Suprafete.module.css';

export function VedereAntrenament({ zile, repere, deschide }: { zile: Zi[]; repere: Repere | null; deschide: (a: Antrenament) => void }) {
  const sapt = useMemo(() => saptamanile(zile), [zile]);
  const [aleasa, setAleasa] = useState(sapt.length - 1);
  const s = sapt[aleasa], cuPuls = s.antr.some((a) => a.efort);
  return <>
    <Saptamani zile={zile} sapt={sapt} aleasa={aleasa} alege={setAleasa} masuri={['timp', 'sarcina', 'calorii', 'km', 'sesiuni']} titlu="Săptămână de săptămână" />
    <section className={suprafete.panou}><h2 className={suprafete.titlu}>În ce zone ai lucrat</h2>
      <p className={suprafete.sub}>{!repere ? 'Apare după trei antrenamente cu puls.'
        : `Săptămâna din ${ziData(s.zile[0])}. ` + (!cuPuls ? 'Niciun antrenament cu puls.' : repere.prag ? `Zonele se calculează din pulsul tău de prag, ${repere.prag}, măsurat de ceas la alergare.`
          : `Treptele se calculează din pulsul tău maxim din 90 de zile, ${repere.maxim}. Dacă ceasul trimite și pulsul de prag, vezi cinci zone.`)}</p>
      <Zone antr={s.antr} repere={repere} /></section>
    <Antrenamente zile={zile} deschide={deschide} />
    <AtunciSiAcum zile={zile} />
  </>;
}
