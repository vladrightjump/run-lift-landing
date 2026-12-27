import styles from './RaspunsuriMembri.module.css';

/** Un membru și pe unde îi ajunge un mesaj privat. */
export type OmDeAnuntat = { id: string; name: string; telegram: boolean; account: boolean };

export const cale = (om: OmDeAnuntat) => om.telegram && om.account ? 'pe Telegram și în cont' : om.telegram ? 'pe Telegram' : om.account ? 'în cont'
  : 'nu-i ajunge: n-a deschis botul și nu are cont';
export const comuta = (lista: string[], id: string) => lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];

/** Oamenii de ales, fiecare cu felul în care îi ajunge mesajul sau cu motivul pentru care nu se poate bifa. */
export function Bife<Om extends OmDeAnuntat>({ oameni, bifati, onSchimba, ocupat, blocat }: {
  oameni: Om[]; bifati: string[]; onSchimba: (id: string) => void; ocupat: boolean; blocat?: (om: Om) => string | undefined;
}) {
  return <ul className={styles.bife}>{oameni.map((om) => {
    const motiv = blocat?.(om);
    return <li key={om.id}><label>
      <input type="checkbox" checked={bifati.includes(om.id)} disabled={ocupat || !!motiv} onChange={() => onSchimba(om.id)} />
      <span>{om.name} <small>{motiv ?? cale(om)}</small></span>
    </label></li>;
  })}</ul>;
}
