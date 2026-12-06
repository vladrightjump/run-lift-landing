import { useRef, useState } from 'react';
import { PlusIcon } from '@phosphor-icons/react';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './AdminAntrenamentTab.module.css';

const numarIntreg = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
const pozitiv = (value: string) => numarIntreg(value) && Number(value) > 0;

export const InserareBlocAntrenament = ({
  faza, onAdauga,
}: {
  faza: 'alergare' | 'forta';
  onAdauga: (instructiune: string) => void;
}) => {
  const alergare = faza === 'alergare';
  const [repetari, setRepetari] = useState('');
  const [cantitate, setCantitate] = useState('');
  const [pauza, setPauza] = useState('');
  const [exercitiu, setExercitiu] = useState('');
  const primulCamp = useRef<HTMLInputElement>(null);
  const valid = pozitiv(repetari) && pozitiv(cantitate) && (!pauza || numarIntreg(pauza)) && (alergare || exercitiu.trim() !== '');
  const adauga = () => {
    if (!valid) return;
    const prescriptie = `${Number(repetari)} × ${Number(cantitate)}`;
    const bloc = alergare ? `${prescriptie} m` : `${exercitiu.trim()} · ${prescriptie}`;
    onAdauga(pauza ? `${bloc} · pauză ${Number(pauza)} s` : bloc);
    setRepetari('');
    setCantitate('');
    setPauza('');
    setExercitiu('');
    primulCamp.current?.focus();
  };

  return (
    <fieldset className={styles['bloc-rapid']} aria-label={alergare ? 'Bloc de intervale' : 'Bloc de forță'}>
      {!alergare && (
        <label className={styles.exercitiu}>
          Exercițiu
          <input ref={primulCamp} value={exercitiu} onChange={(e) => setExercitiu(e.target.value)} placeholder="De ex. Genuflexiuni" />
        </label>
      )}
      <label>
        {alergare ? 'Repetări' : 'Serii'}
        <input ref={alergare ? primulCamp : undefined} type="number" min={1} step={1} inputMode="numeric" value={repetari} onChange={(e) => setRepetari(e.target.value)} />
      </label>
      <label>
        {alergare ? 'Distanță (m)' : 'Repetări'}
        <input type="number" min={1} step={1} inputMode="numeric" value={cantitate} onChange={(e) => setCantitate(e.target.value)} />
      </label>
      <label>
        Pauză (s)
        <input type="number" min={0} step={1} inputMode="numeric" value={pauza} onChange={(e) => setPauza(e.target.value)} placeholder="Opțional" />
      </label>
      <button type="button" onClick={adauga} className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={!valid}>
        <PlusIcon size={16} aria-hidden="true" /> Inserează
      </button>
    </fieldset>
  );
};
