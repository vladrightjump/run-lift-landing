import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranPrezente.module.css';
import { useState } from 'react';
import { Button } from '../../../../../shared/ui/Button';
import type { SalaMembru } from '../api';
import type { Raspuns } from './ListaRaspuns';

type PropsDeMana = {
  membri: SalaMembru[];
  sesiune: string;
  buton: string;
  ocupat: boolean;
  onMarcheaza: (sesiune: string, m: SalaMembru, r: Raspuns) => void;
};

/**
 * Cine nu primește sondajul (fără Telegram, sau în pauză) nu apare în coloane
 * până nu e marcat: de aici îl adaugi (R6). Odată marcat, trece la „Vin", cu
 * aceleași corecturi ca ceilalți.
 */
export const MarcheazaDeMana = ({ membri, sesiune, buton, ocupat, onMarcheaza }: PropsDeMana) => {
  const [ales, setAles] = useState('');
  // Cine a fost marcat iese din listă; alegerea nu rămâne agățată de el.
  const m = membri.find((x) => x.id === ales);
  if (membri.length === 0) return null;
  const id = `sala-de-mana-${sesiune}`;
  return (
    <form
      className={styles['admin-sala-anulare']} data-css="admin-sala-anulare"
      onSubmit={(e) => {
        e.preventDefault();
        if (m) onMarcheaza(sesiune, m, 'yes');
      }}
    >
      <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor={id}>
        Fără sondaj (fără Telegram sau în pauză)
      </label>
      <select id={id} value={m?.id ?? ''} disabled={ocupat} onChange={(e) => setAles(e.target.value)}>
        <option value="">Alege un membru…</option>
        {membri.map((x) => (
          <option key={x.id} value={x.id}>
            {x.full_name}
          </option>
        ))}
      </select>
      <Button compact variant="ghost" type="submit" data-css="admin-btn-ghost" disabled={ocupat || !m}>
        {buton}
      </Button>
    </form>
  );
};
