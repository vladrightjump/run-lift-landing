import type { ReactNode } from 'react';
import { Tabs } from '../../../shared/ui/Tabs';
import styles from './Taburi.module.css';

const TABURI = [
  { id: 'acum', content: 'Acum' }, { id: 'progres', content: 'Progres' }, { id: 'sanatate', content: 'Sănătate' },
  { id: 'grup', content: 'Grup' }, { id: 'cont', content: 'Cont' },
] as const;
export type Tab = (typeof TABURI)[number]['id'];

export const tabId = (id: Tab) => `tab-${id}`;
const panelId = (id: Tab) => `panou-${id}`;

/**
 * Panourile rămân montate: un formular început și cifrele deja numărate nu o iau de la capăt.
 * Un panou lipsă scoate și tabul. Cu Sănătate, taburile devin o bară care plutește, jos pe telefon.
 */
export function Taburi({ activ, alege, panouri, necitite }: {
  /** Mesajele noi, care stau în primul tab. */
  necitite: number; activ: Tab; alege: (tab: Tab) => void; panouri: Record<Exclude<Tab, 'sanatate'>, ReactNode> & { sanatate?: ReactNode };
}) {
  const taburi = TABURI.filter(({ id }) => panouri[id]).map((t) => t.id === 'acum' && necitite > 0 ? { ...t, content: `Acum (${necitite})` } : t);
  const plutitor = !!panouri.sanatate;
  return <>
    <div className={plutitor ? styles.bara : styles.taburi}>
      <Tabs variant={plutitor ? 'plutitor' : 'line'} label="Secțiunile contului" tabs={taburi} selected={activ} onSelect={alege} tabId={tabId} panelId={panelId} />
    </div>
    {taburi.map(({ id }) => <div key={id} role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} hidden={id !== activ}
      className={`${styles.panou} ${plutitor ? styles.subBara : ''}`}>{panouri[id]}</div>)}
  </>;
}
