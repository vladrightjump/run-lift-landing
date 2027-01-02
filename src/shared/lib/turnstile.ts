/**
 * Cloudflare Turnstile — captcha invizibil pentru formularele publice.
 *
 * De ce există: până acum formularele făceau INSERT direct în PostgREST cu cheia
 * publishable, care e vizibilă în bundle. Un bot nu deschide site-ul, ci dă `curl`
 * pe endpoint. Token-ul de aici e verificat SERVER-SIDE, în funcția Edge
 * `submit-form` (vezi `supabase/functions/submit-form/index.ts`); RLS nu mai
 * permite insert direct din `anon`. Widgetul din client e doar generatorul de
 * token — securitatea stă în verificarea de pe server.
 *
 * Mod de operare: `appearance: 'interaction-only'` (widgetul e invizibil dacă
 * Cloudflare nu cere interacțiune) + `execution: 'execute'`, ca să cerem un token
 * PROASPĂT la fiecare submit. Token-urile Turnstile sunt de unică folosință și
 * expiră în ~5 minute, deci unul luat la montarea formularului ar fi deja mort
 * pentru un utilizator care completează pe îndelete.
 */

/** Cheia publică (site key). Goală = Turnstile dezactivat (dev local). */
export const TURNSTILE_SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '';

export const isTurnstileEnabled = (): boolean => TURNSTILE_SITE_KEY.length > 0;

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/**
 * Cât așteptăm un token înainte să renunțăm (challenge-urile grele pot dura). Nu curge cât omul are
 * pe ecran cutia de atins: atunci termenul e al lui Cloudflare (`timeout-callback`).
 */
const EXECUTE_TIMEOUT_MS = 25_000;
/** Cât așteptăm `api.js`. Separat de cel de sus: se aplică înainte de challenge. */
const LOAD_TIMEOUT_MS = 10_000;

/**
 * `refuzat`: scriptul n-a fost lăsat să se încarce (de obicei un blocant). `fara-raspuns`: nimic
 * la timp (de obicei rețeaua). `provocare`: widgetul a rulat și n-a dat token.
 */
export type CauzaTurnstile = 'refuzat' | 'fara-raspuns' | 'provocare';

/**
 * Verificarea anti-bot nu s-a putut face în client (script blocat de un adblocker,
 * Cloudflare indisponibil, challenge eșuat). Distinctă de erorile de rețea ale
 * submit-ului, ca UI-ul să poată da un mesaj util („dezabilitează blocantul").
 */
export class TurnstileError extends Error {
  readonly cauza: CauzaTurnstile;

  constructor(motiv: string, cauza: CauzaTurnstile) {
    super(`turnstile: ${motiv}`);
    this.name = 'TurnstileError';
    this.cauza = cauza;
  }
}

export const isTurnstileError = (err: unknown): boolean => err instanceof TurnstileError;

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string | HTMLElement, opts?: Record<string, unknown>) => void;
  reset: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;
let widgetId: string | null = null;
let container: HTMLDivElement | null = null;

/** Încarcă api.js o singură dată; reîncercabil dacă a eșuat (resetăm promisiunea). */
const loadApi = (): Promise<TurnstileApi> => {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    // Termen limită pe ÎNCĂRCARE. `onerror` prinde un refuz (adblock, DNS), dar
    // NU o cerere care atârnă: acolo nu se declanșează niciodată nimic, iar
    // cronometrul de 25s de mai jos nici măcar nu e armat încă — se armează
    // abia după ce `loadApi()` se rezolvă. Fără asta, un `api.js` care nu
    // răspunde lasă formularul în „se trimite" la nesfârșit.
    const timer = window.setTimeout(() => {
      script.remove();
      reject(new TurnstileError('api.js nu a răspuns la timp', 'fara-raspuns'));
    }, LOAD_TIMEOUT_MS);
    const done = () => window.clearTimeout(timer);
    script.onload = () => {
      done();
      if (window.turnstile) resolve(window.turnstile);
      else reject(new TurnstileError('api.js încărcat, dar window.turnstile lipsește', 'refuzat'));
    };
    script.onerror = () => {
      done();
      script.remove();
      reject(new TurnstileError('api.js nu s-a putut încărca', 'refuzat'));
    };
    document.head.appendChild(script);
  }).catch((err) => {
    // Permite o nouă încercare la următorul submit (rețea revenită, adblock oprit).
    scriptPromise = null;
    throw err;
  });

  return scriptPromise;
};

/**
 * Containerul fix lasă Turnstile să afișeze provocarea interactivă deasupra
 * formularului. `appearance: 'interaction-only'` controlează vizibilitatea.
 */
const ensureContainer = (): HTMLDivElement => {
  if (container?.isConnected) return container;
  container = document.createElement('div');
  container.id = 'turnstile-container';
  container.style.position = 'fixed';
  container.style.bottom = '8px';
  container.style.right = '8px';
  container.style.zIndex = '400';
  document.body.appendChild(container);
  return container;
};

type Pending = {
  resolve: (token: string) => void;
  reject: (err: Error) => void;
  /** Cutia de atins a apărut sau a dispărut. */
  cutie: (peEcran: boolean) => void;
};
let pending: Pending | null = null;

const settle = (fn: (p: Pending) => void) => {
  const p = pending;
  pending = null;
  if (p) fn(p);
};

/** Cea mai recentă cerere de token. `abort()` pe ea înseamnă că omul a renunțat la trimitere. */
let ultima: AbortController | null = null;

/**
 * Un ecran care trimite cu verificare (fereastră sau formular) o cheamă când apare, iar funcția
 * întoarsă când dispare: se renunță la verificarea cerută între timp. Cutia pleacă, iar trimiterea
 * care o aștepta primește un `AbortError`, deci nu mai pleacă nimic.
 */
export const pazesteVerificarea = (): (() => void) => {
  const dinainte = ultima;
  return () => {
    if (ultima !== dinainte) ultima?.abort();
  };
};

/**
 * Un token proaspăt pentru submit-ul curent.
 *
 * Întoarce `''` dacă Turnstile e dezactivat (fără site key — dev local), ca
 * fluxul să meargă nemodificat pe mediile fără configurare. Aruncă
 * `TurnstileError` dacă e activat dar verificarea nu s-a putut face: preferăm un
 * mesaj clar către utilizator în locul unui submit care ar fi respins de server.
 */
export const getTurnstileToken = async (): Promise<string> => {
  if (!isTurnstileEnabled()) return '';

  const cerere = new AbortController();
  ultima = cerere;
  /** Se respinge dacă omul renunță, și cât scriptul încă se încarcă. */
  const renuntat = new Promise<never>((_, reject) => {
    cerere.signal.addEventListener('abort', () => reject(new DOMException('verificare abandonată', 'AbortError')));
  });

  const api = await Promise.race([loadApi(), renuntat]);
  const el = ensureContainer();

  // Un submit în curs e abandonat: contează doar token-ul cel mai recent.
  settle((p) => p.reject(new TurnstileError('înlocuit de un submit nou', 'provocare')));

  if (widgetId === null) {
    widgetId = api.render(el, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: 'interaction-only',
      execution: 'execute',
      size: 'compact',
      retry: 'never',
      callback: (token: string) => settle((p) => p.resolve(token)),
      'error-callback': () => {
        settle((p) => p.reject(new TurnstileError('challenge eșuat', 'provocare')));
        return true; // gestionăm noi eroarea; nu lăsăm widgetul să o afișeze
      },
      'timeout-callback': () => settle((p) => p.reject(new TurnstileError('challenge expirat', 'provocare'))),
      'expired-callback': () => settle((p) => p.reject(new TurnstileError('token expirat', 'provocare'))),
      'before-interactive-callback': () => pending?.cutie(true),
      'after-interactive-callback': () => pending?.cutie(false),
    });
  } else {
    api.reset(widgetId);
  }

  const token = new Promise<string>((resolve, reject) => {
    let timer = 0;
    const done = () => window.clearTimeout(timer);
    const asteapta = () => {
      done();
      timer = window.setTimeout(
        () => settle((p) => p.reject(new TurnstileError('fără răspuns', 'fara-raspuns'))),
        EXECUTE_TIMEOUT_MS
      );
    };
    const aMea: Pending = {
      resolve: (t) => {
        done();
        resolve(t);
      },
      reject: (e) => {
        done();
        reject(e);
      },
      cutie: (peEcran) => (peEcran ? done() : asteapta()),
    };
    pending = aMea;
    cerere.signal.addEventListener('abort', () => {
      if (pending !== aMea) return;
      pending = null;
      done();
      api.reset(widgetId as string); // cutia pleacă de pe ecran
    });
    asteapta();
    api.execute(widgetId as string);
  });
  return Promise.race([token, renuntat]);
};

