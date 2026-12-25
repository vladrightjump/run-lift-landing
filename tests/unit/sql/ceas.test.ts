// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ACORD } from '../../../src/features/sanatate/data/api';
import { caRol, porneste, reseteaza, type BazaTest } from './db';

type Rand = Record<string, unknown>;
let db: BazaTest;
let ana: { token: string; user_id: string };
let ion: typeof ana;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const cont = async (subiect: string) => (await caRol(db, 'service_role', () => db.query<{ r: typeof ana }>(
  "select runlift.google_exchange('member',$1,$2,$3) r", [crypto.randomUUID(), subiect, subiect + '@example.com']))).rows[0].r;
const usa = async (cine: typeof ana, actiune: string, date: object = {}) => (await caRol(db, 'service_role', () =>
  db.query<{ r: Rand }>('select runlift.watch_exchange($1,$2,$3) r', [cine.token, actiune, JSON.stringify(date)]))).rows[0].r;
const vede = async (cine: typeof ana) => (await caRol(db, 'anon', () =>
  db.query<{ r: { access: boolean; brands: string[]; link: Rand | null; days: Rand[]; workouts: Rand[] } }>('select runlift.member_watch($1) r', [cine.token]))).rows[0].r;
const acces = (cui: string) => db.query("insert into runlift.app_config(key,value) values('watch_access',$1) on conflict(key) do update set value=excluded.value", [cui]);
const numar = async (tabel: string) => Number((await db.query<{ n: number }>(`select count(*) n from runlift.${tabel}`)).rows[0].n);
const zi = async (inapoi: number) => (await db.query<{ d: string }>('select (runlift.watch_today()-$1::int)::text d', [inapoi])).rows[0].d;

const conecteaza = async (cine: typeof ana, marca: object = {}) => {
  await usa(cine, 'start', { state: 'stare', verifier: 'sigilat', consent: ACORD, ...marca });
  const { consent_at, consent_version } = await usa(cine, 'take', { state: 'stare' });
  return usa(cine, 'link', { tokens: 'tokenuri-sigilate', client: { client_id: 'aplicatia' }, consent_at, consent_version, ...marca });
};
const marci = (lista: string) => db.query("insert into runlift.app_config(key,value) values('watch_brands',$1) on conflict(key) do update set value=excluded.value", [lista]);
/** Garmin conectat, cu id-ul pe care îl dă marca omului. */
const conecteazaGarmin = async (cine: typeof ana, person = 'g-1') => { await marci('coros, garmin'); return conecteaza(cine, { provider: 'garmin', person }); };
const trimite = async (person: string, actiune: string, date: object = {}) => (await caRol(db, 'service_role', () =>
  db.query<{ n: number }>('select runlift.watch_push($1,$2,$3) n', [person, actiune, JSON.stringify(date)]))).rows[0].n;
const salveaza = async (cine: typeof ana, days: object[], workouts: object[] = []) => {
  const { lock } = await usa(cine, 'claim');
  return usa(cine, 'save', { lock, days, workouts });
};
const alergare = (id: string, at: string, rest = {}) => ({ id, at, sport: 100, seconds: 1800, meters: 5000, bpm: 140, heart: [120, null, 150], ...rest });

beforeEach(async () => {
  await reseteaza(db);
  [ana, ion] = [await cont('ana'), await cont('ion')];
  await acces('all');
});

it('tabul e închis până când îl deschide configurarea, pentru toți sau pentru conturile numite', async () => {
  await db.exec("delete from runlift.app_config where key='watch_access'");
  expect(await vede(ana)).toEqual({ access: false, brands: ['coros'], link: null, days: [], workouts: [] });
  expect(await usa(ana, 'start', { state: 's', verifier: 'v', consent: 'c' })).toEqual({ error: 'closed' });
  await acces(`${crypto.randomUUID()}, ${ana.user_id}`);
  expect([(await vede(ana)).access, (await vede(ion)).access]).toEqual([true, false]);
});

it('o adresă numită deschide tabul la prima intrare cu Google, nu și unui cont fără Google cu aceeași adresă', async () => {
  await acces(`${ana.user_id}, Roma@Example.com`);
  const roma = await cont('roma');
  expect([(await vede(ana)).access, (await vede(ion)).access, (await vede(roma)).access]).toEqual([true, false, true]);
  await db.query('update runlift.member_accounts set google_subject=null where user_id=$1', [roma.user_id]);
  expect((await vede(roma)).access).toBe(false);
  await db.query('update runlift.member_accounts set member_email=null where user_id=$1', [ion.user_id]);
  await acces('');
  expect((await vede(ion)).access).toBe(false);
});

it('numai contul care a pornit conectarea o poate termina, o singură dată', async () => {
  await usa(ion, 'start', { state: 'a-lui-ion', verifier: 'v', consent: 'c' });
  expect(await usa(ana, 'take', { state: 'a-lui-ion' })).toEqual({ error: 'state' });
  expect(await usa(ion, 'take', { state: 'a-lui-ion' })).toMatchObject({ verifier: 'v', consent_version: 'c' });
  expect(await usa(ion, 'take', { state: 'a-lui-ion' })).toEqual({ error: 'state' });
  await usa(ion, 'start', { state: 'veche', verifier: 'v', consent: 'c' });
  await db.exec("update runlift.watch_states set created_at=now()-interval '16 minutes'");
  expect(await usa(ion, 'take', { state: 'veche' })).toEqual({ error: 'state' });
});

it('fiecare adresă a site-ului are înregistrarea ei la marcă, iar prima rămâne', async () => {
  const [veche, noua] = ['https://parktraining.fit/cont', 'https://alt-domeniu.test/cont'];
  expect(await usa(ana, 'client', { callback: veche })).toEqual({ client: null });
  await usa(ana, 'client', { callback: veche, client: { client_id: 'a' } });
  expect(await usa(ion, 'client', { callback: veche, client: { client_id: 'b' } })).toEqual({ client: { client_id: 'a' } });
  expect(await usa(ion, 'client', { callback: noua })).toEqual({ client: null });
});

it('o marcă se conectează numai cât e deschisă, iar înregistrările lor nu se amestecă', async () => {
  const garmin = { state: 'g', verifier: 'v', consent: ACORD, provider: 'garmin' };
  expect(await usa(ana, 'start', garmin)).toEqual({ error: 'closed' });
  await marci('coros, garmin');
  expect((await vede(ana)).brands).toEqual(['coros', 'garmin']);
  expect(await usa(ana, 'start', garmin)).toEqual({ ok: true });
  expect(await usa(ana, 'take', { state: 'g' })).toMatchObject({ provider: 'garmin' });
  const callback = 'https://runlift.md/cont';
  await usa(ana, 'client', { callback, client: { client_id: 'la-coros' } });
  expect(await usa(ana, 'client', { callback, provider: 'suunto' })).toEqual({ client: null });
  await usa(ana, 'client', { callback, provider: 'suunto', client: { client_id: 'la-suunto' } });
  expect(await usa(ana, 'client', { callback })).toEqual({ client: { client_id: 'la-coros' } });
});

it('ce trimite Garmin ajunge numai la omul cu acel id, se adună peste ce știam și nu cere nicio citire', async () => {
  await conecteazaGarmin(ana);
  await conecteaza(ion);
  const [azi, vechi] = [await zi(0), await zi(120)];
  expect((await vede(ana)).link).toMatchObject({ provider: 'garmin', left: 0, synced_at: null });
  expect(await usa(ana, 'claim')).toEqual({ days: [] });
  expect(await trimite('g-1', 'save', { days: [{ day: azi, stats: { kcal: 300 }, resting: 50 }, { day: vechi, hrv: 40 }], workouts: [alergare('7', azi + 'T10:00:00Z')] })).toBe(1);
  expect(await trimite('g-1', 'save', { days: [{ day: azi, stats: { kcal: 420, steps: 9000 }, hrv: 61 }], workouts: [] })).toBe(1);
  const { link, days, workouts } = await vede(ana);
  expect(link!.synced_at).toBeTruthy();
  expect(days).toEqual([{ day: azi, sleep: null, resting: 50, hrv: 61, heart: null, stats: { kcal: 420, steps: 9000 } }]);
  // O trimitere fără antrenamente nu le șterge pe cele știute.
  expect(workouts.map(({ id }) => id)).toEqual(['7']);
  expect((await vede(ion)).days).toEqual([]);
});

it('trecerea pe altă marcă șterge zilele vechi și întoarce accesul de retras; același om la Garmin le păstrează', async () => {
  await conecteaza(ana);
  await salveaza(ana, [{ day: await zi(0), hrv: 60 }]);
  await marci('coros, suunto, garmin');
  expect(await conecteaza(ana, { provider: 'suunto' })).toEqual({ ok: true, before: { provider: 'coros', tokens: 'tokenuri-sigilate', client: { client_id: 'aplicatia' } } });
  expect(await vede(ana)).toMatchObject({ link: { provider: 'suunto', left: 90 }, days: [] });
  await conecteazaGarmin(ana);
  await trimite('g-1', 'save', { days: [{ day: await zi(0), hrv: 61 }], workouts: [] });
  await trimite('g-1', 'lost');
  expect(await conecteazaGarmin(ana)).toEqual({ ok: true, before: null });
  expect(await vede(ana)).toMatchObject({ link: { lost: false }, days: [{ hrv: 61 }] });
  await conecteazaGarmin(ana, 'g-2');
  expect((await vede(ana)).days).toEqual([]);
});

it('accesul la Garmin se reînnoiește o dată pe lună, altfel deconectarea nu l-ar mai putea opri', async () => {
  await conecteazaGarmin(ana);
  await db.exec("update runlift.watch_links set renewed_at=now()-interval '31 days'");
  expect((await vede(ana)).link).toMatchObject({ left: 1 });
  const { lock, days, provider } = await usa(ana, 'claim');
  expect([days, provider]).toEqual([[await zi(0)], 'garmin']);
  await usa(ana, 'tokens', { lock, tokens: 'noi' });
  await usa(ana, 'release', { lock });
  expect((await vede(ana)).link).toMatchObject({ left: 0, synced_at: null });
});

it('Garmin nu poate scrie la un om deconectat, fără acordul de acum sau dintr-un rol public', async () => {
  const pachet = { days: [{ day: await zi(0), hrv: 60 }], workouts: [] };
  expect(await trimite('g-1', 'save', pachet)).toBe(0);
  await conecteazaGarmin(ana);
  await db.exec("update runlift.watch_links set consent_version='2026-12-25'");
  await trimite('g-1', 'save', pachet);
  expect(await numar('watch_days')).toBe(0);
  expect(await trimite('g-1', 'lost')).toBe(1);
  expect((await vede(ana)).link).toMatchObject({ lost: true });
  await usa(ana, 'disconnect');
  expect([await trimite('g-1', 'save', pachet), await numar('watch_days')]).toEqual([0, 0]);
  await expect(caRol(db, 'anon', () => db.query("select runlift.watch_push('g-1','lost')"))).rejects.toThrow('permission denied');
});

it('cere zilele lipsă pe bucăți, de la cea mai nouă, și o singură citire odată', async () => {
  await conecteaza(ana);
  expect((await vede(ana)).link).toMatchObject({ provider: 'coros', left: 90, lost: false, synced_at: null });
  const claim = await usa(ana, 'claim') as { lock: string; days: string[]; tokens: string };
  expect(claim.tokens).toBe('tokenuri-sigilate');
  expect([claim.days.length, claim.days[0], claim.days[13]]).toEqual([14, await zi(13), await zi(0)]);
  expect(await usa(ana, 'claim')).toEqual({ error: 'busy' });
  expect(await usa(ana, 'save', { lock: crypto.randomUUID(), days: [], workouts: [] })).toEqual({ error: 'busy' });
  expect(await usa(ana, 'save', { lock: claim.lock, days: claim.days.map((day) => ({ day })), workouts: [] })).toEqual({ left: 76 });
  expect((await usa(ana, 'claim') as { days: string[] }).days.at(-1)).toBe(await zi(14));
});

it('recitește ultimele patru zile, dar nu mai des de zece minute, și nu pierde ce știa', async () => {
  await conecteaza(ana);
  const heart = Array(144).fill(60);
  const toate = await Promise.all(Array.from({ length: 90 }, async (_, i) => ({ day: await zi(i), hrv: 60, resting: 50, heart, sleep: { minutes: 400 } })));
  expect(await salveaza(ana, toate)).toEqual({ left: 0 });
  expect(await usa(ana, 'claim')).toEqual({ days: [] });
  await db.exec("update runlift.watch_days set fetched_at=now()-interval '11 minutes'");
  expect((await usa(ana, 'claim') as { days: string[] }).days).toEqual([await zi(3), await zi(2), await zi(1), await zi(0)]);
  await db.exec('update runlift.watch_links set sync_until=null');
  await salveaza(ana, [{ day: await zi(0), hrv: 65 }]);
  expect((await vede(ana)).days.at(-1)).toEqual({ day: await zi(0), hrv: 65, resting: 50, heart, sleep: { minutes: 400 }, stats: null });
});

it('păstrează cifrele zilei, fișa antrenamentului și forma, iar o citire fără ele nu le șterge', async () => {
  await conecteaza(ana);
  const [azi, id] = [await zi(0), '1'], at = azi + 'T10:00:00Z';
  const { lock } = await usa(ana, 'claim');
  await usa(ana, 'save', { lock, fitness: { vo2max: 48 }, days: [{ day: azi, stats: { kcal: 700, load7: 60 } }],
    workouts: [alergare(id, at, { details: { kcal: 500, laps: [{ seconds: 300 }] } })] });
  await db.exec("update runlift.watch_days set fetched_at=now()-interval '1 hour'");
  const { lock: alDoilea } = await usa(ana, 'claim');
  await usa(ana, 'save', { lock: alDoilea, fitness: null, days: [{ day: azi, stats: { kcal: 900 } }], workouts: [alergare(id, at, { details: { kcal: 510 } })] });
  const { link, days, workouts } = await vede(ana);
  expect(link).toMatchObject({ fitness: { vo2max: 48 } });
  expect(days.at(-1)).toMatchObject({ stats: { kcal: 900, load7: 60 } });
  expect(workouts[0]).toMatchObject({ details: { kcal: 510, laps: [{ seconds: 300 }] } });
});

it('acordul vechi arată datele de până acum, dar nu mai aduce nimic până la cel nou', async () => {
  await conecteaza(ana);
  await salveaza(ana, [{ day: await zi(30), hrv: 60 }]);
  await db.exec("update runlift.watch_links set consent_version='2026-12-25'");
  expect(await vede(ana)).toMatchObject({ link: { agreed: false }, days: [{ hrv: 60 }] });
  expect(await usa(ana, 'claim')).toEqual({ error: 'consent' });
  expect(await usa(ion, 'consent', { consent: ACORD })).toEqual({ error: 'unlinked' });
  expect(await usa(ana, 'consent', { consent: ACORD })).toEqual({ ok: true });
  // Și ziua citită deja se aduce din nou, cu ce nu aveam voie să păstrăm înainte.
  expect((await vede(ana)).link).toMatchObject({ agreed: true, left: 90 });
  expect(await usa(ana, 'claim')).toMatchObject({ tokens: 'tokenuri-sigilate' });
});

it('un antrenament șters în aplicația ceasului dispare, iar cele din alte zile rămân', async () => {
  await conecteaza(ana);
  const [azi, ieri] = [await zi(0), await zi(1)];
  await salveaza(ana, [{ day: azi }, { day: ieri }], [alergare('1', ieri + 'T10:00:00Z'), alergare('2', azi + 'T10:00:00Z')]);
  await salveaza(ana, [{ day: azi }], [alergare('3', azi + 'T12:00:00Z', { meters: null })]);
  expect((await vede(ana)).workouts.map(({ id, meters }) => [id, meters])).toEqual([['1', 5000], ['3', null]]);
});

it('recunoaște Run + Lift după ora antrenamentului, nu și când omul a răspuns „Nu”', async () => {
  await conecteaza(ana);
  const ieri = await zi(1);
  await db.query("insert into public.training_sessions(session_date,starts_at) values($1,'19:00')", [ieri]);
  const local = async (ora: string) => (await db.query<{ t: string }>("select to_json((($1::date+$2::time) at time zone 'Europe/Chisinau'))#>>'{}' t", [ieri, ora])).rows[0].t;
  await salveaza(ana, [{ day: ieri }], [alergare('seara', await local('18:55')), alergare('dimineata', await local('07:00'))]);
  const grup = async () => (await vede(ana)).workouts.map(({ id, start, group }) => [id, start, group]);
  expect(await grup()).toEqual([['dimineata', 420, false], ['seara', 1135, true]]);
  await db.exec(`insert into public.members(full_name,status) values('Ana','active');
    insert into runlift.member_dashboards(user_id,member_id) select '${ana.user_id}',id from public.members;
    insert into public.attendance(session_id,member_id,response) select s.id,m.id,'no' from public.training_sessions s, public.members m;`);
  expect((await grup())[1]).toEqual(['seara', 1135, false]);
});

it('nimeni altcineva nu vede datele, nici direct din tabele', async () => {
  await conecteaza(ana);
  await salveaza(ana, [{ day: await zi(0), hrv: 60 }]);
  expect(await vede(ion)).toEqual({ access: true, brands: ['coros'], link: null, days: [], workouts: [] });
  expect(JSON.stringify(await vede(ana))).not.toContain('sigilate');
  for (const rol of ['anon', 'authenticated', 'service_role']) for (const tabel of ['watch_links', 'watch_days', 'watch_workouts', 'watch_states'])
    await expect(caRol(db, rol, () => db.query(`select * from runlift.${tabel}`))).rejects.toThrow('permission denied');
  await expect(caRol(db, 'anon', () => db.query("select runlift.watch_exchange($1,'claim')", [ana.token]))).rejects.toThrow('permission denied');
  await db.query("update runlift.google_member_sessions set expires_at=now() where token=$1", [ana.token]);
  await expect(vede(ana)).rejects.toThrow('invalid_token');
  expect(await usa(ana, 'claim')).toEqual({ error: 'session' });
});

it('deconectarea șterge tot și întoarce tokenurile pentru retragere; accesul pierdut păstrează datele', async () => {
  await conecteaza(ana);
  await salveaza(ana, [{ day: await zi(0), hrv: 60 }], [alergare('1', (await zi(0)) + 'T01:00:00Z')]);
  await db.exec("update runlift.watch_days set fetched_at=now()-interval '1 hour'");
  const { lock } = await usa(ana, 'claim');
  await usa(ana, 'lost', { lock });
  expect(await usa(ana, 'claim')).toEqual({ error: 'lost' });
  expect(await vede(ana)).toMatchObject({ link: { lost: true }, days: [{ hrv: 60 }] });
  // Cine e conectat își poate șterge datele și cu accesul închis.
  await acces('');
  expect((await vede(ana)).access).toBe(true);
  await db.exec("update runlift.watch_links set tokens='sigilate'");
  expect(await usa(ana, 'disconnect')).toEqual({ provider: 'coros', tokens: 'sigilate', client: { client_id: 'aplicatia' } });
  expect([await numar('watch_links'), await numar('watch_days'), await numar('watch_workouts')]).toEqual([0, 0, 0]);
});

it('ștergerea contului ia și datele de la ceas, iar unirea conturilor le mută', async () => {
  await conecteaza(ion);
  await salveaza(ion, [{ day: await zi(0), hrv: 60 }]);
  await db.exec(`update runlift.member_accounts set member_email=null, auth_id=null where user_id='${ion.user_id}';
    insert into runlift.member_dashboards(user_id) values('${ion.user_id}')`);
  for (const actiune of ['attach', 'attach_combine']) await caRol(db, 'service_role', () =>
    db.query('select runlift.member_email_exchange($1,$2,$3,$4)', [actiune, ion.token, 'ana@example.com', 'dovada']));
  expect((await vede(ana)).days).toHaveLength(1);
  await db.exec(`delete from runlift.member_accounts where user_id='${ana.user_id}'`);
  expect([await numar('watch_links'), await numar('watch_days')]).toEqual([0, 0]);
});

it('șterge ce iese din cele 90 de zile și se poate rula de două ori', async () => {
  await conecteaza(ana);
  await salveaza(ana, [{ day: await zi(0) }]);
  await db.exec("insert into runlift.watch_days(user_id,day) select user_id,runlift.watch_today()-90 from runlift.watch_links");
  await db.exec("update runlift.watch_days set fetched_at=now()-interval '1 hour'");
  await salveaza(ana, [{ day: await zi(0) }]);
  expect(await numar('watch_days')).toBe(1);
  for (const pas of ['ceas', 'ceas-performanta', 'ceas-marci', 'ceas-marci', 'ceas-acces']) await db.exec(readFileSync(resolve(__dirname, `../../../supabase/sql/supabase-migration-${pas}.sql`), 'utf8'));
  expect(await numar('watch_links')).toBe(1);
});

it('baza își face singură cheia, o singură dată, și o dă numai funcției Edge', async () => {
  const cheia = async (rol: 'anon' | 'service_role') => (await caRol(db, rol, () => db.query<{ k: string }>('select runlift.watch_key() k'))).rows[0].k;
  const prima = await cheia('service_role');
  expect(Buffer.from(prima, 'base64')).toHaveLength(32);
  await db.exec(readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-ceas-cheie.sql'), 'utf8'));
  expect(await cheia('service_role')).toBe(prima);
  await expect(cheia('anon')).rejects.toThrow(/permission denied/);
});
