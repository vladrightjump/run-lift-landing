// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Stratul anti-bot al formularelor publice: honeypot + timp pe formular + token
 * Turnstile. Toate trei sunt verificate PE SERVER (`submit-form`); aici testăm
 * doar că sunt colectate corect și că nu se pierd între submit-uri.
 */

const getTurnstileToken = vi.fn(async () => 'tok-proaspat');

vi.mock('../../../shared/lib/turnstile', async (original) => ({
  ...(await original<typeof import('../../../shared/lib/turnstile')>()),
  getTurnstileToken: () => getTurnstileToken(),
}));

const { useAntiBot, antiBotErrorMessage, botRejectedMessage, ANTIBOT_MESSAGES, HONEYPOT_NAME } =
  await import('./antiBot');
const { TurnstileError } = await import('../../../shared/lib/turnstile');

beforeEach(() => {
  getTurnstileToken.mockClear();
  getTurnstileToken.mockResolvedValue('tok-proaspat');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAntiBot — colectarea dovezilor', () => {
  it('cere un token PROASPĂT la fiecare submit, nu unul de la montare', async () => {
    // Token-urile Turnstile sunt de unică folosință și expiră în ~5 minute; unul
    // luat la montare ar fi mort pentru cineva care completează pe îndelete.
    const { result } = renderHook(() => useAntiBot());
    expect(getTurnstileToken).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.collect();
    });
    expect(getTurnstileToken).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.collect();
    });
    expect(getTurnstileToken).toHaveBeenCalledTimes(2);
  });

  it('raportează timpul scurs de la afișarea formularului', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAntiBot());
    vi.advanceTimersByTime(7_000);

    let proofs!: Awaited<ReturnType<typeof result.current.collect>>;
    await act(async () => {
      proofs = await result.current.collect();
    });
    expect(proofs.elapsed).toBeGreaterThanOrEqual(7_000);
    expect(proofs.token).toBe('tok-proaspat');
    expect(proofs.hp).toBe('');
  });

  it('duce mai departe conținutul capcanei, ca serverul să poată respinge', async () => {
    const { result } = renderHook(() => useAntiBot());
    act(() => {
      result.current.hpProps.onChange({ target: { value: 'http://spam.example' } });
    });

    let proofs!: Awaited<ReturnType<typeof result.current.collect>>;
    await act(async () => {
      proofs = await result.current.collect();
    });
    expect(proofs.hp).toBe('http://spam.example');
  });

  it('restart() repornește cronometrul și golește capcana', async () => {
    // „Înscrie altă persoană" reafișează formularul fără remount: fără restart,
    // a doua înscriere ar părea instantanee doar fiindcă prima a durat.
    vi.useFakeTimers();
    const { result } = renderHook(() => useAntiBot());
    act(() => {
      result.current.hpProps.onChange({ target: { value: 'ceva' } });
    });
    vi.advanceTimersByTime(60_000);

    act(() => {
      result.current.restart();
    });
    vi.advanceTimersByTime(4_000);

    let proofs!: Awaited<ReturnType<typeof result.current.collect>>;
    await act(async () => {
      proofs = await result.current.collect();
    });
    expect(proofs.hp).toBe('');
    expect(proofs.elapsed).toBeLessThan(10_000);
  });

  it('propagă eroarea Turnstile în loc să trimită un token gol', async () => {
    // Un token gol ar fi respins de server ca „missing_token" și utilizatorul ar
    // vedea o eroare generică; aruncând, hook-ul poate da mesajul corect.
    const err = Object.assign(new Error('blocat'), { name: 'TurnstileError' });
    getTurnstileToken.mockRejectedValueOnce(err);
    const { result } = renderHook(() => useAntiBot());
    await expect(result.current.collect()).rejects.toBe(err);
  });
});

describe('câmpul-capcană (honeypot)', () => {
  it('e invizibil și ignorat de tastatură, autocomplete și cititoarele de ecran', () => {
    const { result } = renderHook(() => useAntiBot());
    const { hpProps } = result.current;
    expect(hpProps.name).toBe(HONEYPOT_NAME);
    expect(hpProps.tabIndex).toBe(-1);
    expect(hpProps.autoComplete).toBe('off');
    expect(hpProps['aria-hidden']).toBe(true);
    expect(hpProps.className).toBeTruthy();
    const css = readFileSync(resolve(__dirname, './AntiBot.module.css'), 'utf8');
    expect(css).toMatch(/position:\s*absolute/);
    expect(css).toMatch(/pointer-events:\s*none/);
    // 16px: sub atât, iOS face zoom când câmpul primește focus.
    expect(css).toMatch(/font-size:\s*var\(--fs-xl\)/);
    const jetoane = readFileSync(resolve(__dirname, '../../../shared/styles/tokens.css'), 'utf8');
    expect(jetoane).toMatch(/--fs-xl:\s*1rem/);
  });
});

describe('mesajele pentru o verificare oprită', () => {
  it('fiecare cauză are fraza ei', () => {
    // La script refuzat omul are ce face; la provocare picată doar încearcă din nou.
    expect(antiBotErrorMessage(new TurnstileError('x', 'refuzat'))).toBe(ANTIBOT_MESSAGES.captchaNeincarcat);
    expect(antiBotErrorMessage(new TurnstileError('x', 'provocare'))).toBe(ANTIBOT_MESSAGES.captchaRetry);
    expect(antiBotErrorMessage(new TurnstileError('x', 'fara-raspuns'))).toMatch(/Verifică conexiunea la internet/);
  });

  it('fraza care dădea vina doar pe blocant nu mai există', () => {
    expect(Object.values(ANTIBOT_MESSAGES)).not.toContain(
      'Verificarea anti-bot nu s-a putut încărca. Dezactivează blocantul de reclame și încearcă din nou.'
    );
  });

  it('refuzul serverului cere reîncărcare doar când capcana e completată', () => {
    expect(botRejectedMessage('')).toBe(ANTIBOT_MESSAGES.captchaRetry);
    expect(botRejectedMessage('robot')).toBe(ANTIBOT_MESSAGES.captcha);
  });
});
