import { useRef, useState, type ComponentProps } from 'react';
import { aziLaChisinau, dinCalendar } from '../lib/formatare';
import { Button } from './Button';
import { Calendar } from './Calendar';
import { Ceas } from './Ceas';
import { Icon } from './Icon';
import { Segmente } from './Segmente';
import { Suprapunere } from './Suprapunere';
import { scrieInCamp } from './scrieInCamp';
import { useEsteTelefon } from './useEsteTelefon';
import styles from './CampTimp.module.css';

type Tip = 'date' | 'time' | 'datetime-local';
type Props = Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'min' | 'max'> &
  { type: Tip; value?: string; defaultValue?: string; min?: string; max?: string };

const ziAleasa = dinCalendar({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const TITLU = { date: 'Alege data', time: 'Alege ora', 'datetime-local': 'Alege data și ora' };

/** „sâm, 26 dec. 2026, 11:00", oricare ar fi limba browserului. */
const caText = (tip: Tip, valoare: string) => {
  const [zi, ora = ''] = tip === 'time' ? ['', valoare] : valoare.split('T');
  return [zi && ziAleasa(zi), ora.slice(0, 5)].filter(Boolean).join(', ');
};

/**
 * Data și ora. Dedesubt e câmpul browserului: ține valoarea, validarea și scrisul de la
 * tastatură, segment cu segment. La clic sau la atingere se deschide calendarul ori ceasul
 * nostru, iar valoarea se citește în română. Butonul e doar pentru mouse și deget; din taste,
 * foaia se deschide cu Alt și săgeata în jos sau cu F4, ca la browser.
 */
export const CampTimp = ({ type, className, onChange, onKeyDown, ...input }: Props) => {
  const cutie = useRef<HTMLSpanElement>(null);
  const [ancora, setAncora] = useState<HTMLInputElement | null>(null);
  const [propriu, setPropriu] = useState(input.defaultValue ?? '');
  const [scrie, setScrie] = useState(false);
  const [pagina, setPagina] = useState<'zi' | 'ora'>('zi');
  const telefon = useEsteTelefon();
  const valoare = input.value ?? propriu;
  const inert = input.disabled || input.readOnly;

  const deschide = () => {
    if (inert) return;
    setPagina('zi');
    setScrie(false);
    setAncora(cutie.current!.querySelector('input'));
  };
  const inchide = () => setAncora(null);
  const pune = (noua: string) => ancora && scrieInCamp(ancora, noua);

  const [zi, ora = ''] = type === 'time' ? ['', valoare] : valoare.split('T');
  const azi = aziLaChisinau();
  const alegeZi = (noua: string) => {
    if (type === 'date') {
      pune(noua);
      // Discul ajunge întâi la ziua nouă, apoi foaia se închide.
      setTimeout(inchide, 260);
      return;
    }
    pune(`${noua}T${ora || '12:00'}`);
    if (telefon) setTimeout(() => setPagina('ora'), 260);
  };
  const calendar = <Calendar value={zi} azi={azi} min={input.min?.slice(0, 10)} max={input.max?.slice(0, 10)} onAlege={alegeZi} />;
  const ceas = <Ceas value={ora.slice(0, 5)} onSchimba={(noua) => pune(type === 'time' ? noua : `${zi || azi}T${noua}`)} />;
  const amandoua = type === 'datetime-local';

  return (
    <span ref={cutie} className={styles.camp} data-scrie={scrie}>
      <input
        {...input}
        type={type}
        className={className}
        onChange={(e) => { setPropriu(e.target.value); onChange?.(e); }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if ((e.altKey && e.key === 'ArrowDown') || e.key === 'F4' || e.key === ' ') { e.preventDefault(); deschide(); }
        }}
        onKeyUp={() => setScrie(true)}
        onBlur={(e) => { setScrie(false); input.onBlur?.(e); }}
      />
      {/* Text din CSS, ca să nu intre în numele câmpului când stă într-un `<label>`. */}
      <span className={styles.citit} data-gol={!valoare} data-text={valoare ? caText(type, valoare) : TITLU[type]} aria-hidden="true" />
      <button type="button" className={styles.deschide} tabIndex={-1} aria-hidden="true" disabled={inert}
        onPointerDown={(e) => e.preventDefault()} onClick={deschide}>
        <Icon nume={type === 'time' ? 'ceas' : 'calendar'} marime={18} />
      </button>
      {ancora && (
        <Suprapunere tip="popover" titlu={TITLU[type]} ancora={ancora} clasa={`${styles.foaie} ${amandoua ? styles.lata : ''}`} onInchide={inchide}>
          {amandoua && telefon && (
            <Segmente eticheta="Ce alegi" className={styles.pagini}>
              <button type="button" aria-pressed={pagina === 'zi'} onClick={() => setPagina('zi')}>Data</button>
              <button type="button" aria-pressed={pagina === 'ora'} onClick={() => setPagina('ora')}>Ora</button>
            </Segmente>
          )}
          <div className={styles.corp}>
            {type !== 'time' && (!telefon || pagina === 'zi' || !amandoua) && calendar}
            {type !== 'date' && (!telefon || pagina === 'ora' || !amandoua) && ceas}
          </div>
          <div className={styles.jos}>
            {!input.required && valoare && <Button compact variant="link" onClick={() => { pune(''); inchide(); }}>Șterge</Button>}
            {type === 'date'
              ? (!input.min || azi >= input.min) && (!input.max || azi <= input.max) && <Button compact variant="ghost" onClick={() => alegeZi(azi)}>Azi</Button>
              : <Button compact onClick={inchide}>Gata</Button>}
          </div>
        </Suprapunere>
      )}
    </span>
  );
};
