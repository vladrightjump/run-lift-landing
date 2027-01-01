// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, ADMIN_TOKEN, type BazaTest } from './db';

/**
 * Un om e la o ediție într-o singură listă, la participanți sau în așteptare, și
 * când îl mută un organizator. Locul are întâietate, iar ce s-a scos de pe listă
 * rămâne scris în jurnal.
 */

let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(() => reseteaza(db, { locuri: 5 }));

type Tabel = 'registrations' | 'event_waitlist';

let scrise = 0;

/**
 * Scrierea pe care o face `submit-form`: cheia de service, fără `editie`. Ora e dată de
 * aici, crescătoare și în trecut: două scrieri la rând pot primi același `now()`, iar
 * ordinea listei (și cine urcă primul) ar ieși la întâmplare.
 */
const scrie = async (tabel: Tabel, email: string): Promise<void> => {
  scrise += 1;
  await caRol(db, 'service_role', () =>
    db.query(
      `insert into runlift.${tabel} (nume, telefon, email, acord, created_at)
       values ('Ana Popescu', '069000000', $1, true, timestamptz '2020-01-01 00:00+00' + make_interval(secs => $2))`,
      [email, scrise]
    )
  );
};

const admin = (apel: string, ...parametri: unknown[]) =>
  caRol(db, 'anon', () => db.query(`select runlift.${apel}`, [ADMIN_TOKEN, ...parametri]));

const adauga = (email: string) => admin(`admin_add_registration($1, 'Ana Popescu', '069000000', $2)`, email);

/** „+ Adaugă” peste capacitate. */
const adauga_peste = (email: string) => admin(`admin_add_registration($1, 'Ana Popescu', '069000000', $2, true)`, email);

/** Rândul viu sau șters al unui om, după email. */
const idul = async (tabel: Tabel, email: string): Promise<string> =>
  (await db.query<{ id: string }>(`select id from runlift.${tabel} where lower(email) = lower($1)`, [email])).rows[0].id;

const vii = async (tabel: Tabel): Promise<string[]> =>
  (
    await db.query<{ email: string }>(
      `select lower(email) as email from runlift.${tabel} where deleted_at is null order by created_at, email`
    )
  ).rows.map((r) => r.email);

const liste = async () => ({ participanti: await vii('registrations'), asteptare: await vii('event_waitlist') });

const scosi = async (): Promise<Record<string, unknown>[]> =>
  (
    await db.query<{ detaliu: Record<string, unknown> }>(
      `select detaliu from runlift.admin_events where tip = 'scos_din_asteptare' order by created_at`
    )
  ).rows.map((r) => r.detaliu);

const refuz = async (scriere: Promise<unknown>) => {
  const e = await scriere.then(
    () => null,
    (err: { code: string; message: string }) => err
  );
  return e && { code: e.code, message: e.message };
};

const plafonListei = (n: number) =>
  db.query(
    `insert into runlift.app_config values ('waitlist_capacity', $1) on conflict (key) do update set value = excluded.value`,
    [String(n)]
  );

const locuri = (n: number) => db.query(`update runlift.app_config set value = $1 where key = 'event_capacity'`, [String(n)]);

/** Cum arată cine e deja dublat: are loc și un rând viu pe listă, din dinaintea regulii. */
const dublat = async (email: string): Promise<void> => {
  await scrie('event_waitlist', email);
  await db.exec(`set session_replication_role = replica`);
  await db.query(
    `insert into runlift.registrations (nume, telefon, email, acord, editie) values ('Ana Popescu', '069000000', $1, true, 7)`,
    [email]
  );
  await db.exec(`set session_replication_role = origin`);
};

describe('cine primește un loc iese din așteptare, iar jurnalul o spune', () => {
  const NUMAI_LA_PARTICIPANTI = { participanti: ['ana@x.ro'], asteptare: [] };

  it('adăugat din admin', async () => {
    await scrie('event_waitlist', 'Ana@x.ro');
    await adauga('ana@x.ro');

    expect(await liste()).toEqual(NUMAI_LA_PARTICIPANTI);
    expect(await scosi()).toEqual([
      {
        id: await idul('event_waitlist', 'ana@x.ro'),
        nume: 'Ana Popescu',
        email: 'ana@x.ro',
        editie: 7,
        cedat: false,
      },
    ]);
  });

  it('înscrierea readusă din admin', async () => {
    await scrie('registrations', 'ana@x.ro');
    const id = await idul('registrations', 'ana@x.ro');
    await admin('admin_delete_registration($1, $2)', id);
    await scrie('event_waitlist', 'ana@x.ro');

    await admin('admin_undelete_registration($1, $2)', id);

    expect(await liste()).toEqual(NUMAI_LA_PARTICIPANTI);
    expect(await scosi()).toHaveLength(1);
  });

  it('înscris direct de pe site, când s-a mărit capacitatea', async () => {
    await locuri(0);
    await scrie('event_waitlist', 'ana@x.ro');
    await locuri(5);

    await scrie('registrations', 'ANA@x.ro');

    expect(await liste()).toEqual(NUMAI_LA_PARTICIPANTI);
    expect(await scosi()).toHaveLength(1);
  });

  it('emailul unei înscrieri corectat în admin pe al cuiva din așteptare', async () => {
    await scrie('registrations', 'gresit@x.ro');
    await scrie('event_waitlist', 'ana@x.ro');

    await admin(
      `admin_update_registration($1, $2, 'Ana Popescu', '069000000', 'ana@x.ro')`,
      await idul('registrations', 'gresit@x.ro')
    );

    expect(await liste()).toEqual(NUMAI_LA_PARTICIPANTI);
    expect(await scosi()).toHaveLength(1);
  });

  it('numele corectat, fără alt email, nu mută pe nimeni', async () => {
    await dublat('ana@x.ro');

    await admin(
      `admin_update_registration($1, $2, 'Ana Rusu', '069000000', 'ana@x.ro')`,
      await idul('registrations', 'ana@x.ro')
    );

    expect(await vii('event_waitlist')).toEqual(['ana@x.ro']);
  });
});

describe('un email corectat în admin nu e o cedare de loc', () => {
  const emailul = (id: string, email: string) =>
    admin(`admin_update_registration($1, $2, 'Ion Rusu', '069000000', $3)`, id, email);

  /** Ana și Maria așteaptă, în ordinea asta; Ion are ultimul loc. */
  const cuIonInscris = async (): Promise<string> => {
    await locuri(1);
    await scrie('event_waitlist', 'ana@x.ro');
    await scrie('event_waitlist', 'maria@x.ro');
    await scrie('registrations', 'ion@x.ro');
    return idul('registrations', 'ion@x.ro');
  };

  const intoarceri = async (): Promise<{ tip: string; detaliu: Record<string, unknown> }[]> =>
    (
      await db.query<{ tip: string; detaliu: Record<string, unknown> }>(
        `select tip, detaliu from runlift.admin_events where tip in ('readus_in_asteptare', 'nereadus_in_asteptare')`
      )
    ).rows;

  it('cine a ieșit din greșeală se întoarce la rândul lui vechi, iar jurnalul o spune', async () => {
    const ion = await cuIonInscris();

    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'ion@x.ro');

    expect(await liste()).toEqual({ participanti: ['ion@x.ro'], asteptare: ['ana@x.ro', 'maria@x.ro'] });
    expect(await intoarceri()).toEqual([
      {
        tip: 'readus_in_asteptare',
        detaliu: { id: await idul('event_waitlist', 'ana@x.ro'), nume: 'Ana Popescu', email: 'ana@x.ro', editie: 7 },
      },
    ]);
  });

  it('două greșeli la rând: fiecare om se întoarce când adresa lui se eliberează', async () => {
    const ion = await cuIonInscris();

    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'maria@x.ro');
    expect(await vii('event_waitlist')).toEqual(['ana@x.ro']);

    await emailul(ion, 'ion@x.ro');
    expect(await vii('event_waitlist')).toEqual(['ana@x.ro', 'maria@x.ro']);
  });

  it('pe lista plină nu se mai întoarce, iar jurnalul o spune', async () => {
    const ion = await cuIonInscris();
    await plafonListei(2);
    await emailul(ion, 'ana@x.ro');
    await scrie('event_waitlist', 'nou@x.ro');

    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro', 'nou@x.ro']);
    expect((await intoarceri()).map((e) => e.tip)).toEqual(['nereadus_in_asteptare']);
  });

  // Ieșirea de întors e numai cea făcută de editarea care a pus adresa pe o înscriere.
  const schimba = async (de: string, la: string) => {
    const r = await db.query<{ id: string }>(
      `select id from runlift.registrations where email = $1 and deleted_at is null`,
      [de]
    );
    await emailul(r.rows[0].id, la);
  };

  it.each([
    ['înscris de pe site', () => scrie('registrations', 'ana@x.ro')],
    ['adăugat din admin', () => adauga('ana@x.ro')],
    [
      'promovat din admin',
      async () => void (await admin('admin_promote_waitlist($1, $2)', await idul('event_waitlist', 'ana@x.ro'))),
    ],
    [
      'readus din admin',
      async () => {
        await db.exec(`set session_replication_role = replica`);
        await db.query(
          `insert into runlift.registrations (nume, telefon, email, acord, editie, deleted_at)
           values ('Ana Popescu', '069000000', 'ana@x.ro', true, 7, now())`
        );
        await db.exec(`set session_replication_role = origin`);
        await admin('admin_undelete_registration($1, $2)', await idul('registrations', 'ana@x.ro'));
      },
    ],
  ])('cine și-a primit locul (%s) și își schimbă apoi adresa nu se întoarce', async (_cum, primeste) => {
    await scrie('event_waitlist', 'ana@x.ro');
    await scrie('event_waitlist', 'maria@x.ro');

    await primeste();
    await schimba('ana@x.ro', 'ana@nou.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro']);
    expect(await intoarceri()).toEqual([]);
  });

  it('adresa scrisă greșit în ambele liste și corectată pe înscriere nu aduce o a doua Ana', async () => {
    await scrie('event_waitlist', 'anna@x.ro');
    await scrie('registrations', 'anna@x.ro');

    await schimba('anna@x.ro', 'ana@x.ro');

    expect(await liste()).toEqual({ participanti: ['ana@x.ro'], asteptare: [] });
    expect(await intoarceri()).toEqual([]);
  });

  it('cine a avut între timp loc cu adresa aceea nu se întoarce', async () => {
    const ion = await cuIonInscris();
    await emailul(ion, 'ana@x.ro');
    await locuri(0); // ca ștergerea să nu urce pe nimeni
    await admin('admin_delete_registration($1, $2)', ion);
    await adauga_peste('ana@x.ro');
    await schimba('ana@x.ro', 'ana@nou.ro');
    await admin('admin_undelete_registration($1, $2, true)', ion);

    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro']);
    expect(await intoarceri()).toEqual([]);
  });

  it('„Anulează” după ștergerea înscrierii greșite, apoi corectura, o întoarce', async () => {
    const ion = await cuIonInscris();
    await emailul(ion, 'ana@x.ro');
    await locuri(0);
    await admin('admin_delete_registration($1, $2)', ion);
    await admin('admin_undelete_registration($1, $2, true)', ion);

    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['ana@x.ro', 'maria@x.ro']);
  });

  it('întoarsă cu un loc liber, urcă următorul de pe listă, ca după o cedare', async () => {
    await locuri(2);
    await scrie('registrations', 'ion@x.ro');
    await scrie('registrations', 'vlad@x.ro');
    await scrie('event_waitlist', 'ana@x.ro');
    const ion = await idul('registrations', 'ion@x.ro');
    await emailul(ion, 'ana@x.ro');
    // lista e goală cât Ana e scoasă: locul lui Vlad rămâne liber
    await admin('admin_delete_registration($1, $2)', await idul('registrations', 'vlad@x.ro'));

    await emailul(ion, 'ion@x.ro');

    expect(await liste()).toEqual({ participanti: ['ion@x.ro', 'ana@x.ro'], asteptare: [] });
    expect((await db.query(`select 1 from runlift.admin_events where tip = 'auto_promote'`)).rows).toHaveLength(1);
  });

  it('întoarsă pe un eveniment plin, rămâne pe listă', async () => {
    await locuri(1);
    await scrie('event_waitlist', 'ana@x.ro');
    await locuri(2);
    await scrie('registrations', 'ion@x.ro');
    await scrie('registrations', 'vlad@x.ro');
    const ion = await idul('registrations', 'ion@x.ro');

    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['ana@x.ro']);
  });

  it('un rând pe care l-a șters organizatorul nu se întoarce', async () => {
    const ion = await cuIonInscris();
    await admin('admin_delete_waitlist($1, $2)', await idul('event_waitlist', 'ana@x.ro'));

    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro']);
  });

  it('nici unul șters după ce se întorsese', async () => {
    const ion = await cuIonInscris();
    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'ion@x.ro');
    await admin('admin_delete_waitlist($1, $2)', await idul('event_waitlist', 'ana@x.ro'));

    await emailul(ion, 'ana@x.ro');
    await emailul(ion, 'ion@x.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro']);
  });

  it('nici unul scos de altă înscriere', async () => {
    const ion = await cuIonInscris();
    await emailul(ion, 'ana@x.ro');
    await locuri(2);
    await scrie('registrations', 'vlad@x.ro');
    const altul = await idul('registrations', 'vlad@x.ro');
    await locuri(0); // ca ștergerea să nu urce pe nimeni
    await admin('admin_delete_registration($1, $2)', ion);

    await emailul(altul, 'ana@x.ro');
    await emailul(altul, 'vlad@x.ro');

    expect(await vii('event_waitlist')).toEqual(['maria@x.ro']);
  });
});

/**
 * PGlite are o singură conexiune, deci cursa însăși nu se vede aici; se vede că
 * orice scriere în cele două liste ține același lacăt până la commit.
 */
describe('scrierile în cele două liste țin un lacăt comun', () => {
  const lacate = async (scriere: string, parametri: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query(scriere, parametri);
      // Trigger-ul amânat la commit scrie și el în așteptare: rulează acum, ca lacătul lui să se vadă.
      await tx.query('set constraints all immediate');
      const r = await tx.query<{ mode: string }>(`select mode from pg_locks where locktype = 'advisory'`);
      return r.rows.map((x) => x.mode);
    });
  const inscriere = (tabel: Tabel) =>
    `insert into runlift.${tabel} (nume, telefon, email, acord) values ('Ana Popescu', '069000000', 'ana@x.ro', true)`;

  // Partajat: înscrierile nu se așteaptă între ele, nici când au ce scoate din așteptare.
  it('o înscriere îl ia partajat și rămâne așa', async () => {
    await scrie('event_waitlist', 'ana@x.ro');

    expect(await lacate(inscriere('registrations'))).toEqual(['ShareLock']);
  });

  it('o scriere în așteptare îl ia exclusiv', async () => {
    expect(await lacate(inscriere('event_waitlist'))).toEqual(['ExclusiveLock']);
  });

  it('o ștergere din admin, cu promovarea ei', async () => {
    await scrie('registrations', 'ana@x.ro');

    expect(
      await lacate(`select runlift.admin_delete_registration($1, $2)`, [
        ADMIN_TOKEN,
        await idul('registrations', 'ana@x.ro'),
      ])
    ).toEqual(['ExclusiveLock']);
  });

  // Verificarea locului vine înaintea primei scrieri, deci funcția îl ia singură.
  it('readucerea din așteptare îl ia înainte să caute locul', async () => {
    const r = await db.query<{ def: string }>(
      `select pg_get_functiondef('runlift.admin_undelete_waitlist(uuid, uuid, boolean)'::regprocedure) as def`
    );
    const lacat = r.rows[0].def.indexOf('pg_advisory_xact_lock');

    expect(lacat).toBeGreaterThan(-1);
    expect(lacat).toBeLessThan(r.rows[0].def.indexOf('from registrations'));
  });

  it('lacătul se ia pe instrucțiune, deci înaintea oricărui rând', async () => {
    const r = await db.query<{ tabel: string; peRand: number; inainte: number }>(
      `select tgrelid::regclass::text as tabel, (tgtype & 1) as "peRand", (tgtype & 2) as inainte
         from pg_trigger where tgname like '%pe_rand_trg' order by 1`
    );
    expect(r.rows).toEqual([
      { tabel: 'runlift.event_waitlist', peRand: 0, inainte: 2 },
      { tabel: 'runlift.registrations', peRand: 0, inainte: 2 },
    ]);
  });
});

describe('din așteptare nu se readuce cine are loc', () => {
  const readus = async (force = false) => {
    await scrie('event_waitlist', 'ana@x.ro');
    const id = await idul('event_waitlist', 'ana@x.ro');
    await admin('admin_delete_waitlist($1, $2)', id);
    await adauga('ana@x.ro');
    return admin('admin_undelete_waitlist($1, $2, $3)', id, force);
  };

  it.each([
    ['obișnuit', false],
    ['și cu derogare', true],
  ])('refuz `duplicate_email`, %s', async (_cum, force) => {
    expect((await refuz(readus(force)))?.message).toBe('duplicate_email');
    expect(await liste()).toEqual({ participanti: ['ana@x.ro'], asteptare: [] });
  });

  it('află asta și când lista e plină', async () => {
    await scrie('event_waitlist', 'ana@x.ro');
    const id = await idul('event_waitlist', 'ana@x.ro');
    await admin('admin_delete_waitlist($1, $2)', id);
    await adauga('ana@x.ro');
    await plafonListei(0);

    expect((await refuz(admin('admin_undelete_waitlist($1, $2)', id)))?.message).toBe('duplicate_email');
  });

  it('cine nu are loc se readuce ca până acum', async () => {
    await scrie('event_waitlist', 'ana@x.ro');
    const id = await idul('event_waitlist', 'ana@x.ro');
    await admin('admin_delete_waitlist($1, $2)', id);

    await admin('admin_undelete_waitlist($1, $2)', id);

    expect(await vii('event_waitlist')).toEqual(['ana@x.ro']);
  });
});

describe('cine cedează locul nu e reînscris din propriul rând de pe listă', () => {
  beforeEach(() => locuri(1));

  const renunta = (email: string) =>
    db.query(`select runlift.decline_spot(token_renunt) from runlift.registrations where email = $1`, [email]);
  const sterge = async (email: string) => admin('admin_delete_registration($1, $2)', await idul('registrations', email));

  it.each([
    ['renunță din linkul din email', renunta],
    ['e șters din admin', sterge],
  ])('%s: urcă următorul', async (_cum, cedeaza) => {
    await dublat('ana@x.ro');
    await scrie('event_waitlist', 'ion@x.ro');

    await cedeaza('ana@x.ro');

    expect(await liste()).toEqual({ participanti: ['ion@x.ro'], asteptare: [] });
    expect((await scosi()).map((d) => d.email)).toEqual(['ana@x.ro']);
  });

  it('fără alt om pe listă, locul rămâne liber', async () => {
    await dublat('ana@x.ro');

    await renunta('ana@x.ro');

    expect(await liste()).toEqual({ participanti: [], asteptare: [] });
  });
});

describe('pe o listă plină', () => {
  const DEJA_PE_LISTA = {
    code: '23505',
    message: 'duplicate key value violates unique constraint "event_waitlist_email_editie_key"',
  };

  beforeEach(async () => {
    await locuri(0);
    await plafonListei(1);
    await scrie('event_waitlist', 'ana@x.ro');
  });

  it('cine e pe ea află asta, nu că s-a umplut', async () => {
    expect(await refuz(scrie('event_waitlist', 'ANA@x.ro'))).toEqual(DEJA_PE_LISTA);
  });

  it('ceilalți primesc `waitlist_full`', async () => {
    expect((await refuz(scrie('event_waitlist', 'ion@x.ro')))?.message).toBe('waitlist_full');
  });

  it('cât evenimentul nu e publicat, răspunsul rămâne `waitlist_full`', async () => {
    await db.query(`update runlift.event_config set status = 'draft'`);
    expect((await refuz(scrie('event_waitlist', 'ana@x.ro')))?.message).toBe('waitlist_full');
  });
});

describe('pentru ceilalți nu se schimbă nimic', () => {
  it('ordinea listei și rândurile altora rămân', async () => {
    await locuri(0);
    for (const email of ['unu@x.ro', 'ana@x.ro', 'doi@x.ro']) await scrie('event_waitlist', email);
    await locuri(5);

    await adauga('ana@x.ro');
    await adauga('altcineva@x.ro');

    expect(await vii('event_waitlist')).toEqual(['unu@x.ro', 'doi@x.ro']);
    expect(await scosi()).toHaveLength(1);
  });

  it.each([
    ['automată', 'auto_promote'],
    ['din admin', 'admin_promote'],
  ])('promovarea %s șterge rândul ca până acum și scrie numai propriul eveniment', async (cum, tip) => {
    await locuri(1);
    await scrie('registrations', 'titular@x.ro');
    await scrie('event_waitlist', 'ana@x.ro');

    if (cum === 'automată') {
      await admin('admin_delete_registration($1, $2)', await idul('registrations', 'titular@x.ro'));
    } else {
      await admin('admin_promote_waitlist($1, $2)', await idul('event_waitlist', 'ana@x.ro'));
    }

    expect((await db.query('select 1 from runlift.event_waitlist')).rows).toHaveLength(0);
    expect((await db.query('select 1 from runlift.admin_events where tip = $1', [tip])).rows).toHaveLength(1);
    expect(await scosi()).toEqual([]);
  });

  it('un loc la o ediție trecută nu scoate pe nimeni de pe lista celei curente', async () => {
    await scrie('event_waitlist', 'ana@x.ro');
    await db.exec(`select set_config('runlift.guard_bypass', '1', false)`);
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord, editie) values ('Ana Popescu', '069000000', 'ana@x.ro', true, 6)`
    );
    await db.exec(`select set_config('runlift.guard_bypass', '', false)`);

    expect(await vii('event_waitlist')).toEqual(['ana@x.ro']);
  });
});
