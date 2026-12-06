import { useId, useRef, useState } from 'react';
import { BarbellIcon, CaretDownIcon, CheckIcon, HeartbeatIcon, NotePencilIcon, PersonSimpleRunIcon, PlusIcon, WindIcon } from '@phosphor-icons/react';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './AdminAntrenamentTab.module.css';
import { continutSaptamana, FAZE_SAPTAMANA, textSaptamana, type CheieFaza, type ContinutSaptamana } from '../../../antrenament/index';
import { InserareBlocAntrenament } from './InserareBlocAntrenament';

type Props = {
  continut: ContinutSaptamana;
  onSchimba: (continut: ContinutSaptamana) => void;
};

const moduri = [ ['faze', 'Pe faze'], ['text', 'Text liber'] ] as const;
const simboluri = { incalzire: HeartbeatIcon, alergare: PersonSimpleRunIcon, forta: BarbellIcon, revenire: WindIcon, notite: NotePencilIcon };
const totalFaze = FAZE_SAPTAMANA.length - 1;

export const EditorCorpSaptamana = ({ continut, onSchimba }: Props) => {
  const id = useId();
  const [activa, setActiva] = useState<CheieFaza | null>(() => continut.mod === 'faze'
    ? FAZE_SAPTAMANA.find(({ cheie }) => continut.faze[cheie]?.trim())?.cheie ?? 'incalzire'
    : 'notite');
  const [blocDeschis, setBlocDeschis] = useState(false);
  const textConvertit = useRef<string | null>(null);

  const schimbaModul = (mod: ContinutSaptamana['mod']) => {
    if (mod === continut.mod) return;
    if (continut.mod === 'faze') {
      setBlocDeschis(false);
      const original = textConvertit.current;
      textConvertit.current = null;
      const doarNotiteleOriginale = original !== null && continut.faze.notite === original
        && FAZE_SAPTAMANA.every(({ cheie }) => cheie === 'notite' || !continut.faze[cheie]);
      onSchimba({ mod: 'text', text: doarNotiteleOriginale ? original : textSaptamana(continut) });
      return;
    }
    const recitit = continutSaptamana(continut.text);
    if (recitit.mod === 'text') {
      textConvertit.current = continut.text;
      setActiva(continut.text.trim() ? 'notite' : 'incalzire');
    }
    onSchimba(recitit.mod === 'faze' ? recitit : { mod: 'faze', faze: { notite: continut.text } });
  };

  const completate = continut.mod === 'faze'
    ? FAZE_SAPTAMANA.filter(({ cheie }) => cheie !== 'notite' && continut.faze[cheie]?.trim()).length
    : 0;

  return (
    <div className={styles['editor-corp']}>
      <div className={styles['bara-format']}>
        <div className={styles.segmentat} role="group" aria-label="Formatul antrenamentului">
          {moduri.map(([mod, eticheta]) => (
            <button key={mod} type="button" aria-pressed={continut.mod === mod} onClick={() => schimbaModul(mod)}>
              {eticheta}
            </button>
          ))}
        </div>
        {continut.mod === 'faze' && (
          <div className={styles['progres-faze']}>
            <progress max={totalFaze} value={completate} aria-label="Faze completate" />
            <span>{completate} / {totalFaze} faze</span>
          </div>
        )}
      </div>
      {continut.mod === 'text' ? (
        <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
          <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="an-corp">Antrenamentul</label>
          <textarea id="an-corp" rows={10} value={continut.text} onChange={(e) => onSchimba({ mod: 'text', text: e.target.value })} />
          {continut.text.trim() && <p className={styles['nota-publica']}>Când alegi „Pe faze”, textul fără structură trece în Notițe.</p>}
        </div>
      ) : (
        <div className={styles['faze-editor']}>
          {FAZE_SAPTAMANA.map(({ cheie, eticheta, exemplu }) => {
            const valoare = continut.faze[cheie] ?? '';
            const completa = valoare.trim() !== '';
            const deschisa = activa === cheie;
            const Simbol = simboluri[cheie];
            const idCamp = `${id}-${cheie}`;
            const schimba = (text: string) => onSchimba({ mod: 'faze', faze: { ...continut.faze, [cheie]: text } });
            const bloc = cheie === 'alergare' || cheie === 'forta';

            return (
              <div key={cheie} className={styles['camp-faza']} data-deschisa={deschisa || undefined}>
                <button
                  className={styles['alege-faza']}
                  type="button"
                  aria-label={eticheta}
                  aria-describedby={completa ? `${idCamp}-stare` : undefined}
                  aria-expanded={deschisa}
                  aria-controls={`${idCamp}-panou`}
                  onClick={() => { setActiva(deschisa ? null : cheie); setBlocDeschis(false); }}
                >
                  <span className={styles['simbol-faza']} data-completa={completa || undefined}><Simbol size={19} aria-hidden="true" /></span>
                  <span className={styles['titlu-faza']}>
                    <strong>{eticheta}</strong>
                    {!deschisa && completa && <span>{valoare.trim().split('\n', 1)[0]}</span>}
                  </span>
                  {completa && (
                    <>
                      <CheckIcon size={16} className={styles['faza-bifa']} aria-hidden="true" />
                      <span id={`${idCamp}-stare`} hidden>Fază completată</span>
                    </>
                  )}
                  <CaretDownIcon size={15} className={styles['faza-sageata']} aria-hidden="true" />
                </button>
                <div id={`${idCamp}-panou`} className={styles['detalii-faza']} hidden={!deschisa}>
                  {deschisa && (
                    <>
                      <textarea aria-label={eticheta} id={idCamp} rows={3} placeholder={exemplu} value={valoare} onChange={(e) => schimba(e.target.value)} />
                      {cheie === 'notite' && <span className={styles['nota-publica']}>Notițele apar pe pagina publică.</span>}
                      {bloc && (
                        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" aria-expanded={blocDeschis} onClick={() => setBlocDeschis(!blocDeschis)}>
                          <PlusIcon size={16} aria-hidden="true" /> {cheie === 'alergare' ? 'Adaugă intervale' : 'Adaugă exercițiu'}
                        </button>
                      )}
                      {bloc && blocDeschis && (
                        <InserareBlocAntrenament faza={cheie} onAdauga={(instructiune) => {
                          schimba(valoare.trim() ? `${valoare}${valoare.endsWith('\n') ? '' : '\n'}${instructiune}` : instructiune);
                        }} />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
