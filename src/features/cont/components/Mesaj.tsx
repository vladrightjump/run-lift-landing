import kit from './Kit.module.css';

export type Raspuns = { text: string; ok?: boolean };

/** Ce a ieșit dintr-o salvare, sub formularul ei. Eroarea se anunță imediat, reușita când e liniște. */
export const Mesaj = ({ mesaj }: { mesaj?: Raspuns }) => mesaj
  ? <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p> : null;
