import styles from './SectionHead.module.css';
import type { ReactNode } from 'react';

type Props = {
  /** Numărul afișat (01, 02…), derivat din poziția secțiunii pe pagină. */
  num: string;
  children: ReactNode;
  /** Numele în plus pe care le caută testele paginii: `x` dă `x-head` și `x-num`. */
  hook?: string;
};

/**
 * Antetul de secțiune al paginilor publice: numărul, o linie până la margine și
 * titlul la scară de afiș, dezvăluit odată cu derularea.
 */
export const SectionHead = ({ num, children, hook }: Props) => (
  <div className={styles.head} data-css={hook ? `e3-sec-head ${hook}-head` : 'e3-sec-head'}>
    <span className={styles.num} data-css={hook ? `e3-title-num ${hook}-num` : 'e3-title-num'}>{num}</span>
    <h2 className={styles.title} data-css="e3-title">{children}</h2>
  </div>
);
