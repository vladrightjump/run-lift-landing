import type { ComponentProps } from 'react';
import styles from './Card.module.css';

type Props = {
  highlighted?: boolean;
  /** Colțuri rotunjite, fără contur, pentru ecranele de cont. */
  compact?: boolean;
  /** `section` când cutia e o secțiune a paginii, `article` când e un rând de listă de sine stătător. */
  as?: 'div' | 'section' | 'article';
} & ComponentProps<'div'>;

/** Cutia comună. `highlighted` o conturează cu lime, pentru un răspuns sau o alegere. */
export const Card = ({ highlighted = false, compact = false, as: Tag = 'div', className, ...rest }: Props) => (
  <Tag {...rest} className={[styles.card, compact && styles.compact, highlighted && styles.highlighted, className].filter(Boolean).join(' ')} />
);
