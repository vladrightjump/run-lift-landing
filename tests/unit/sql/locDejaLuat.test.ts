// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, type BazaTest } from './db';

/**
 * Cine are deja loc la o ediție află asta și nu ajunge și pe lista ei de așteptare.
 * `duplicate_email` cu codul de unicitate ajunge la site ca 409, ca orice email dublat.
 */

let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(() => reseteaza(db, { locuri: 1 }));

/** Scrierea pe care o face `submit-form`: cheia de service, fără `editie`. */
const scrie = (tabel: 'registrations' | 'event_waitlist', email: string) =>
  caRol(db, 'service_role', () =>
    db.query(`insert into runlift.${tabel} (nume, telefon, email, acord) values ('Ana Popescu', '069000000', $1, true)`, [
      email,
    ])
  );

const inscrie = (email: string) => scrie('registrations', email);
const peLista = (email: string) => scrie('event_waitlist', email);

const refuz = async (scriere: Promise<unknown>) => {
  const e = await scriere.then(
    () => null,
    (err: { code: string; message: string }) => err
  );
  return e && { code: e.code, message: e.message };
};

const DEJA = { code: '23505', message: 'duplicate_email' };

const peListaAcum = async (): Promise<string[]> =>
  (await db.query<{ email: string }>('select email from runlift.event_waitlist order by email')).rows.map((r) => r.email);

const plafonListei = (n: number) =>
  db.query(
    `insert into runlift.app_config values ('waitlist_capacity', $1) on conflict (key) do update set value = excluded.value`,
    [String(n)]
  );

describe('cine are deja loc', () => {
  it('la eveniment plin primește „email dublat”, nu `event_full`', async () => {
    await inscrie('ana@x.ro');
    expect(await refuz(inscrie('ANA@x.ro'))).toEqual(DEJA);
  });

  it.each([
    ['cu locurile pline', 1],
    ['cu locuri libere', 5],
  ])('nu intră direct pe lista de așteptare, %s', async (_cand, locuri) => {
    await reseteaza(db, { locuri });
    await inscrie('ana@x.ro');
    expect(await refuz(peLista('ANA@x.ro'))).toEqual(DEJA);
    expect(await peListaAcum()).toEqual([]);
  });

  it('află asta și când lista de așteptare e plină', async () => {
    await plafonListei(0);
    await inscrie('ana@x.ro');
    expect(await refuz(peLista('ana@x.ro'))).toEqual(DEJA);
  });
});

describe('ceilalți primesc răspunsurile de dinainte', () => {
  it('eveniment plin: `event_full`, apoi loc pe lista de așteptare', async () => {
    await inscrie('ana@x.ro');
    expect((await refuz(inscrie('ion@x.ro')))?.message).toBe('event_full');
    await peLista('ion@x.ro');
    expect(await peListaAcum()).toEqual(['ion@x.ro']);
    // Cine e doar pe listă nu are loc: la înscriere aude tot `event_full`.
    expect((await refuz(inscrie('ion@x.ro')))?.message).toBe('event_full');
  });

  it('email dublat: la înscriere cu locuri libere și pe lista de așteptare', async () => {
    await reseteaza(db, { locuri: 5 });
    await inscrie('ana@x.ro');
    await peLista('ion@x.ro');
    expect((await refuz(inscrie('ana@x.ro')))?.message).toMatch(/registrations_email_editie_key/);
    expect((await refuz(peLista('ion@x.ro')))?.message).toMatch(/event_waitlist_email_editie_key/);
  });

  it('lista plină: `waitlist_full`', async () => {
    await plafonListei(0);
    await inscrie('ana@x.ro');
    expect((await refuz(peLista('ion@x.ro')))?.message).toBe('waitlist_full');
  });

  it('înscrieri închise: `registration_closed`, și pentru cine are loc', async () => {
    await inscrie('ana@x.ro');
    await db.query(`update runlift.app_config set value = '2020-01-01T06:00:00+03:00' where key = 'registration_deadline'`);
    expect((await refuz(inscrie('ana@x.ro')))?.message).toBe('registration_closed');
    expect((await refuz(inscrie('ion@x.ro')))?.message).toBe('registration_closed');
  });

  it('cât evenimentul nu e publicat, `registration_closed` tuturor, și pentru cine are loc', async () => {
    await inscrie('ana@x.ro');
    await db.query(`update runlift.event_config set status = 'draft'`);
    for (const email of ['ana@x.ro', 'ion@x.ro']) {
      expect((await refuz(inscrie(email)))?.message).toBe('registration_closed');
      expect((await refuz(peLista(email)))?.message).toBe('registration_closed');
    }
  });

  it('cine a renunțat la loc nu mai e socotit că îl are', async () => {
    await inscrie('ana@x.ro');
    await db.query('select runlift.decline_spot(token_renunt) from runlift.registrations');
    await inscrie('ion@x.ro');
    await peLista('ana@x.ro');
    expect(await peListaAcum()).toEqual(['ana@x.ro']);
  });

  it('locul de la o ediție trecută nu închide lista celei curente', async () => {
    await db.exec(`select set_config('runlift.guard_bypass', '1', false)`);
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord, editie) values ('Ana Popescu', '069000000', 'ana@x.ro', true, 6)`
    );
    await db.exec(`select set_config('runlift.guard_bypass', '', false)`);
    await inscrie('ion@x.ro');
    await peLista('ana@x.ro');
    expect(await peListaAcum()).toEqual(['ana@x.ro']);
  });
});
