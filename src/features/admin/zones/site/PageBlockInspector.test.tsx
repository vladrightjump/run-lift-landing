// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newEditorialBlock, type AboutStoryBlock, type EditorialBlock } from '../../../../shared/content/sitePages';
import { PageBlockInspector } from './PageBlockInspector';

afterEach(cleanup);

const Banner = () => {
  const [block, setBlock] = useState<EditorialBlock | AboutStoryBlock>(() =>
    newEditorialBlock('banner', '00000000-0000-4000-8000-000000000001'));
  return <PageBlockInspector block={block} disabled={false} onChange={setBlock} />;
};

describe('Setările blocului din Pagini', () => {
  it('alege formatul cu aceleași opțiuni vizibile și accesibile și păstrează imaginea în ciornă', () => {
    render(<Banner />);
    const format = screen.getByRole('group', { name: 'Tip banner' });
    expect(within(format).getByRole('radio', { name: 'Imagine alăturată' })).toHaveProperty('checked', true);

    fireEvent.click(within(screen.getByRole('group', { name: 'Imagine' })).getByRole('radio', { name: 'Forță' }));
    fireEvent.click(within(format).getByRole('radio', { name: 'Bandă de anunț' }));
    expect(screen.queryByRole('group', { name: 'Imagine' })).toBeNull();

    fireEvent.click(within(format).getByRole('radio', { name: 'Afiș pe imagine' }));
    expect(within(screen.getByRole('group', { name: 'Imagine' })).getByRole('radio', { name: 'Forță' }))
      .toHaveProperty('checked', true);
    expect(screen.getByRole('combobox', { name: 'Animație la derulare' })).toHaveProperty('value', 'none');
  });

  it('explică linkul nevalid și păstrează textul introdus în ciornă', () => {
    render(<Banner />);
    const link = screen.getByRole('textbox', { name: 'Linkul butonului' });

    fireEvent.change(link, { target: { value: 'javascript:alert(1)' } });
    expect(link.getAttribute('aria-invalid')).toBe('true');
    expect(link.getAttribute('aria-describedby')).toBe(screen.getByText(/link HTTPS valid/).id);

    fireEvent.change(link, { target: { value: '  /antrenament  ' } });
    expect(link.hasAttribute('aria-invalid')).toBe(false);
    expect(link).toHaveProperty('value', '  /antrenament  ');
  });

  it('afișează sursa unui bloc de sistem fără câmpuri editabile', () => {
    render(<PageBlockInspector block={{ id: 'venue', kind: 'venue', visible: true }} systemTitle="Locație"
      disabled={false} onChange={vi.fn()} />);
    expect(screen.getByText('Locație')).toBeTruthy();
    expect(screen.getByText(/Poți schimba poziția și vizibilitatea/)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('salvează opțiunile vizuale și limitează textul fără să rupă caracterele', () => {
    const onChange = vi.fn();
    const block = newEditorialBlock('story', 'poveste');
    const view = render(<PageBlockInspector block={block} disabled={false} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox', { name: /Supratitlu/ }), { target: { value: 'Ediția 3' } });
    fireEvent.change(screen.getByRole('textbox', { name: /^Text \(/ }), { target: { value: '🏃'.repeat(701) } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Textul butonului' }), { target: { value: 'Rezervă' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Fără imagine' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Culoarea Run + Lift' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Animație la derulare' }), { target: { value: 'slide' } });
    expect(onChange.mock.calls.map(([change]) => change)).toEqual([
      { ...block, eyebrow: 'Ediția 3' }, { ...block, body: '🏃'.repeat(700) }, { ...block, label: 'Rezervă' },
      { ...block, image: null }, { ...block, tone: 'accent' }, { ...block, motion: 'slide' },
    ]);
    view.rerender(<PageBlockInspector block={block} disabled onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Conținut și aspect' })).toHaveProperty('disabled', true);
    view.rerender(<PageBlockInspector block={undefined} disabled={false} onChange={onChange} />);
    expect(screen.getByText(/Selectează un bloc/)).toBeTruthy();
  });
});
