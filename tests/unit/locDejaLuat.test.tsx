import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { useEffect } from 'react';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { porneste, reseteaza, caRol, type BazaTest } from './sql/db';

/**
 * Drumul întreg al unei reîncercări, fără nimic rescris pe traseu: hook-ul și
 * `api.ts` din site, funcția Edge `submit-form` și schema din producție (PGlite).
 * Singurul dublu e transportul: ce face PostgREST între funcție și bază.
 *
 * Cazul: omul ia ultimul loc, răspunsul se pierde pe drum, el trimite din nou.
 */

// Anti-bot-ul are testele lui; aici dovezile sunt mereu bune.
vi.mock('../../src/features/inscriere/lib/antiBot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/features/inscriere/lib/antiBot')>()),
  useAntiBot: () => ({
    collect: async () => ({ token: 't', hp: '', elapsed: 30_000 }),
    restart: () => {},
    hpProps: {},
  }),
}));
vi.mock('../../src/shared/lib/monitoring', () => ({ logClientError: vi.fn(), setMonitoringEdition: vi.fn() }));

let db: BazaTest;
let functia: (req: Request) => Promise<Response>;
let pierdeRaspunsul = false;
/** Modurile cerute de site, în ordine. */
const moduri: string[] = [];

/** Inserarea pe care `submit-form` o cere de la PostgREST, cu statusurile lui. */
const postgrest = async (tabel: string, rand: Record<string, unknown>): Promise<Response> => {
  const coloane = Object.keys(rand);
  try {
    await caRol(db, 'service_role', () =>
      db.query(
        `insert into runlift.${tabel} (${coloane.join(',')}) values (${coloane.map((_, i) => `$${i + 1}`).join(',')})`,
        Object.values(rand)
      )
    );
    return new Response('', { status: 201 });
  } catch (e) {
    const { code, message } = e as { code: string; message: string };
    return new Response(JSON.stringify({ code, message }), { status: code === '23505' ? 409 : 400 });
  }
};

const retea = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const url = String(input);
  const corp = JSON.parse(String(init.body ?? '{}'));
  if (url.includes('/functions/v1/submit-form')) {
    moduri.push(corp.mode);
    // Fără `signal`: cel din jsdom nu e recunoscut de `Request` din Node.
    const raspuns = await functia(new Request(url, { method: 'POST', body: init.body }));
    if (pierdeRaspunsul) {
      pierdeRaspunsul = false;
      throw new TypeError('Failed to fetch');
    }
    return raspuns;
  }
  if (url.includes('/rest/v1/')) return postgrest(url.split('/rest/v1/')[1], corp);
  if (url.includes('/functions/v1/send-email')) return new Response('{}', { status: 200 });
  throw new Error(`cerere neprevăzută spre ${url}`);
};

beforeAll(async () => {
  db = await porneste();
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => ({ SUPABASE_URL: 'https://proiect.supabase.co', RUNLIFT_SERVICE_KEY: 'cheie', TURNSTILE_OPTIONAL: '1' })[k] },
    serve: (h: typeof functia) => {
      functia = h;
    },
  });
  await import('../../supabase/functions/submit-form/index.ts');
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await db.close();
});

const showToast = vi.fn();
const captura: { reg: ReturnType<typeof useRegistration> | null } = { reg: null };

beforeEach(async () => {
  // Un singur loc, liber: următoarea înscriere îl ia pe ultimul.
  await reseteaza(db, { locuri: 1 });
  moduri.length = 0;
  pierdeRaspunsul = false;
  showToast.mockClear();
  vi.stubGlobal('fetch', retea);
});

afterEach(() => {
  captura.reg = null;
  cleanup();
});

const Formular = ({ ocupate }: { ocupate: number }) => {
  const r = useRegistration({
    stats: { count: ocupate, participants: [], waitlist: 0 },
    now: new Date('2026-09-01T10:00:00Z').getTime(),
    showToast,
  });
  useEffect(() => {
    captura.reg = r;
  });
  return (
    <form onSubmit={r.handleSubmit}>
      <input name="nume" defaultValue="Popescu" />
      <input name="prenume" defaultValue="Ana" />
      <input name="telefon" defaultValue="+37360123456" />
      <input name="email" defaultValue="ana@example.com" />
      <input name="dataNasterii" defaultValue="1994-05-20" />
      <input name="acord" type="checkbox" defaultChecked />
      <button type="submit">Trimite</button>
    </form>
  );
};

const trimiteSiAsteapta = async () => {
  fireEvent.submit(screen.getByRole('button', { name: 'Trimite' }));
  await waitFor(() => expect(['success', 'error']).toContain(captura.reg?.phase), { timeout: 5_000 });
};

const cate = async (tabel: 'registrations' | 'event_waitlist'): Promise<number> =>
  (await db.query<{ n: number }>(`select count(*)::int n from runlift.${tabel}`)).rows[0].n;

const randeaza = (ocupate: number) =>
  render(
    <EventConfigProvider override={{ ...SNAPSHOT_CONFIG, slots: { ...SNAPSHOT_CONFIG.slots, total: 1 } }}>
      <Formular ocupate={ocupate} />
    </EventConfigProvider>
  );

describe('ultimul loc, răspuns pierdut, trimis din nou', () => {
  it('omul află că e deja înscris și nu ajunge și pe lista de așteptare', async () => {
    // Numărătoarea din pagină e cea de dinaintea trimiterii: locul pare încă liber.
    randeaza(0);

    pierdeRaspunsul = true;
    await trimiteSiAsteapta();
    expect(captura.reg?.phase).toBe('error');
    expect(await cate('registrations')).toBe(1);

    // „Încearcă din nou”, apoi același formular.
    act(() => captura.reg?.resetForm());
    await trimiteSiAsteapta();

    expect.soft(await cate('event_waitlist')).toBe(0);
    // Nicio cerere pe lista de așteptare, nici din mutarea automată.
    expect.soft(moduri).toEqual(['registration', 'registration']);
    expect.soft(showToast).toHaveBeenLastCalledWith('error', 'Există deja o înscriere cu acest email.');
    expect.soft(captura.reg?.phase).toBe('error');
    expect(await cate('registrations')).toBe(1);
  });

  it('la fel când pagina știe deja că e plin și trimite direct pe lista de așteptare', async () => {
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord) values ('Ana Popescu', '060123456', 'Ana@Example.com', true)`
    );
    randeaza(1);

    await trimiteSiAsteapta();

    expect.soft(await cate('event_waitlist')).toBe(0);
    expect.soft(moduri).toEqual(['waitlist']);
    expect.soft(showToast).toHaveBeenLastCalledWith('error', 'Există deja o înscriere cu acest email.');
    expect.soft(captura.reg?.phase).toBe('error');
  });
});

/* ---------- Ce rămâne pe ecran, pe suprafețele adevărate ---------- */

const DUBLAT = 'Există deja o înscriere cu acest email.';
const FARA_LEGATURA = 'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';

const Ecran = ({ Suprafata, ocupate }: { Suprafata: typeof RegistrationSection | typeof RegistrationForm; ocupate: number }) => {
  const stats = { count: ocupate, participants: [], waitlist: 0 };
  const r = useRegistration({ stats, now: new Date('2026-09-01T10:00:00Z').getTime(), showToast });
  return <Suprafata reg={r} stats={stats} />;
};

const camp = (eticheta: string) => screen.getByLabelText<HTMLInputElement>(eticheta);

const completeazaSiTrimite = (buton: string) => {
  fireEvent.change(camp('Nume *'), { target: { value: 'Popescu' } });
  fireEvent.change(camp('Prenume *'), { target: { value: 'Ana' } });
  fireEvent.change(camp('Telefon *'), { target: { value: '+37360123456' } });
  fireEvent.change(camp('Email *'), { target: { value: 'ana@example.com' } });
  fireEvent.change(document.querySelector('[data-camp="dataNasterii"]')!, { target: { value: '20.05.1994' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /apt din punct de vedere medical/ }));
  fireEvent.click(screen.getByRole('button', { name: buton }));
};

const panoulDeEsec = () => screen.findByText('Ceva n-a mers', undefined, { timeout: 5_000 });

describe.each([
  ['pagina', RegistrationSection],
  ['fereastra', RegistrationForm],
])('ce citește cine are deja loc, %s', (_nume, Suprafata) => {
  it.each([
    ['la înscriere', 5, 'Trimite înscrierea', 'registration'],
    ['pe lista de așteptare', 1, 'Intră pe lista de așteptare', 'waitlist'],
  ])('%s: adevărul rămâne pe ecran și emailul se poate corecta', async (_cand, locuri, buton, mod) => {
    await reseteaza(db, { locuri });
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord) values ('Ana Popescu', '060123456', 'ana@example.com', true)`
    );
    render(
      <EventConfigProvider override={{ ...SNAPSHOT_CONFIG, slots: { ...SNAPSHOT_CONFIG.slots, total: locuri } }}>
        <Ecran Suprafata={Suprafata} ocupate={1} />
      </EventConfigProvider>
    );

    completeazaSiTrimite(buton);
    await panoulDeEsec();

    expect(moduri).toEqual([mod]);
    expect.soft(screen.queryByText(DUBLAT)).not.toBeNull();
    expect.soft(screen.queryByText(FARA_LEGATURA)).toBeNull();
    expect.soft(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Schimbă emailul' }));
    expect(camp('Nume *').value).toBe('Popescu');
    expect(camp('Email *').value).toBe('ana@example.com');

    // O legătură căzută după aceea spune ce spunea și până acum.
    fireEvent.change(camp('Email *'), { target: { value: 'alta@example.com' } });
    pierdeRaspunsul = true;
    fireEvent.click(screen.getByRole('button', { name: buton }));
    await panoulDeEsec();

    expect(screen.queryByText(FARA_LEGATURA)).not.toBeNull();
    expect(screen.queryByText(DUBLAT)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).not.toBeNull();
  });
});
