import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ConfidentialitatePage } from './ConfidentialitatePage';

afterEach(() => { cleanup(); window.location.hash = ''; });

describe('politica de confidențialitate', () => {
  it('spune cine răspunde, unde îi scrii și din ce dată e valabilă', () => {
    render(<ConfidentialitatePage />);
    const operator = screen.getByRole('region', { name: 'Cine răspunde de datele tale' });
    expect(within(operator).getByText('Vladislav Filip')).toBeDefined();
    expect(within(operator).getByRole('link', { name: 'contact@runlift.md' }).getAttribute('href')).toBe('mailto:contact@runlift.md');
    expect(screen.getByText('25 decembrie 2026').getAttribute('datetime')).toBe('2026-12-25');
    expect(document.body.textContent).not.toMatch(/DE COMPLETAT|DE CONFIRMAT|gmail\.com/i);
  });

  it('titlul paginii revine la plecare', () => {
    document.title = 'Înainte';
    const { unmount } = render(<ConfidentialitatePage />);
    expect(document.title).toMatch(/confidențialitate/i);
    unmount();
    expect(document.title).toBe('Înainte');
  });

  it('linkul din acordul pentru ceas deschide direct secțiunea lui', () => {
    window.location.hash = '#ceas';
    const deruleaza = vi.fn();
    const vechi = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { deruleaza(this.id); };
    try { render(<ConfidentialitatePage />); } finally { Element.prototype.scrollIntoView = vechi; }
    expect(deruleaza).toHaveBeenCalledWith('ceas');
  });
});
