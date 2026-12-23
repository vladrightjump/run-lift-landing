import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Checkbox, Field, FormError, PasswordField, SelectField, TextareaField } from './Field';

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

describe('Field, textul de sub câmp', () => {
  it('arată indiciul, apoi eroarea în locul lui, cu câmpul marcat', () => {
    const { rerender } = render(<Field label="Email" hint="Îl folosim doar pentru confirmare." />);
    expect(screen.getByText('Îl folosim doar pentru confirmare.')).toBeTruthy();
    expect(screen.getByRole('textbox').hasAttribute('aria-invalid')).toBe(false);
    rerender(<Field label="Email" hint="Îl folosim doar pentru confirmare." error="Adresa nu e validă." />);
    expect(screen.queryByText('Îl folosim doar pentru confirmare.')).toBeNull();
    expect(screen.getByText('Adresa nu e validă.')).toBeTruthy();
    expect(screen.getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('TextareaField și SelectField', () => {
  it('leagă eticheta, marchează eroarea și dau câmpul prin `ref`', () => {
    const text = createRef<HTMLTextAreaElement>();
    render(<TextareaField ref={text} label="Comentariu" name="comentariu" error="Scrie ceva." />);
    const camp = screen.getByRole('textbox', { name: /Comentariu/ });
    text.current?.focus();
    expect(document.activeElement).toBe(camp);
    expect(camp.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Scrie ceva.')).toBeTruthy();
  });

  it('alege o opțiune, iar dezactivat nu primește focusul', () => {
    const onChange = vi.fn();
    const options = <><option value="5">5 km</option><option value="10">10 km</option></>;
    const { rerender } = render(<SelectField label="Proba" defaultValue="5" onChange={(e) => onChange(e.target.value)}>{options}</SelectField>);
    fireEvent.change(screen.getByRole('combobox', { name: 'Proba' }), { target: { value: '10' } });
    expect(onChange).toHaveBeenCalledWith('10');
    rerender(<SelectField label="Proba" defaultValue="5" disabled>{options}</SelectField>);
    screen.getByRole('combobox').focus();
    expect(document.activeElement).not.toBe(screen.getByRole('combobox'));
  });
});

describe('PasswordField', () => {
  it('arată și ascunde parola fără să trimită formularul', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(<form onSubmit={onSubmit}><PasswordField id="parola" label="Parolă" /></form>);
    const camp = screen.getByLabelText('Parolă');
    expect(camp.getAttribute('type')).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Arată parola' }));
    expect(camp.getAttribute('type')).toBe('text');
    const ascunde = screen.getByRole('button', { name: 'Ascunde parola' });
    expect(ascunde.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(ascunde);
    expect(camp.getAttribute('type')).toBe('password');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('leagă de câmp și indiciul, și eroarea formularului', () => {
    render(<PasswordField id="parola" label="Parolă nouă" hint="Cel puțin 12 caractere." invalid aria-describedby="eroare" />);
    const camp = screen.getByLabelText('Parolă nouă');
    expect(camp.getAttribute('aria-describedby')).toBe('parola-hint eroare');
    expect(document.getElementById('parola-hint')?.textContent).toBe('Cel puțin 12 caractere.');
    expect(camp.getAttribute('aria-invalid')).toBe('true');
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

describe('Checkbox, eroarea ei', () => {
  it('stă sub rând și marchează bifa', () => {
    render(<Checkbox error="Trebuie să fii de acord.">Accept</Checkbox>);
    expect(screen.getByRole('checkbox', { name: 'Accept' }).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Trebuie să fii de acord.').closest('label')).toBeNull();
  });
});

describe('FormError', () => {
  it('se anunță singură', () => {
    render(<FormError>Verifică datele.</FormError>);
    expect(screen.getByRole('alert').textContent).toBe('Verifică datele.');
  });
});
