import adminStyles from '../../components/AdminStyles.module.css';
import styles from './AdminAntrenamentTab.module.css';
import { continutSaptamana, FAZE_SAPTAMANA, textSaptamana, type ContinutSaptamana } from './continutSaptamana';

type Props = {
  continut: ContinutSaptamana;
  onSchimba: (continut: ContinutSaptamana) => void;
};

const moduri = [
  ['text', 'Text liber'],
  ['faze', 'Pe faze'],
] as const;

export const EditorCorpSaptamana = ({ continut, onSchimba }: Props) => {
  const schimbaModul = (mod: ContinutSaptamana['mod']) => {
    if (mod === continut.mod) return;
    if (continut.mod === 'faze') {
      onSchimba({ mod: 'text', text: textSaptamana(continut) });
      return;
    }
    const recitit = continutSaptamana(continut.text);
    onSchimba(recitit.mod === 'faze' ? recitit : { mod: 'faze', faze: { notite: continut.text } });
  };

  const completate = continut.mod === 'faze'
    ? FAZE_SAPTAMANA.filter(({ cheie }) => cheie !== 'notite' && continut.faze[cheie]?.trim()).length
    : 0;

  return (
    <div className={styles['editor-corp']}>
      <div className={styles['bara-format']}>
        <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator" role="group" aria-label="Formatul antrenamentului">
          {moduri.map(([mod, eticheta]) => (
            <button
              key={mod}
              type="button"
              className={`${adminStyles['admin-sursa-tab']}${continut.mod === mod ? ' activ' : ''}`}
              data-css="admin-sursa-tab"
              aria-pressed={continut.mod === mod}
              onClick={() => schimbaModul(mod)}
            >
              {eticheta}
            </button>
          ))}
        </div>
        {continut.mod === 'faze' && <span className={styles['numar-faze']}>{completate} din 4 faze completate</span>}
      </div>

      {continut.mod === 'text' ? (
        <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
          <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="an-corp">
            Antrenamentul
          </label>
          <textarea
            id="an-corp"
            rows={10}
            value={continut.text}
            onChange={(e) => onSchimba({ mod: 'text', text: e.target.value })}
          />
          {continut.text.trim() && (
            <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Textul fără faze recunoscute trece în Notițe dacă schimbi formatul.</p>
          )}
        </div>
      ) : (
        <div className={styles['faze-editor']}>
          {FAZE_SAPTAMANA.map(({ cheie, eticheta, exemplu }) => (
            <div key={cheie} className={`${adminStyles['admin-config-camp']} ${styles['camp-faza']}`} data-css="admin-config-camp" data-notite={cheie === 'notite' || undefined}>
              <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor={`an-faza-${cheie}`}>
                {eticheta}
              </label>
              <textarea
                id={`an-faza-${cheie}`}
                rows={3}
                placeholder={exemplu}
                value={continut.faze[cheie] ?? ''}
                onChange={(e) => onSchimba({ mod: 'faze', faze: { ...continut.faze, [cheie]: e.target.value } })}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
