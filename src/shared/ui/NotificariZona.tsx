import { useEffect, useRef, useState } from 'react';
import { Notificare, type ContinutNotificare } from './Notificare';
import styles from './NotificariZona.module.css';

export type NotificareInZona = ContinutNotificare & { id: string };

const DURATA = 8000;
/** Cât ține plierea din `NotificariZona.module.css` (`--dur-slow`). */
const PLIERE = 300;

const Trecatoare = ({ notificare: { id, actiune, ...continut }, onInchide }: { notificare: NotificareInZona; onInchide: (id: string) => void }) => {
  const [oprita, setOprita] = useState(false);
  const [ascunsa, setAscunsa] = useState(() => document.hidden);
  const [pleaca, setPleaca] = useState(false);
  const inchide = useRef(onInchide);
  useEffect(() => { inchide.current = onInchide; }, [onInchide]);

  // Într-un tab ascuns nu o vede nimeni, deci așteaptă întoarcerea.
  useEffect(() => {
    const laSchimbare = () => setAscunsa(document.hidden);
    document.addEventListener('visibilitychange', laSchimbare);
    return () => document.removeEventListener('visibilitychange', laSchimbare);
  }, []);

  const asteapta = oprita || ascunsa;
  useEffect(() => {
    if (asteapta || pleaca) return;
    const timp = window.setTimeout(() => setPleaca(true), DURATA);
    return () => window.clearTimeout(timp);
  }, [asteapta, pleaca]);
  useEffect(() => {
    if (!pleaca) return;
    const timp = window.setTimeout(() => inchide.current(id), PLIERE);
    return () => window.clearTimeout(timp);
  }, [pleaca, id]);

  return (
    <div
      className={styles.loc}
      data-pleaca={pleaca || undefined}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOprita(true); }}
      onPointerLeave={() => setOprita(false)}
      onFocus={() => setOprita(true)}
      onBlur={() => setOprita(false)}
    >
      <div className={styles.card}>
        <Notificare
          {...continut}
          durata={asteapta ? undefined : DURATA}
          actiune={actiune && { ...actiune, onAlege: () => { setPleaca(true); actiune.onAlege(); } }}
          onInchide={() => setPleaca(true)}
        />
      </div>
    </div>
  );
};

/**
 * Locul notificărilor care apar de la sine: dreapta sus pe calculator, sus pe telefon, cea mai
 * nouă prima. Fiecare pleacă după 8 secunde; sub mouse, cu focus sau într-un tab ascuns așteaptă,
 * apoi ia timpul de la capăt.
 *
 * Zona e mereu montată: un cititor de ecran anunță doar schimbările unei regiuni care exista deja.
 */
export const NotificariZona = ({ notificari, onInchide }: { notificari: NotificareInZona[]; onInchide: (id: string) => void }) => (
  <div className={styles.zona} data-css="notificari-zona" role="log" aria-label="Notificări">
    {notificari.map((n) => <Trecatoare key={n.id} notificare={n} onInchide={onInchide} />)}
  </div>
);
