import { useRef, useState } from 'react';
import { animate } from 'motion/mini';
import type { Training } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import { panaLa } from '../lib/progres';
import { ConectareTelegram } from './ConectareTelegram';
import { Sageata } from './Sageata';
import { Card } from '../../../shared/ui/Card';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './UrmatorulAntrenament.module.css';

const harta = (loc: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc);

/** Confirmarea reușită se simte și în mișcare, nu doar în culoare. */
function pulseaza(el: HTMLElement | null) {
  if (typeof el?.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  animate(el, { transform: ['scale(.985)', 'scale(1)'] }, { duration: 0.28, ease: 'easeOut' });
}

/** Cine vine, în două rânduri: inițiale și numărul întreg. */
function Venite({ nume }: { nume: string[] }) {
  if (!nume.length) return <p className={styles.venite}>Încă n-a confirmat nimeni. Fii primul care vine.</p>;
  return <p className={styles.venite}>
    <span className={styles.cercuri} aria-hidden="true">{nume.slice(0, 5).map((n, i) => <span key={i}>{n[0]?.toUpperCase()}</span>)}</span>
    {nume.length === 1 ? '1 persoană vine' : `${nume.length}${nume.length >= 20 ? ' de' : ''} persoane vin`}
  </p>;
}

export function UrmatorulAntrenament({ sursa, acum }: { sursa: Panou; acum: number }) {
  const [eroare, setEroare] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const zile = sursa.panou!.upcoming.filter((z) => Date.parse(z.at) > acum);
  const urmator = zile.find((z) => z.status === 'scheduled');
  const anulat = zile[0]?.status === 'cancelled' ? zile[0] : undefined;
  const raspuns = urmator?.mine ?? null;

  const raspunde = async (zi: Training, response: 'yes' | 'no') => {
    setEroare(false);
    try {
      await sursa.trimite('dash_answer', { date: zi.date, response });
      if (response === 'yes') pulseaza(card.current);
    } catch { setEroare(true); sursa.reincarca(); }
  };
  const ocupat = sursa.ocupat === 'dash_answer';
  const vin = (text: string) => <Button compact size="large" disabled={ocupat} onClick={() => void raspunde(urmator!, 'yes')}>{text}</Button>;
  const nuVin = (text: string) => <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => void raspunde(urmator!, 'no')}>{text}</Button>;

  return <Card compact as="section" className={styles.card} ref={card} aria-label="Următorul antrenament" data-raspuns={raspuns ?? 'fara'}>
    {anulat && <p className={styles.anulat}><span className={kit.pill} data-tone="bad">Anulat</span>
      {ziuaSaptamanii(anulat.date)}, {ziScurta(anulat.date)}, {anulat.starts_at}</p>}
    <h2>{anulat ? 'Următorul care are loc' : 'Următorul antrenament'}</h2>
    {sursa.panou!.left_group ? <p>Nu mai ești în grupul din Telegram, așa că nu poți confirma de aici. Scrie-i unui organizator dacă vrei să revii.</p>
      : !urmator ? <p>Nu e programat niciun antrenament. Programul nou apare aici.</p> : <>
      <p className={styles.cand}><span>{ziuaSaptamanii(urmator.date)}</span> <span>{urmator.starts_at}</span></p>
      <p className={styles.detalii}><strong>{ziScurta(urmator.date)}</strong> · începe în {panaLa(Date.parse(urmator.at) - acum)}</p>
      <p className={styles.loc}>{urmator.location} <a href={harta(urmator.location)} target="_blank" rel="noreferrer">Vezi harta <Sageata /></a></p>
      <Venite nume={urmator.coming} />
      <div className={styles.actiuni}>
        {!sursa.panou!.linked ? <ConectareTelegram sursa={sursa} text="Conectează Telegram ca să confirmi" />
          : raspuns === 'yes' ? <><p role="status" className={styles.confirmat}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Te-ai înscris. Ne vedem acolo!</p>{nuVin('Nu mai pot veni')}</>
          : raspuns === 'no' ? <><p role="status" className={styles.refuzat}>Ai răspuns că nu poți veni.</p>{vin('Vin totuși')}</>
          : <>{vin(ocupat ? 'Se trimite…' : 'Vin')}{nuVin('Nu pot veni')}</>}
      </div>
      {eroare && <p role="alert" className={kit.eroare}>Răspunsul nu a fost salvat. Verifică programul și încearcă din nou.</p>}
    </>}
  </Card>;
}
