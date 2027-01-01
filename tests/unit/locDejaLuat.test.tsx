import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { useEffect } from 'react';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { TurnstileError } from '../../src/shared/lib/turnstile';
import { porneste, reseteaza, caRol, type BazaTest } from './sql/db';

/**
 * Drumul întreg al unei reîncercări, fără nimic rescris pe traseu: hook-ul și
 * `api.ts` din site, funcția Edge `submit-form` și schema din producție (PGlite).
 * Singurul dublu e transportul: ce face PostgREST între funcție și bază.
 *
 * Cazul: omul ia ultimul loc, răspunsul se pierde pe drum, el trimite din nou.
 */

// Anti-bot-ul are testele lui; aici dovezile sunt bune, în afară de testele care cer altceva.
const DOVEZI_BUNE = async () => ({ token: 't', hp: '', elapsed: 30_000 });
const antiBot = vi.hoisted(() => ({ collect: vi.fn<() => Promise<{ token: string; hp: string; elapsed: number }>>() }));
vi.mock('../../src/features/inscriere/lib/antiBot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/features/inscriere/lib/antiBot')>()),
  useAntiBot: () => ({
    collect: antiBot.collect,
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
  antiBot.collect.mockReset().mockImplementation(DOVEZI_BUNE);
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

describe('lista de așteptare plină, iar omul e deja pe ea', () => {
  it.each([
    ['numărătoarea din pagină e veche: înscriere, apoi mutare pe listă', 0, ['registration', 'waitlist']],
    ['pagina știe că e plin: direct pe listă', 1, ['waitlist']],
  ])('citește că e pe listă, nu că s-a umplut; %s', async (_cum, ocupate, cereri) => {
    await db.query(
      `insert into runlift.event_waitlist (nume, telefon, email, acord) values ('Ana Popescu', '060123456', 'ana@example.com', true)`
    );
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord) values ('Ion Rusu', '060123456', 'ion@example.com', true)`
    );
    await db.query(`insert into runlift.app_config values ('waitlist_capacity', '1')`);
    randeaza(ocupate);

    await trimiteSiAsteapta();

    expect.soft(await cate('event_waitlist')).toBe(1);
    expect.soft(moduri).toEqual(cereri);
    expect.soft(showToast).toHaveBeenLastCalledWith('error', 'Ești deja pe lista de așteptare cu acest email.');
    expect(captura.reg?.phase).toBe('error');
  });
});

/* ---------- Ce rămâne pe ecran, pe suprafețele adevărate ---------- */

const DUBLAT = 'Există deja o înscriere cu acest email.';
const FARA_LEGATURA = 'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';

type Suprafata = typeof RegistrationSection | typeof RegistrationForm;

const Ecran = ({ Suprafata, ocupate }: { Suprafata: Suprafata; ocupate: number }) => {
  const stats = { count: ocupate, participants: [], waitlist: 0 };
  const r = useRegistration({ stats, now: new Date('2026-09-01T10:00:00Z').getTime(), showToast });
  // Fereastra și pagina `/inscriere` montează formularul cu `autoFocus`.
  return Suprafata === RegistrationForm
    ? <RegistrationForm reg={r} stats={stats} autoFocus />
    : <RegistrationSection reg={r} stats={stats} />;
};

const randeazaEcran = (Suprafata: Suprafata, locuri: number, ocupate: number) =>
  render(
    <EventConfigProvider override={{ ...SNAPSHOT_CONFIG, slots: { ...SNAPSHOT_CONFIG.slots, total: locuri } }}>
      <Ecran Suprafata={Suprafata} ocupate={ocupate} />
    </EventConfigProvider>
  );

const scrieRand = (tabel: 'registrations' | 'event_waitlist', email: string) =>
  db.query(`insert into runlift.${tabel} (nume, telefon, email, acord) values ('Ana Popescu', '060123456', $1, true)`, [email]);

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
    await scrieRand('registrations', 'ana@example.com');
    randeazaEcran(Suprafata, locuri, 1);

    completeazaSiTrimite(buton);
    await panoulDeEsec();

    expect(moduri).toEqual([mod]);
    expect.soft(screen.queryByText(DUBLAT)).not.toBeNull();
    expect.soft(screen.queryByText(FARA_LEGATURA)).toBeNull();
    expect.soft(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Schimbă emailul' }));
    expect(camp('Nume *').value).toBe('Popescu');
    expect(camp('Email *').value).toBe('ana@example.com');
    expect.soft(document.activeElement).toBe(camp('Email *'));

    // O legătură căzută după aceea spune ce spunea și până acum.
    fireEvent.change(camp('Email *'), { target: { value: 'alta@example.com' } });
    pierdeRaspunsul = true;
    fireEvent.click(screen.getByRole('button', { name: buton }));
    await panoulDeEsec();

    expect(screen.queryByText(FARA_LEGATURA)).not.toBeNull();
    expect(screen.queryByText(DUBLAT)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).not.toBeNull();

    // Celelalte întoarceri nu mută cursorul: fereastra îl pune în „Nume”, secțiunea nicăieri.
    fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(document.activeElement).toBe(Suprafata === RegistrationForm ? camp('Nume *') : document.body);
  });
});

/* ---------- Doar pe lista de așteptare ---------- */

const PE_LISTA = 'Ești deja pe lista de așteptare cu acest email.';

/** Cele două funcții așa cum sunt live, înainte de migrare. */
const CORPURI_LIVE = ['registrations_guard', 'event_waitlist_cap']
  .map((nume) => {
    const schema = readFileSync('supabase/schema/runlift.sql', 'utf8');
    const corp = new RegExp(`CREATE OR REPLACE FUNCTION runlift\\.${nume}\\(\\)[^]*?\\$function\\$\\n;`).exec(schema);
    if (!corp) throw new Error(`nu găsesc ${nume} în instantaneu`);
    return corp[0];
  })
  .join('\n');
const MIGRAREA = readFileSync('supabase/sql/supabase-migration-loc-deja-luat.sql', 'utf8');

describe.each([
  ['înainte de migrare', CORPURI_LIVE],
  ['după migrare', MIGRAREA],
])('cine trimite din nou, %s', (_cand, functii) => {
  beforeEach(() => db.exec(functii));
  // Baza e comună: restul fișierului rulează pe schema de după migrare.
  afterAll(() => db.exec(MIGRAREA));

  describe.each([
    ['pagina', RegistrationSection],
    ['fereastra', RegistrationForm],
  ])('%s', (_nume, Suprafata) => {
    const citeste = async (text: string) => {
      await panoulDeEsec();
      expect.soft(screen.queryByText(text)).not.toBeNull();
      expect.soft(screen.queryByText(text === PE_LISTA ? DUBLAT : PE_LISTA)).toBeNull();
      expect.soft(screen.queryByText(FARA_LEGATURA)).toBeNull();
      expect.soft(showToast).toHaveBeenLastCalledWith('error', text);
      expect.soft(screen.queryByRole('button', { name: 'Schimbă emailul' })).not.toBeNull();
    };

    it.each([
      ['pagina știe că e plin', 1, 'Intră pe lista de așteptare', ['waitlist']],
      ['numărătoarea din pagină e veche', 0, 'Trimite înscrierea', ['registration', 'waitlist']],
    ])('e doar pe lista de așteptare, %s', async (_stare, ocupate, buton, cerute) => {
      await scrieRand('registrations', 'ion@example.com');
      await scrieRand('event_waitlist', 'Ana@Example.com');
      randeazaEcran(Suprafata, 1, ocupate);

      completeazaSiTrimite(buton);
      await citeste(PE_LISTA);

      expect(moduri).toEqual(cerute);
      expect(await cate('event_waitlist')).toBe(1);
    });

    it('a pierdut răspunsul la înscrierea pe listă', async () => {
      await scrieRand('registrations', 'ion@example.com');
      randeazaEcran(Suprafata, 1, 1);

      pierdeRaspunsul = true;
      completeazaSiTrimite('Intră pe lista de așteptare');
      await panoulDeEsec();
      fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
      fireEvent.click(screen.getByRole('button', { name: 'Intră pe lista de așteptare' }));
      await citeste(PE_LISTA);

      expect(moduri).toEqual(['waitlist', 'waitlist']);
      expect(await cate('event_waitlist')).toBe(1);
    });

    it('cine are loc citește în continuare că are o înscriere', async () => {
      await reseteaza(db, { locuri: 5 });
      await scrieRand('registrations', 'ana@example.com');
      randeazaEcran(Suprafata, 5, 1);

      completeazaSiTrimite('Trimite înscrierea');
      await citeste(DUBLAT);
    });
  });
});

/* ---------- Refuzuri care nu țin de email ---------- */

const INCHIS = 'Înscrierile s-au închis.';
const CAPTCHA_BLOCAT = 'Verificarea anti-bot nu s-a putut încărca. Verifică conexiunea sau dezactivează blocantul de reclame, apoi încearcă din nou.';
const CAPTCHA_RESPINS = 'Verificarea anti-bot nu a trecut. Reîncarcă pagina și încearcă din nou.';

const termenTrecut = () => db.query(`update runlift.app_config set value = '2020-01-01T00:00:00Z' where key = 'registration_deadline'`);
const nepublicat = () => db.query('delete from runlift.event_config');
const blocat = async () => {
  antiBot.collect.mockRejectedValue(new TurnstileError('api.js nu s-a putut încărca', 'refuzat'));
};
/** Serverul adevărat respinge capcana completată. */
const respins = async () => {
  antiBot.collect.mockResolvedValue({ token: 't', hp: 'robot', elapsed: 30_000 });
};

describe.each([
  ['pagina', RegistrationSection],
  ['fereastra', RegistrationForm],
])('ce citește cine e refuzat, %s', (_nume, Suprafata) => {
  const citeste = async (text: string, buton: 'Contactează organizatorii' | 'Încearcă din nou') => {
    await panoulDeEsec();
    expect.soft(screen.queryByText(text)).not.toBeNull();
    expect.soft(screen.queryByText(FARA_LEGATURA)).toBeNull();
    expect.soft(showToast).toHaveBeenLastCalledWith('error', text);
    const altul = buton === 'Încearcă din nou' ? 'Contactează organizatorii' : 'Încearcă din nou';
    expect.soft(screen.queryByRole(buton === 'Încearcă din nou' ? 'button' : 'link', { name: buton })).not.toBeNull();
    expect.soft(screen.queryByRole(altul === 'Încearcă din nou' ? 'button' : 'link', { name: altul })).toBeNull();
  };

  it.each([
    ['termen trecut, la înscriere', termenTrecut, 5, 'Trimite înscrierea'],
    ['eveniment nepublicat, la înscriere', nepublicat, 5, 'Trimite înscrierea'],
    ['eveniment nepublicat, pe lista de așteptare', nepublicat, 1, 'Intră pe lista de așteptare'],
  ])('%s: închiderea rămâne pe ecran și nu se cere aceeași trimitere', async (_cand, inchide, locuri, buton) => {
    await reseteaza(db, { locuri });
    await inchide();
    randeazaEcran(Suprafata, locuri, locuri === 1 ? 1 : 0);

    completeazaSiTrimite(buton);
    await citeste(INCHIS, 'Contactează organizatorii');
  });

  it.each([
    ['blocată în browser', blocat, CAPTCHA_BLOCAT],
    ['respinsă de server', respins, CAPTCHA_RESPINS],
  ])('verificarea anti-bot %s: ecranul spune asta și lasă o nouă încercare', async (_cand, strica, text) => {
    await reseteaza(db, { locuri: 5 });
    await strica();
    randeazaEcran(Suprafata, 5, 0);

    completeazaSiTrimite('Trimite înscrierea');
    await citeste(text, 'Încearcă din nou');
  });

  it('verificarea picată la mutarea pe lista de așteptare spune același lucru', async () => {
    await reseteaza(db, { locuri: 1 });
    await scrieRand('registrations', 'ion@example.com');
    antiBot.collect.mockImplementationOnce(DOVEZI_BUNE).mockRejectedValue(new TurnstileError('api.js nu s-a putut încărca', 'refuzat'));
    randeazaEcran(Suprafata, 1, 0);

    completeazaSiTrimite('Trimite înscrierea');
    await citeste(CAPTCHA_BLOCAT, 'Încearcă din nou');
    expect(moduri).toEqual(['registration']);
  });

  it('o legătură căzută spune în continuare să verifici conexiunea', async () => {
    await reseteaza(db, { locuri: 5 });
    randeazaEcran(Suprafata, 5, 0);

    pierdeRaspunsul = true;
    completeazaSiTrimite('Trimite înscrierea');
    await panoulDeEsec();

    expect(screen.queryByText(FARA_LEGATURA)).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).not.toBeNull();
  });
});
