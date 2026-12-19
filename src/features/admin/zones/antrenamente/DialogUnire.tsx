import sharedSala from './SalaStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './EcranMembri.module.css';
import { useState } from 'react';
import { Dialog } from '../../../../shared/ui/Dialog';
import type { SalaDate, SalaMembru } from './api';

type PropsAlege = {
  id: string;
  eticheta: string;
  valoare: string;
  membri: SalaMembru[];
  onAlege: (id: string) => void;
};

const AlegeMembru = ({ id, eticheta, valoare, membri, onAlege }: PropsAlege) => (
  <>
    <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor={id}>
      {eticheta}
    </label>
    <select id={id} value={valoare} onChange={(e) => onAlege(e.target.value)}>
      <option value="">Alege…</option>
      {membri.map((m) => (
        <option key={m.id} value={m.id}>
          {m.full_name}
        </option>
      ))}
    </select>
  </>
);

type PropsUnire = {
  date: SalaDate;
  ocupat: boolean;
  onInchide: () => void;
  onUneste: (pastrat: SalaMembru, eliminat: SalaMembru) => void;
};

/** Unirea a doi membri: răspunsurile trec pe cel păstrat, duplicatul dispare. */
export const DialogUnire = ({ date, ocupat, onInchide, onUneste }: PropsUnire) => {
  const [pastratId, setPastratId] = useState('');
  const [eliminatId, setEliminatId] = useState('');
  const pastrat = date.membri.find((m) => m.id === pastratId);
  const eliminat = date.membri.find((m) => m.id === eliminatId);
  const acelasi = pastratId !== '' && pastratId === eliminatId;

  return (
    <Dialog titlu="Unește doi membri" onInchide={onInchide}>
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
        Pentru aceeași persoană înregistrată de două ori. Răspunsurile duplicatului trec pe membrul
        păstrat, contul de Telegram la fel dacă păstratul n-are, iar duplicatul dispare.
      </p>
      <div className={styles['admin-sala-formular']} data-css="admin-sala-formular">
        <AlegeMembru id="sala-u-pastrat" eticheta="Păstrează" valoare={pastratId} membri={date.membri} onAlege={setPastratId} />
        <AlegeMembru id="sala-u-eliminat" eticheta="Duplicatul (dispare)" valoare={eliminatId} membri={date.membri} onAlege={setEliminatId} />
        {acelasi && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Alege doi membri diferiți.</span>}
        {pastrat && eliminat && !acelasi && (
          <p>
            Rămâne <strong>{pastrat.full_name}</strong>; <strong>{eliminat.full_name}</strong> dispare,
            cu răspunsurile mutate pe {pastrat.full_name}.
          </p>
        )}
      </div>
      <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={onInchide}>
          Renunță
        </button>
        <button
          type="button"
          className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
          disabled={ocupat || !pastrat || !eliminat || acelasi}
          onClick={() => pastrat && eliminat && onUneste(pastrat, eliminat)}
        >
          Unește
        </button>
      </div>
    </Dialog>
  );
};
