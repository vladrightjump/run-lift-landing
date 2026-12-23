// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Tabs } from './Tabs';

/** Taburile comune: o singură alegere, mutată cu mouse-ul sau de la tastatură, cu focusul după ea. */

afterEach(cleanup);

const TABS = [
  { id: 'unu', content: 'Unu' },
  { id: 'doi', content: 'Doi' },
  { id: 'trei', content: 'Trei' },
] as const;
type Id = (typeof TABS)[number]['id'];

const Example = ({ onSelect }: { onSelect?: (id: Id) => void }) => {
  const [selected, setSelected] = useState<Id>('unu');
  return (
    <Tabs
      label="Exemplu"
      tabs={TABS}
      selected={selected}
      onSelect={(id) => { setSelected(id); onSelect?.(id); }}
      tabId={(id) => `tab-${id}`}
      panelId={(id) => `panou-${id}`}
      hook="ex"
    />
  );
};

const tab = (name: string) => screen.getByRole('tab', { name });

describe('Tabs', () => {
  it('leagă fiecare tab de panoul lui și ține în ordinea Tab doar tabul ales', () => {
    render(<Example />);
    expect(screen.getByRole('tablist', { name: 'Exemplu' }).getAttribute('data-css')).toBe('ex-tabs');
    expect(tab('Unu').id).toBe('tab-unu');
    expect(tab('Unu').getAttribute('aria-controls')).toBe('panou-unu');
    expect(tab('Unu').getAttribute('data-css')).toBe('ex-tab');
    expect(screen.getAllByRole('tab').map((t) => [t.getAttribute('aria-selected'), t.tabIndex])).toEqual([
      ['true', 0], ['false', -1], ['false', -1],
    ]);
  });

  it('alege la clic', () => {
    render(<Example />);
    fireEvent.click(tab('Doi'));
    expect(tab('Doi').getAttribute('aria-selected')).toBe('true');
    expect(tab('Unu').getAttribute('aria-selected')).toBe('false');
  });

  it.each([
    ['ArrowRight', 'Unu', 'Doi'],
    ['ArrowRight', 'Trei', 'Unu'],
    ['ArrowLeft', 'Unu', 'Trei'],
    ['Home', 'Trei', 'Unu'],
    ['End', 'Unu', 'Trei'],
  ])('%s de pe „%s" duce alegerea și focusul pe „%s"', (key, from, to) => {
    render(<Example />);
    fireEvent.click(tab(from));
    fireEvent.keyDown(tab(from), { key });
    expect(tab(to).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab(to));
  });

  it('o tastă fără rol nu schimbă nimic', () => {
    const onSelect = vi.fn();
    render(<Example onSelect={onSelect} />);
    fireEvent.keyDown(tab('Unu'), { key: 'a' });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
