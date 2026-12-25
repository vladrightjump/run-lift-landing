import { useRef, type ComponentProps } from 'react';
import { Icon } from './Icon';
import styles from './CampNumar.module.css';

/**
 * Un număr cu minus și plus la îndemână. Câmpul rămâne cel al browserului, cu limitele și
 * săgețile lui de la tastatură, deci butoanele sunt doar pentru mouse și deget.
 */
export const CampNumar = ({ className, ...input }: Omit<ComponentProps<'input'>, 'type'>) => {
  const cutie = useRef<HTMLSpanElement>(null);
  const muta = (sens: 1 | -1) => {
    const camp = cutie.current!.querySelector('input')!;
    if (sens > 0) camp.stepUp(); else camp.stepDown();
    camp.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const buton = (sens: 1 | -1) => (
    <button type="button" tabIndex={-1} aria-hidden="true" disabled={input.disabled || input.readOnly} onPointerDown={(e) => e.preventDefault()} onClick={() => muta(sens)}>
      <Icon nume={sens > 0 ? 'plus' : 'minus'} marime={16} />
    </button>
  );
  return (
    <span ref={cutie} className={styles.camp}>
      <input {...input} type="number" className={className} />
      <span className={styles.pasi}>{buton(-1)}{buton(1)}</span>
    </span>
  );
};
