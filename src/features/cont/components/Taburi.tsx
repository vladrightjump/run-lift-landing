import type { ReactNode } from 'react';
import { Tabs } from '../../../shared/ui/Tabs';
import styles from './Taburi.module.css';

const TABURI = [
  { id: 'acum', content: 'Acum' }, { id: 'progres', content: 'Progres' },
  { id: 'grup', content: 'Grup' }, { id: 'cont', content: 'Cont' },
] as const;
export type Tab = (typeof TABURI)[number]['id'];

const tabId = (id: Tab) => `tab-${id}`;
const panelId = (id: Tab) => `panou-${id}`;

/** Panourile rămân montate: un formular început și cifrele deja numărate nu o iau de la capăt. */
export function Taburi({ activ, alege, panouri }: { activ: Tab; alege: (tab: Tab) => void; panouri: Record<Tab, ReactNode> }) {
  return <>
    <div className={styles.taburi}>
      <Tabs variant="line" label="Secțiunile contului" tabs={TABURI} selected={activ} onSelect={alege} tabId={tabId} panelId={panelId} />
    </div>
    {TABURI.map(({ id }) => <div key={id} role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} hidden={id !== activ}
      className={styles.panou}>{panouri[id]}</div>)}
  </>;
}
