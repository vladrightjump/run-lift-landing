import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import styles from './Ceas.module.css';

/** Cele două culoare: ora pe cel dinăuntru, minutele pe cel din afară. Raze pe o planșă de 280. */
const RAZE = { ora: 78, minut: 116 };
const PE_TUR = { ora: 24, minut: 60 };
type Culoar = keyof typeof RAZE;

const doua = (n: number) => String(n).padStart(2, '0');
const punct = (tur: number, raza: number) => [140 + raza * Math.sin(tur * 2 * Math.PI), 140 - raza * Math.cos(tur * 2 * Math.PI)];
/** Unghiul nou, pe drumul scurt: de la 23 la 00 se trece peste vârf, nu înapoi tot turul. */
const drumScurt = (de: number, la: number) => de + ((((la - de) % 1) + 1.5) % 1) - .5;

type Props = {
  /** Ora, `HH:MM`, sau gol. */
  value: string;
  onSchimba: (ora: string) => void;
};

/**
 * Ceasul: tragi punctul pe culoarul lui sau scrii cifrele din mijloc. Ora se vede cât tragi,
 * dar pleacă din componentă abia când ridici degetul. Tras, minutul sare din cinci în cinci;
 * din taste merge unul câte unul.
 */
export const Ceas = ({ value, onSchimba }: Props) => {
  const [tras, setTras] = useState<{ culoar: Culoar; ora: number; minut: number } | null>(null);
  const cifre = useRef('');
  const ales = tras ?? (value ? { ora: Number(value.slice(0, 2)), minut: Number(value.slice(3, 5)) } : { ora: 12, minut: 0 });
  const [tururi, setTururi] = useState({ ora: ales.ora / 24, minut: ales.minut / 60 });
  const tinta = { ora: drumScurt(tururi.ora, ales.ora / 24), minut: drumScurt(tururi.minut, ales.minut / 60) };
  if (Math.abs(tinta.ora - tururi.ora) + Math.abs(tinta.minut - tururi.minut) > 1e-6) setTururi(tinta);
  const scrie = (ora: number, minut: number) => onSchimba(`${doua(ora)}:${doua(minut)}`);

  const dinPunct = (e: PointerEvent<SVGSVGElement>, culoar?: Culoar) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 280 - 140;
    const y = (e.clientY - r.top) / r.height * 280 - 140;
    const pe = culoar ?? (Math.hypot(x, y) > (RAZE.ora + RAZE.minut) / 2 ? 'minut' : 'ora');
    const tur = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;
    const { ora, minut } = ales;
    return pe === 'ora' ? { culoar: pe, minut, ora: Math.round(tur * 24) % 24 } : { culoar: pe, ora, minut: Math.round(tur * 12) % 12 * 5 };
  };

  const laTasta = (e: KeyboardEvent, culoar: Culoar) => {
    const total = PE_TUR[culoar];
    const acum = ales[culoar];
    const pune = (n: number) => {
      const v = (n + total) % total;
      scrie(culoar === 'ora' ? v : ales.ora, culoar === 'minut' ? v : ales.minut);
    };
    const pas = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (pas) { e.preventDefault(); cifre.current = ''; pune(acum + pas); return; }
    if (!/^\d$/.test(e.key)) return;
    e.preventDefault();
    const scris = cifre.current + e.key;
    const n = Number(scris) < total ? Number(scris) : Number(e.key);
    cifre.current = scris.length === 1 ? scris : '';
    pune(n);
  };

  const culoar = (nume: Culoar) => {
    const raza = RAZE[nume];
    const [pas, aproape] = nume === 'ora' ? [1, 1] : [5, 3];
    const acum = ales[nume];
    // Alergătorul poartă mereu cifra lui; cele pe care le-ar acoperi pe jumătate se dau la o parte.
    const semne = [...new Set([...Array.from({ length: PE_TUR[nume] / pas }, (_, i) => i * pas), acum])];
    const departe = (v: number) => Math.min(Math.abs(v - acum), PE_TUR[nume] - Math.abs(v - acum));
    return (
      <g data-culoar={nume} style={{ '--tur': `${tururi[nume]}turn` } as CSSProperties}>
        <circle className={styles.pista} cx="140" cy="140" r={raza} />
        <circle className={styles.drum} cx="140" cy="140" r={raza + 17} pathLength="1" transform="rotate(-90 140 140)" strokeDasharray={`${ales[nume] / PE_TUR[nume]} 1`} />
        <g className={styles.brat}><circle className={styles.alergator} cx="140" cy={140 - raza} r="16" /></g>
        {semne.map((v) => {
          const [x, y] = punct(v / PE_TUR[nume], raza);
          return nume === 'ora' && v % 2 && v !== acum
            ? <circle key={v} className={styles.punct} cx={x} cy={y} r="1.5" />
            : <text key={v} className={styles.cifra} data-ales={v === acum} data-acoperit={v !== acum && departe(v) <= aproape} x={x} y={y}>{doua(v)}</text>;
        })}
      </g>
    );
  };

  const spin = (nume: Culoar, eticheta: string) => (
    <span role="spinbutton" tabIndex={0} data-focus-initial={nume === 'ora' || undefined} aria-label={eticheta}
      aria-valuenow={ales[nume]} aria-valuemin={0} aria-valuemax={PE_TUR[nume] - 1} aria-valuetext={value || tras ? doua(ales[nume]) : 'nealeasă'}
      data-tras={tras?.culoar === nume} onKeyDown={(e) => laTasta(e, nume)}>
      {value || tras ? doua(ales[nume]) : '––'}
    </span>
  );

  return (
    <div className={styles.ceas} data-tras={tras !== null}>
      <svg viewBox="0 0 280 280" aria-hidden="true"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setTras(dinPunct(e)); }}
        onPointerMove={(e) => { if (tras) setTras(dinPunct(e, tras.culoar)); }}
        onPointerUp={() => { if (tras) scrie(tras.ora, tras.minut); setTras(null); }}
        onPointerCancel={() => setTras(null)}>
        {culoar('minut')}
        {culoar('ora')}
      </svg>
      <div className={styles.ora}>{spin('ora', 'Ora')}<i aria-hidden="true">:</i>{spin('minut', 'Minutul')}</div>
    </div>
  );
};
