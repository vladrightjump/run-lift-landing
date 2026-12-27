import { ziCuAn } from '../../../shared/lib/formatare';
import kit from './Kit.module.css';
import styles from './RaspunsPrimit.module.css';

const NOU_MS = 7 * 86_400_000;

/** Răspunsul organizatorilor, sub obiectivul sau nota la care se referă. */
export function RaspunsPrimit({ raspuns: r, acum, vechi, pentruAltul }: {
  raspuns: { reply: string | null; reply_by: string | null; replied_at: string | null }; acum: number;
  /** Nu mai e o noutate, oricând a venit. */
  vechi?: boolean;
  /** Textul pentru care s-a scris, când omul l-a schimbat între timp. */
  pentruAltul?: string | null;
}) {
  if (!r.reply) return null;
  return <div className={styles.raspuns}>
    <strong>Răspunsul organizatorilor{!vechi && acum - Date.parse(r.replied_at!) < NOU_MS && <span className={kit.pill} data-tone="ok">Nou</span>}</strong>
    <p>{r.reply}</p>
    <small>{r.reply_by} · {ziCuAn(r.replied_at!.slice(0, 10))}{pentruAltul && ` · pentru „${pentruAltul}”`}</small>
  </div>;
}
