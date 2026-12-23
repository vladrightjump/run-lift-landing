import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import { ZILE } from '../configBot';

type PropsCamp = {
  eticheta: string;
  id: string;
  valoare: string;
  tip?: 'text' | 'time' | 'number';
  indiciu?: string;
  onSchimba: (v: string) => void;
};

/** Un câmp al setărilor, cu eticheta lui. */
export const Camp = ({ eticheta, id, valoare, tip = 'text', indiciu, onSchimba }: PropsCamp) => (
  <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
    <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor={id}>
      {eticheta}
    </label>
    <input
      id={id}
      type={tip}
      min={tip === 'number' ? 0 : undefined}
      autoComplete="off"
      placeholder={indiciu}
      value={valoare}
      onChange={(e) => onSchimba(e.target.value)}
    />
  </div>
);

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
