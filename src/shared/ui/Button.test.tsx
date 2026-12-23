import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Button } from './Button';

/**
 * Butonul comun: ce element iese, când primește focus și ce face dezactivat. Culorile se
 * văd în `npm run capturi`.
 */

afterEach(cleanup);

describe('Button', () => {
  it('nu trimite formularul din jur decât dacă i se cere', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Închide</Button>
        <Button type="submit">Trimite</Button>
      </form>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Închide' }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('cu `href` e un link adevărat, la care se ajunge cu tastatura', () => {
    render(<Button href="/" data-css="cs-cta">Înapoi</Button>);
    const link = screen.getByRole('link', { name: 'Înapoi' });
    expect(link.getAttribute('href')).toBe('/');
    expect(link.getAttribute('data-css')).toBe('cs-cta');
    link.focus();
    expect(document.activeElement).toBe(link);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('primește focusul când e activ și îl refuză dezactivat, ca și clickul', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button variant="secondary" onClick={onClick}>Da</Button>);
    const buton = screen.getByRole('button', { name: 'Da' });
    buton.focus();
    expect(document.activeElement).toBe(buton);
    fireEvent.click(buton);
    expect(onClick).toHaveBeenCalledTimes(1);

    buton.blur();
    rerender(<Button variant="secondary" onClick={onClick} disabled>Da</Button>);
    buton.focus();
    expect(document.activeElement).not.toBe(buton);
    fireEvent.click(buton);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('păstrează clasa primită pe lângă ale lui', () => {
    render(<Button variant="ghost" className="a-paginii">Închide</Button>);
    const clase = screen.getByRole('button').className.split(' ');
    expect(clase).toContain('a-paginii');
    expect(clase.length).toBeGreaterThan(1);
  });
});
