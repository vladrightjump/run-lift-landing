import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import styles from './Tabs.module.css';

type Tab<Id extends string> = { id: Id; content: ReactNode };

type Props<Id extends string> = {
  /** Numele listei, pentru cititoarele de ecran. */
  label: string;
  tabs: readonly Tab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
  tabId: (id: Id) => string;
  panelId: (id: Id) => string;
  /** `large` pentru taburile unei secțiuni de prezentare, `line` pentru cele ale unui ecran de lucru, `plutitor` pentru o bară care plutește. */
  variant?: keyof typeof VARIANTS;
  /** Numele pe care le caută testele: `x` dă `x-tabs` pe listă și `x-tab` pe fiecare tab. */
  hook?: string;
};

const VARIANTS = { large: styles.large, line: styles.line, plutitor: styles.plutitor };

/**
 * O listă de taburi după modelul WAI-ARIA, cu activare automată: selecția se schimbă la
 * atingere, clic sau tastă, niciodată la hover. Săgețile ciclează, Home și End sar la
 * capete, iar doar tabul ales e în ordinea Tab. Panourile le randează pagina, cu
 * `role="tabpanel"` și id-urile din `tabId` și `panelId`.
 */
export const Tabs = <Id extends string>({ label, tabs, selected, onSelect, tabId, panelId, variant = 'large', hook }: Props<Id>) => {
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent) => {
    const now = tabs.findIndex(({ id }) => id === selected);
    const target = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const index = (target + tabs.length) % tabs.length;
    onSelect(tabs[index].id);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[index]?.focus();
  };

  return (
    <div ref={list} className={`${styles.tabs} ${VARIANTS[variant]}`} data-css={hook && `${hook}-tabs`} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map(({ id, content }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={tabId(id)}
          aria-selected={id === selected}
          aria-controls={panelId(id)}
          tabIndex={id === selected ? 0 : -1}
          className={styles.tab}
          data-css={hook && `${hook}-tab`}
          onClick={() => onSelect(id)}
        >
          {content}
        </button>
      ))}
      {variant !== 'large' && (
        <span className={styles.marker} style={{ width: variant === 'plutitor' ? `calc((100% - 2 * var(--space-6)) / ${tabs.length})` : `${100 / tabs.length}%`, transform: `translateX(${tabs.findIndex(({ id }) => id === selected) * 100}%)` }} aria-hidden="true" />
      )}
    </div>
  );
};
