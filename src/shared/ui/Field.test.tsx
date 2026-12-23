import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Checkbox, Field, FormError } from './Field';

/** Câmpurile comune: eticheta legată, starea greșită spusă și în ARIA, focusul și tastatura. */

afterEach(cleanup);

describe('Field', () => {
  it('leagă eticheta de câmp și trimite mai departe ce scrie omul', () => {
    const onChange = vi.fn();
    render(<Field label="Telefon" type="tel" data-css="gw-field" value="" onChange={(e) => onChange(e.target.value)} />);
    const camp = screen.getByLabelText('Telefon');
    expect(camp.getAttribute('type')).toBe('tel');
    expect(camp.closest('label')?.getAttribute('data-css')).toBe('gw-field');
    fireEvent.change(camp, { target: { value: '069' } });
    expect(onChange).toHaveBeenCalledWith('069');
  });

  it('spune că e greșit doar când e', () => {
    const { rerender } = render(<Field label="Email" invalid />);
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    rerender(<Field label="Email" invalid={false} />);
    expect(screen.getByLabelText('Email').hasAttribute('aria-invalid')).toBe(false);
  });

  it('dezactivat, nu primește focusul', () => {
    const { rerender } = render(<Field label="Email" />);
    const camp = screen.getByLabelText('Email');
    camp.focus();
    expect(document.activeElement).toBe(camp);
    camp.blur();
    rerender(<Field label="Email" disabled />);
    camp.focus();
    expect(document.activeElement).not.toBe(camp);
  });
});

describe('Checkbox', () => {
  it('se bifează și din text, iar linkul din text nu o schimbă', () => {
    const onChange = vi.fn();
    render(
      <Checkbox checked={false} onChange={(e) => onChange(e.target.checked)}>
        Accept <a href="#regulament">regulamentul</a>
      </Checkbox>
    );
    fireEvent.click(screen.getByText('Accept'));
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('dă pagina înapoi la bifă prin `ref`', () => {
    const bifa = createRef<HTMLInputElement>();
    render(<Checkbox ref={bifa} invalid>Accept</Checkbox>);
    bifa.current?.focus();
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Accept' }));
    expect(bifa.current?.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('FormError', () => {
  it('se anunță singură', () => {
    render(<FormError>Verifică datele.</FormError>);
    expect(screen.getByRole('alert').textContent).toBe('Verifică datele.');
  });
});
