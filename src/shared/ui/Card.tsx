import type { ComponentProps } from 'react';
import styles from './Card.module.css';

/** Cutia comună. `highlighted` o conturează cu lime, pentru un răspuns sau o alegere. */
export const Card = ({ highlighted = false, className, ...rest }: { highlighted?: boolean } & ComponentProps<'div'>) => (
  <div {...rest} className={[styles.card, highlighted && styles.highlighted, className].filter(Boolean).join(' ')} />
);
