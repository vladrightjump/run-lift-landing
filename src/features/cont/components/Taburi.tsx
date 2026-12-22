import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { animate } from 'motion/mini';
import styles from './Taburi.module.css';

const TABURI = [['acum', 'Acum'], ['progres', 'Progres'], ['grup', 'Grup'], ['cont', 'Cont']] as const;
export type Tab = (typeof TABURI)[number][0];

/** Panourile rămân montate: un formular început și cifrele deja numărate nu o iau de la capăt. */
export function Taburi({ activ, alege, panouri }: { activ: Tab; alege: (tab: Tab) => void; panouri: Record<Tab, ReactNode> }) {
  const lista = useRef<HTMLDivElement>(null);
  const linie = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marcaj = linie.current;
    if (!marcaj) return;
    const inainte = marcaj.style.transform;
    const dupa = `translateX(${TABURI.findIndex(([id]) => id === activ) * 100}%)`;
    marcaj.style.transform = dupa;
    if (!inainte || inainte === dupa || typeof marcaj.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const miscare = animate(marcaj, { transform: [inainte, dupa] }, { duration: 0.22, ease: 'easeOut' });
    return () => miscare.cancel();
  }, [activ]);
  const taste = (e: KeyboardEvent) => {
    const acum = TABURI.findIndex(([id]) => id === activ);
    const spre = { ArrowRight: acum + 1, ArrowLeft: acum - 1, Home: 0, End: TABURI.length - 1 }[e.key];
    if (spre === undefined) return;
    e.preventDefault();
    const [id] = TABURI[(spre + TABURI.length) % TABURI.length];
    alege(id);
    lista.current?.querySelector<HTMLElement>(`#tab-${id}`)?.focus();
  };
  return <>
    <div className={styles.lista} role="tablist" aria-label="Secțiunile contului" ref={lista} onKeyDown={taste}>
      {TABURI.map(([id, nume]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`panou-${id}`}
        aria-selected={id === activ} tabIndex={id === activ ? 0 : -1} onClick={() => alege(id)}>{nume}</button>)}
      <span className={styles.linie} ref={linie} aria-hidden="true" />
    </div>
    {TABURI.map(([id]) => <div key={id} role="tabpanel" id={`panou-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== activ}
      className={styles.panou}>{panouri[id]}</div>)}
  </>;
}
