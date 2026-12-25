import styles from './Performanta.module.css';

/** Aceleași valori ca în grafic, rând cu rând. Prima celulă e numele rândului. */
export const Tabel = ({ nume, cap, randuri }: { nume: string; cap?: string[]; randuri: { cheie: string; celule: string[] }[] }) =>
  <div className={styles.tabel} tabIndex={0} role="region" aria-label={`${nume}, tabel`}><table>
    {cap && <thead><tr>{cap.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>}
    <tbody>{randuri.map(({ cheie, celule: [prima, ...rest] }) => <tr key={cheie}><th scope="row">{prima}</th>{rest.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
  </table></div>;
