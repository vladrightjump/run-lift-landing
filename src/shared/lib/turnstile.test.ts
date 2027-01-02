// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Clientul Turnstile. Cheia publică se citește la încărcarea modulului, deci
 * fiecare scenariu reimportă modulul după ce a fixat variabila de mediu.
 */

type Opts = Record<string, (token?: string) => void> & { sitekey?: string };

/** Un `window.turnstile` fals, ca `loadApi` să nu mai încerce să aducă api.js. */
const fakeApi = () => {
  const state: { opts: Opts | null; renders: number; resets: number; executes: number } = {
    opts: null,
    renders: 0,
    resets: 0,
    executes: 0,
  };
  const api = {
    render: (_el: HTMLElement, opts: Opts) => {
      state.opts = opts;
      state.renders++;
      return 'widget-1';
    },
    reset: () => {
      state.resets++;
    },
    execute: () => {
      state.executes++;
    },
  };
  return { api, state };
};

const importCu = async (siteKey: string) => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', siteKey);
  vi.resetModules();
  return await import('./turnstile');
};

beforeEach(() => {
  delete (window as { turnstile?: unknown }).turnstile;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('fără cheie publică (dev local)', () => {
  it('Turnstile e dezactivat, iar token-ul e string gol', async () => {
    // Ca fluxul să meargă nemodificat pe mediile fără Cloudflare configurat.
    // În PRODUCȚIE lipsa cheii oprește build-ul (scripts/check-deploy-config.ts).
    const mod = await importCu('');
    expect(mod.isTurnstileEnabled()).toBe(false);
    await expect(mod.getTurnstileToken()).resolves.toBe('');
  });

  it('nu injectează niciun script extern', async () => {
    const mod = await importCu('');
    await mod.getTurnstileToken();
    expect(document.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull();
  });
});

describe('cu cheie publică', () => {
  it('întoarce token-ul primit din callback', async () => {
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');

    const promisiune = mod.getTurnstileToken();
    await vi.waitFor(() => expect(state.executes).toBe(1));
    state.opts?.callback('tok-abc');

    await expect(promisiune).resolves.toBe('tok-abc');
    expect(state.opts?.sitekey).toBe('0x4AAA-test');
  });

  it('al doilea submit refolosește widgetul, dar cere un token nou', async () => {
    // Token-urile sunt de unică folosință: fără `reset()` + `execute()`, a doua
    // înscriere din aceeași sesiune ar trimite un token deja consumat.
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');

    const primul = mod.getTurnstileToken();
    await vi.waitFor(() => expect(state.executes).toBe(1));
    state.opts?.callback('tok-1');
    await primul;

    const alDoilea = mod.getTurnstileToken();
    await vi.waitFor(() => expect(state.executes).toBe(2));
    state.opts?.callback('tok-2');

    await expect(alDoilea).resolves.toBe('tok-2');
    expect(state.renders).toBe(1);
    expect(state.resets).toBe(1);
  });

  it('challenge-ul eșuat dă TurnstileError, nu un token gol', async () => {
    // Un token gol ar ajunge la server ca „missing_token" și omul ar vedea o
    // eroare de rețea derutantă în loc de mesajul despre verificare.
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');

    const promisiune = mod.getTurnstileToken();
    await vi.waitFor(() => expect(state.executes).toBe(1));
    state.opts?.['error-callback']();

    const err = await promisiune.catch((e) => e);
    expect(mod.isTurnstileError(err)).toBe(true);
  });

  it('token-ul expirat între randare și submit e tratat ca eroare', async () => {
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');

    const promisiune = mod.getTurnstileToken();
    await vi.waitFor(() => expect(state.executes).toBe(1));
    state.opts?.['expired-callback']();

    const err = await promisiune.catch((e) => e);
    expect(mod.isTurnstileError(err)).toBe(true);
  });

  it('containerul lasă provocarea interactivă vizibilă și accesibilă', async () => {
    const { api } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');
    void mod.getTurnstileToken().catch(() => {});

    const el = await vi.waitFor(() => {
      const found = document.getElementById('turnstile-container');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(el.style.display).not.toBe('none');
    expect(el.style.width).not.toBe('0px');
    expect(el.style.height).not.toBe('0px');
    expect(el.style.overflow).not.toBe('hidden');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
  });
});

describe('cutia pe care omul trebuie s-o atingă', () => {
  /** Pornește o cerere de token și spune cum s-a încheiat, dacă s-a încheiat. */
  const cere = async () => {
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');
    vi.useFakeTimers();
    const rezultat: { token?: string; cauza?: string } = {};
    void mod.getTurnstileToken().then(
      (token) => { rezultat.token = token; },
      (err: { cauza: string }) => { rezultat.cauza = err.cauza; },
    );
    await vi.advanceTimersByTimeAsync(0);
    const widget = (nume: string, token?: string) => state.opts?.[nume]?.(token);
    return { rezultat, widget };
  };

  it('fără cutie, după 25 s fără răspuns renunță', async () => {
    const { rezultat } = await cere();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(rezultat).toEqual({ cauza: 'fara-raspuns' });
  });

  it('cât cutia e pe ecran, așteptarea nu expiră', async () => {
    const { rezultat, widget } = await cere();
    widget('before-interactive-callback');
    await vi.advanceTimersByTimeAsync(180_000);
    expect(rezultat).toEqual({});
    widget('after-interactive-callback');
    widget('callback', 'tok-atins');
    await vi.advanceTimersByTimeAsync(0);
    expect(rezultat).toEqual({ token: 'tok-atins' });
  });

  it('după ce cutia dispare, cele 25 s încep din nou', async () => {
    const { rezultat, widget } = await cere();
    widget('before-interactive-callback');
    await vi.advanceTimersByTimeAsync(40_000);
    widget('after-interactive-callback');
    await vi.advanceTimersByTimeAsync(24_000);
    expect(rezultat).toEqual({});
    await vi.advanceTimersByTimeAsync(1_000);
    expect(rezultat).toEqual({ cauza: 'fara-raspuns' });
  });

  it('cutia neatinsă până la termenul lui Cloudflare: verificarea n-a trecut, nu conexiunea', async () => {
    const { rezultat, widget } = await cere();
    widget('before-interactive-callback');
    await vi.advanceTimersByTimeAsync(40_000);
    widget('timeout-callback');
    await vi.advanceTimersByTimeAsync(0);
    expect(rezultat).toEqual({ cauza: 'provocare' });
  });
});

describe('ecranul care a trimis', () => {
  const cuEcran = async () => {
    const { api, state } = fakeApi();
    (window as { turnstile?: unknown }).turnstile = api;
    const mod = await importCu('0x4AAA-test');
    const loc = document.body.appendChild(document.createElement('div'));
    const formular = loc.appendChild(document.createElement('form'));
    const rezultat: { token?: string; eroare?: string } = {};
    const cere = () => void mod.getTurnstileToken(mod.ecranulLui(formular)).then(
      (token) => { rezultat.token = token; },
      (err: { name: string; cauza?: string }) => { rezultat.eroare = err.cauza ?? err.name; },
    );
    /** Răspunsul widgetului, apoi o tură ca observatorul și promisiunile să se așeze. */
    const widget = async (nume: string, token?: string) => {
      state.opts?.[nume]?.(token);
      await new Promise((r) => setTimeout(r, 0));
    };
    const pleaca = async () => {
      loc.remove();
      await new Promise((r) => setTimeout(r, 0));
    };
    cere();
    await vi.waitFor(() => expect(state.executes).toBe(1));
    return { state, rezultat, widget, pleaca };
  };

  it('pleacă cât cutia așteaptă: cererea se oprește și cutia pleacă', async () => {
    const { state, rezultat, widget, pleaca } = await cuEcran();
    await widget('before-interactive-callback');
    await pleaca();
    expect(rezultat).toEqual({ eroare: 'AbortError' });
    expect(state.resets).toBe(1);
  });

  it('pleacă fără cutie pe ecran: verificarea merge până la capăt', async () => {
    const { state, rezultat, widget, pleaca } = await cuEcran();
    await pleaca();
    expect(rezultat).toEqual({});
    await widget('callback', 'tok');
    expect(rezultat).toEqual({ token: 'tok' });
    expect(state.resets).toBe(0);
  });

  it('cutia cerută după plecare nu rămâne, iar cererea spune de ce', async () => {
    const { state, rezultat, widget, pleaca } = await cuEcran();
    await pleaca();
    await widget('before-interactive-callback');
    expect(rezultat).toEqual({ eroare: 'fara-ecran' });
    expect(state.resets).toBe(1);
  });

  it('o fereastră redeschisă e aceeași fereastră', async () => {
    const mod = await importCu('0x4AAA-test');
    const deschide = () => {
      const fereastra = document.body.appendChild(document.createElement('div'));
      fereastra.setAttribute('role', 'dialog');
      fereastra.setAttribute('aria-label', 'Fereastra de probă');
      return fereastra;
    };
    const prima = deschide();
    const ecran = mod.ecranulLui(prima.appendChild(document.createElement('form')))!;
    prima.remove();
    expect(ecran()).toBe(false);
    const aDoua = deschide();
    expect(ecran()).toBe(true);
    aDoua.remove();
  });
});

describe('isTurnstileError', () => {
  it('nu confundă alte erori cu una de verificare', async () => {
    const mod = await importCu('0x4AAA-test');
    expect(mod.isTurnstileError(new Error('network'))).toBe(false);
    expect(mod.isTurnstileError(null)).toBe(false);
    expect(mod.isTurnstileError(new mod.TurnstileError('x', 'provocare'))).toBe(true);
  });
});
