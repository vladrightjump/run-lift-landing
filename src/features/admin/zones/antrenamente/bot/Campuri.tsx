import type { ChangeEvent } from 'react';
import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import { ZILE } from '../configBot';
import { CampTimp } from '../../../../../shared/ui/CampTimp';
import { CampNumar } from '../../../../../shared/ui/CampNumar';

type PropsCamp = {
  eticheta: string;
  id: string;
  valoare: string;
  tip?: 'text' | 'time' | 'number';
  indiciu?: string;
  onSchimba: (v: string) => void;
};

/** Un câmp al setărilor, cu eticheta lui. */
export const Camp = ({ eticheta, id, valoare, tip = 'text', indiciu, onSchimba }: PropsCamp) => {
  const camp = {
    id, value: valoare, placeholder: indiciu, autoComplete: 'off',
    onChange: (e: ChangeEvent<HTMLInputElement>) => onSchimba(e.target.value),
  };
  return (
  <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
    <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor={id}>
      {eticheta}
    </label>
    {tip === 'time' ? <CampTimp {...camp} type="time" /> : tip === 'number' ? <CampNumar {...camp} min={0} /> : <input {...camp} type="text" />}
  </div>
  );
};

type PropsZile = {
  eticheta: string;
  zile: number[];
  onComuta: (zi: number) => void;
};

/** Zilele săptămânii, ca butoane care se aprind. */
export const ZileSaptamana = ({ eticheta, zile, onComuta }: PropsZile) => (
  <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
    <span className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta">{eticheta}</span>
    <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator" role="group" aria-label={eticheta}>
      {ZILE.map(([zi, scurt]) => (
        <button
          key={zi}
          type="button"
          className={`${sharedSala['admin-sala-filtru']}${zile.includes(zi) ? ' activ' : ''}`} data-css="admin-sala-filtru"
          aria-pressed={zile.includes(zi)}
          onClick={() => onComuta(zi)}
        >
          {scurt}
        </button>
      ))}
    </div>
  </div>
);
