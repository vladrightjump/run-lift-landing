import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { dinCalendar } from '../lib/formatare';
import { ZILE_SCURTE, mutaLuni, mutaZile, zileLuna } from '../lib/zile';
import { Icon } from './Icon';
import styles from './Calendar.module.css';

const numeZi = dinCalendar({ day: 'numeric', month: 'long', year: 'numeric' });
const numeLuna = dinCalendar({ month: 'long', year: 'numeric' });
const lunaScurta = dinCalendar({ month: 'short' });

const PASI: Record<string, (zi: string) => string> = {
  ArrowLeft: (zi) => mutaZile(zi, -1), ArrowRight: (zi) => mutaZile(zi, 1),
  ArrowUp: (zi) => mutaZile(zi, -7), ArrowDown: (zi) => mutaZile(zi, 7),
  PageUp: (zi) => mutaLuni(zi, -1), PageDown: (zi) => mutaLuni(zi, 1),
};
/** Capetele între care textul `AAAA-LL-ZZ` se compară corect ca text. */
const PRIMA = '0001-01-01';
const ULTIMA = '9999-12-31';

type Props = {
  /** Ziua aleasă, `AAAA-LL-ZZ`, sau gol. */
  value: string;
  azi: string;
  min?: string;
  max?: string;
  onAlege: (zi: string) => void;
};

/**
 * Luna, cu ziua aleasă pe un disc de cerneală care alunecă la ziua nouă. Luna nouă intră
 * dinspre partea în care mergi, săptămână cu săptămână, ca pe culoare. O apăsare pe numele
 * lunii deschide cele douăsprezece luni ale anului.
 */
export const Calendar = ({ value, azi, min = PRIMA, max = ULTIMA, onAlege }: Props) => {
  const [cursor, setCursor] = useState(() => value || (azi < min ? min : azi > max ? max : azi));
  const [sens, setSens] = useState(0);
  const [luni, setLuni] = useState(false);
  const mutaFocus = useRef(false);

  const inLimite = (zi: string) => zi.length === 10 && zi >= min && zi <= max;
  const inLuna = (zi: string) => zi.length === 10 && zi.slice(0, 7) >= min.slice(0, 7) && zi.slice(0, 7) <= max.slice(0, 7);
  const mergi = (zi: string) => {
    setSens(Math.sign(zi.slice(0, 7).localeCompare(cursor.slice(0, 7))));
    setCursor(zi);
  };
  const zile = zileLuna(cursor);
  const loc = value.slice(0, 7) === cursor.slice(0, 7) ? zile.indexOf(value) : -1;
  const pas = luni ? 12 : 1;
  const inapoi = mutaLuni(cursor, -pas);
  const inainte = mutaLuni(cursor, pas);

  const laTasta = (e: KeyboardEvent) => {
    const tinta = PASI[e.key]?.(cursor);
    if (!tinta) return;
    e.preventDefault();
    if (!inLimite(tinta)) return;
    mutaFocus.current = true;
    mergi(tinta);
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.antet}>
        <button type="button" className={styles.pas} aria-label={luni ? 'Anul anterior' : 'Luna anterioară'} disabled={!inLuna(inapoi)} onClick={() => mergi(inapoi)}>
          <Icon nume="stanga" marime={18} />
        </button>
        <button type="button" className={styles.luna} aria-expanded={luni} onClick={() => setLuni(!luni)}>
          <span key={cursor.slice(0, 7)} aria-live="polite" data-sens={sens}>{luni ? cursor.slice(0, 4) : numeLuna(cursor)}</span>
          <Icon nume="jos" marime={14} />
        </button>
        <button type="button" className={styles.pas} aria-label={luni ? 'Anul următor' : 'Luna următoare'} disabled={!inLuna(inainte)} onClick={() => mergi(inainte)}>
          <Icon nume="dreapta" marime={18} />
        </button>
      </div>

      {luni ? (
        <div className={styles.luni} role="group" aria-label="Lunile anului">
          {Array.from({ length: 12 }, (_, i) => {
            const zi = mutaLuni(cursor, i + 1 - Number(cursor.slice(5, 7)));
            return (
              <button key={i} type="button" aria-label={numeLuna(zi)} aria-pressed={zi.slice(0, 7) === value.slice(0, 7)} disabled={!inLuna(zi)}
                style={{ '--i': i } as CSSProperties}
                onClick={() => { mergi(zi < min ? min : zi > max ? max : zi); setLuni(false); }}>
                {lunaScurta(zi)}
              </button>
            );
          })}
        </div>
      ) : (
        <div className={styles.zile} role="group" aria-label="Zilele lunii" onKeyDown={laTasta}>
          {ZILE_SCURTE.map((zi) => <span key={zi} className={styles.numeZi} aria-hidden="true">{zi}</span>)}
          <span className={styles.disc} data-vizibil={loc >= 0} aria-hidden="true"
            style={{ '--col': Math.max(loc, 0) % 7, '--rand': Math.floor(Math.max(loc, 0) / 7) } as CSSProperties} />
          {zile.map((zi, i) => {
            if (!zi) return <span key={i} aria-hidden="true" />;
            return (
              <button
                key={zi}
                ref={(el) => { if (el && zi === cursor && mutaFocus.current) { mutaFocus.current = false; el.focus(); } }}
                type="button"
                data-focus-initial={zi === cursor || undefined}
                tabIndex={zi === cursor ? 0 : -1}
                aria-label={numeZi(zi)}
                aria-pressed={zi === value}
                aria-current={zi === azi ? 'date' : undefined}
                disabled={!inLimite(zi)}
                data-sens={sens}
                style={{ '--rand': Math.floor(i / 7) } as CSSProperties}
                onClick={() => onAlege(zi)}
              >
                {Number(zi.slice(8))}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
