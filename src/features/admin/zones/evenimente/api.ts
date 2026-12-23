import { rpc } from '../../../../shared/lib/rpc';
export { InvalidTokenError } from '../../../../shared/lib/rpc';
export * from './apiEmail';

export type AdminRegistration = {
  id: string;
  created_at: string;
  nume: string;
  telefon: string;
  email: string;
  echipa: string;
  /** Ediția din care face parte rândul (listările sunt filtrate pe ediție). */
  editie: number;
  /** Dezabonat de la emailuri; null = primește în continuare. */
  dezabonat_la: string | null;
  /**
   * Tokenul din `{link_renunt}` — cu el își eliberează locul din email.
   *
   * Opțional în tip, nu în DB: rândurile din `admin-preview.tsx` (backoffice-ul
   * demonstrativ, fără server) nu-l au, iar un câmp obligatoriu ar fi cerut
   * inventarea unor UUID-uri care nu deschid nimic.
   */
  token_renunt?: string;
  /**
   * A venit la cursă. `null`/absent = încă nu se știe; `false` = s-a constatat
   * că n-a venit.
   *
   * Distincția e tot rostul coloanei: o valoare implicită `false` ar afirma
   * absența fiecărui înscris cu săptămâni înainte de cursă.
   */
  prezent?: boolean | null;
  /** Numărul de concurs. Unic pe ediție între rândurile vii. */
  numar?: number | null;
  /** Timpul final, ca `HH:MM:SS` — serverul îl fixează la forma asta. */
  timp_final?: string | null;
};

/** Cele trei câmpuri de prezență, așa cum se scriu împreună. */
export type Prezenta = {
  prezent: boolean | null;
  numar: number | null;
  timp_final: string | null;
};

/**
 * Motivul refuzului la scrierea prezenței, tradus.
 *
 * `null` când serverul n-a răspuns în termeni pe care-i știm — de regulă
 * fiindcă n-a răspuns deloc.
 */
export type RefuzPrezenta =
  | 'not_found'
  | 'timp_invalid'
  | 'numar_invalid'
  | 'numar_duplicat';

/** `editie` lipsă = ediția curentă din `app_config`. */
export const listRegistrations = (
  token: string,
  editie?: number,
  signal?: AbortSignal
): Promise<AdminRegistration[]> =>
  rpc<AdminRegistration[]>(
    'admin_list_registrations',
    { p_token: token, p_editie: editie ?? null },
    signal
  );

/* ---- Ediții (taburile din backoffice) ---- */

export type AdminEdition = {
  editie: number;
  participanti: number;
  asteptare: number;
  lansare: number;
  /** Prima/ultima înscriere din ediție; null dacă ediția e goală. */
  prima: string | null;
  ultima: string | null;
  /** Ediția pe care o consideră „curentă" backendul (`app_config`). */
  este_curenta: boolean;
};

export const listEditions = (token: string, signal?: AbortSignal): Promise<AdminEdition[]> =>
  rpc<AdminEdition[]>('admin_list_editions', { p_token: token }, signal);

/**
 * Deschide ediția următoare (tab nou, gol): mută ediția curentă din `app_config`
 * pe max+1 și șterge reperele de timp ale ediției încheiate (deadline + start).
 * Codul din `src/shared/content/edition.ts` NU se schimbă — rămâne de aliniat manual.
 */
export const createEdition = (token: string): Promise<number> =>
  rpc<number>('admin_create_edition', { p_token: token });

/* ---- Configurarea ediției (`event_config`) ---- */

export { listEventConfig, type AdminEventConfigRow } from '../../../../shared/lib/eventConfigAdmin';

/** Salvează ciorna. Nu schimbă nimic din ce vede vizitatorul. */
export const saveEventConfigDraft = (
  token: string,
  editie: number,
  config: unknown
): Promise<string> =>
  rpc<string>('admin_save_event_config_draft', {
    p_token: token,
    p_editie: editie,
    p_config: config,
  });

/**
 * Publică ciorna. Aceeași tranzacție scrie și cele șase scalare din
 * `app_config` pe care le citesc guard-urile și cron-ul de remindere — de asta
 * nu mai există desincronizare de aliniat manual.
 *
 * Refuzuri așteptate: `no_draft`, `config_invalid: …`,
 * `registration_hidden_while_open: …`.
 */
export const publishEventConfig = (token: string, editie: number): Promise<string> =>
  rpc<string>('admin_publish_event_config', { p_token: token, p_editie: editie });

/** Revenire la o versiune păstrată — republicare, deci rescrie și scalarele. */
export const restoreEventConfig = (token: string, id: string): Promise<string> =>
  rpc<string>('admin_restore_event_config', { p_token: token, p_id: id });

export type AdminLaunchSignup = {
  id: string;
  created_at: string;
  nume: string;
  prenume: string;
  email: string;
  telefon: string;
  /** Ediția pentru care persoana s-a înscris (pusă de server la insert). */
  editie: number;
  /** De unde a venit: butonul de pe Coming Soon sau formularul din /despre-noi. */
  sursa: 'lansare' | 'despre-noi';
  /** Momentul confirmării din email; null = încă neconfirmat. */
  confirmat_la: string | null;
  /** Dezabonat prin linkul din email; null = primește în continuare. */
  dezabonat_la: string | null;
};

/** Înscrierile la „Anunță-mă la lansare" (tabelul launch_notifications). */
export const listLaunchNotifications = (
  token: string,
  signal?: AbortSignal
): Promise<AdminLaunchSignup[]> =>
  rpc<AdminLaunchSignup[]>('admin_list_launch_notifications', { p_token: token }, signal);

/**
 * Adaugă o înscriere (acord = true implicit). Email duplicat => HTTP 409.
 * Serverul refuză peste `event_capacity` cu `event_full`; `force` e derogarea
 * explicită a operatorului, nu un implicit.
 */
export const addRegistration = (
  token: string,
  data: { nume: string; telefon: string; email: string },
  force = false
): Promise<string> =>
  rpc<string>('admin_add_registration', {
    p_token: token,
    p_nume: data.nume,
    p_telefon: data.telefon,
    p_email: data.email,
    p_force: force,
  });

/** Ștergere LOGICĂ — rândul rămâne, cu `deleted_at` setat. */
export const deleteRegistration = (token: string, id: string): Promise<void> =>
  rpc<void>('admin_delete_registration', { p_token: token, p_id: id });

/**
 * Reversarea ștergerii: același rând, deci același `created_at` și aceeași
 * poziție în ordinea de promovare. Refuză cu `event_full` dacă locul a fost
 * ocupat între timp (auto-promovare) și cu `duplicate_email` dacă adresa a fost
 * re-înscrisă — ambele erau, înainte, supraîncărcări tăcute.
 */
export const undeleteRegistration = (
  token: string,
  id: string,
  force = false
): Promise<void> =>
  rpc<void>('admin_undelete_registration', { p_token: token, p_id: id, p_force: force });

/** Editare in-place a unei înscrieri (păstrează `created_at`). Duplicat => HTTP 409. */
export const updateRegistration = (
  token: string,
  id: string,
  data: { nume: string; telefon: string; email: string }
): Promise<void> =>
  rpc<void>('admin_update_registration', {
    p_token: token,
    p_id: id,
    p_nume: data.nume,
    p_telefon: data.telefon,
    p_email: data.email,
  });

/**
 * Scrie cele trei câmpuri de prezență pe un rând.
 *
 * Se scriu ÎMPREUNĂ și `null` ȘTERGE — semantica e „starea de prezență a
 * rândului e asta", nu „actualizează ce ți-am dat". Altfel un număr pus din
 * greșeală n-ar mai putea fi scos niciodată.
 */
export const setPrezenta = (
  token: string,
  id: string,
  date: Prezenta
): Promise<void> =>
  rpc<void>('admin_set_prezenta', {
    p_token: token,
    p_id: id,
    p_prezent: date.prezent,
    p_numar: date.numar,
    p_timp_final: date.timp_final,
  });

/** Motivul recunoscut al serverului, sau `null` când nu-l știm traduce. */
export const refuzPrezenta = (err: unknown): RefuzPrezenta | null => {
  const text = err instanceof Error ? err.message : String(err);
  for (const motiv of ['numar_duplicat', 'numar_invalid', 'timp_invalid', 'not_found'] as const) {
    if (text.includes(motiv)) return motiv;
  }
  return null;
};

/* ---- Feed de audit (admin_events): promovări automate etc. ---- */

export type AdminEvent = {
  id: string;
  created_at: string;
  tip: string;
  detaliu: Record<string, unknown>;
};

/**
 * Feedul de audit. Plafonul nu mai e fix la 50: de când fiecare scriere din
 * admin lasă urmă, feedul e răspunsul la „ce s-a întâmplat cu Ana?".
 */
export const listAdminEvents = (
  token: string,
  limit = 200,
  signal?: AbortSignal
): Promise<AdminEvent[]> =>
  rpc<AdminEvent[]>('admin_list_events', { p_token: token, p_limit: limit }, signal);

/* ---- Lista de așteptare (event_waitlist) ---- */

export type AdminWaitlistEntry = {
  id: string;
  created_at: string;
  nume: string;
  telefon: string;
  email: string;
  editie: number;
};

/** `editie` lipsă = ediția curentă din `app_config`. */
export const listWaitlist = (
  token: string,
  editie?: number,
  signal?: AbortSignal
): Promise<AdminWaitlistEntry[]> =>
  rpc<AdminWaitlistEntry[]>(
    'admin_list_waitlist',
    { p_token: token, p_editie: editie ?? null },
    signal
  );

/** Ștergere LOGICĂ — rândul rămâne, cu `deleted_at` setat. */
export const deleteWaitlist = (token: string, id: string): Promise<void> =>
  rpc<void>('admin_delete_waitlist', { p_token: token, p_id: id });

/**
 * Reversarea ștergerii de pe listă: același rând, deci același `created_at` și
 * aceeași poziție în ordinea FIFO de promovare. Refuză cu `waitlist_full` dacă
 * plafonul s-a umplut între timp, cu `duplicate_email` dacă adresa a fost
 * re-adăugată, și cu `not_found` dacă rândul a fost promovat — promovarea îl
 * șterge fizic, deci nu mai e nimic de readus.
 */
export const undeleteWaitlist = (token: string, id: string, force = false): Promise<void> =>
  rpc<void>('admin_undelete_waitlist', { p_token: token, p_id: id, p_force: force });

/** Mută o persoană din așteptare în participanți. Întoarce id-ul nou (sau null
 * dacă emailul era deja înscris). */
export const promoteWaitlist = (token: string, id: string): Promise<string | null> =>
  rpc<string | null>('admin_promote_waitlist', { p_token: token, p_id: id });
