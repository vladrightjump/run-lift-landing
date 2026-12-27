import { useState } from 'react';
import { Button } from '../../../../../shared/ui/Button';
import { Dialog } from '../../../../../shared/ui/Dialog';
import adminStyles from '../../../components/AdminStyles.module.css';
import sharedSala from '../SalaStyles.module.css';
import { simplifica } from './potrivire';
import styles from './EcranOameni.module.css';

export type Optiune = { cheie: string; nume: string; detaliu: string; nivel: number; motiv: string };

/** Alege perechea unui om: un membru din grup pentru un înscris sau un înscris pentru un membru. */
export const DialogLegare = ({ titlu, explicatie, optiuni, ocupat, onInchide, onAlege }: {
  titlu: string; explicatie: string; optiuni: Optiune[]; ocupat: boolean;
  onInchide: () => void; onAlege: (cheie: string) => void;
}) => {
  const [cauta, setCauta] = useState('');
  const termen = simplifica(cauta.trim().replace(/^@/, ''));
  const gasite = optiuni.filter((o) => simplifica(`${o.nume} ${o.detaliu}`).includes(termen))
    .sort((a, b) => b.nivel - a.nivel || a.nume.localeCompare(b.nume, 'ro'));
  return (
    <Dialog titlu={titlu} onInchide={onInchide}>
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">{explicatie}</p>
      <input type="search" className={styles.cautaDialog} placeholder="Caută după nume" aria-label="Caută perechea"
        value={cauta} onChange={(e) => setCauta(e.target.value)} />
      {gasite.length === 0 ? <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nimeni nu se potrivește.</p> : (
        <ul className={`${sharedSala['admin-sala-lista']} ${styles.optiuni}`} data-css="admin-sala-lista">
          {gasite.map((o) => (
            <li key={o.cheie} className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
              <span className={styles.om}>
                <strong>{o.nume}</strong>
                <small>{o.detaliu}{o.motiv && ` · ${o.motiv}`}</small>
              </span>
              <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat}
                aria-label={`Alege ${o.nume}, ${o.detaliu}`} onClick={() => onAlege(o.cheie)}>Alege</Button>
            </li>
          ))}
        </ul>
      )}
      <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
        <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={onInchide}>Renunță</Button>
      </div>
    </Dialog>
  );
};
