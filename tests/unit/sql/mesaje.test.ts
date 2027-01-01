// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 601, ION = 602;
const AZI = '01111111-1111-1111-1111-111111111111';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cheama = (sql: string, args: unknown[] = [], rol = 'anon') => caRol(db, rol, async () => (await db.query<{ r: any }>(`select runlift.${sql} r`, args)).rows[0].r);
const bot = (sql: string, args: unknown[] = []) => cheama(sql, args, 'service_role');
const scrieBot = async (om: number, text: string | null, cerere = crypto.randomUUID(), sesiune: string | null = null) =>
  bot('telegram_message($1,$2,$3,$4)', [om, sesiune, text, cerere]);
const preia = () => bot('claim_member_message()');
const raspundeBot = (id: string, autor: string, text: string | null, cerere = crypto.randomUUID()) => bot('telegram_message_reply($1,$2,$3,$4)', [id, autor, text, cerere]);
const admin = () => cheama('admin_messages($1)', [ADMIN_TOKEN]);
const trimite = (oameni: string[], text: string, panaLa: string | null = null, cerere = crypto.randomUUID()) =>
  cheama('admin_send_message($1,$2,$3,$4,$5)', [ADMIN_TOKEN, oameni, text, cerere, panaLa]);
const memberId = async (telegram: number) => (await db.query<{ id: string }>('select id from public.members where telegram_user_id=$1', [telegram])).rows[0].id;
const intra = async () => {
  const { code } = await caRol(db, 'service_role', async () => (await db.query<{ r: { code: string } }>('select public.issue_member_entry($1) r', [ANA])).rows[0].r);
  return (await cheama('member_entry($1,true)', [code])).token as string;
};
const cont = (token: string, actiune = 'dashboard', date: object = {}) => cheama('google_member($1,$2,$3)', [token, actiune, JSON.stringify(date)]);
const scrieCont = (token: string, text: string, rest: object = {}) => cont(token, 'dash_write', { text, request: crypto.randomUUID(), ...rest });
const pornesteMesaje = (om: number) => db.exec(`update public.members set bot_dm_enabled=true where telegram_user_id=${om}`);

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.members(full_name,telegram_user_id) values('Ana Pop',${ANA}),('Ion Rusu',${ION});
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
      values(${ANA},'-1','in_group',now(),now()),(${ION},'-1','in_group',now(),now());
    insert into public.training_sessions(id,session_date,starts_at,location) values('${AZI}',runlift.sala_azi(),'06:10','Parc');
    insert into runlift.training_asks(session_id,member_id) select '${AZI}',id from public.members where telegram_user_id=${ANA};
    insert into runlift.training_ratings(session_id,member_id,effort) select '${AZI}',id,3 from public.members where telegram_user_id=${ANA};`);
});

it('mesajul din Telegram ajunge o dată la organizatori, iar răspunsul lor o dată la membru', async () => {
  expect(await scrieBot(ANA, null)).toEqual({ status: 'open', date: null });
  expect(await scrieBot(999, 'Salut')).toEqual({ status: 'not_member' });
  const cerere = crypto.randomUUID();
  // Telegram poate livra de două ori același mesaj.
  for (const _ of [1, 2]) expect(await scrieBot(ANA, ' Mă doare genunchiul ', cerere, AZI)).toMatchObject({ status: 'saved', date: expect.any(String) });
  const mesaj = await preia();
  expect(mesaj).toMatchObject({ author: null, name: 'Ana Pop', text: 'Mă doare genunchiul', effort: 3, date: expect.any(String) });
  expect(await preia()).toBeNull();

  expect(await raspundeBot(mesaj.id, 'Vlad', null)).toEqual({ status: 'open', telegram: true, name: 'Ana Pop', answer: null });
  const raspuns = crypto.randomUUID();
  for (const _ of [1, 2]) expect(await raspundeBot(mesaj.id, 'Vlad', 'Mergi mai ușor', raspuns)).toMatchObject({ status: 'saved', telegram: true, answer: null });
  // Momentele se scriu aici: în aceeași milisecundă, răspunsul n-ar mai fi „după” mesaj.
  const momente = (membru: number, organizator: number) => db.query(
    `update runlift.member_messages set created_at=now()-make_interval(mins=>case when author is null then $1::int else $2::int end)`,
    [membru, organizator]);
  // Ce a scris un organizator înaintea mesajului nu e răspuns la el.
  await momente(1, 2);
  expect(await raspundeBot(mesaj.id, 'Roma', null)).toMatchObject({ status: 'open', answer: null });
  await momente(2, 1);
  // Al doilea organizator vede că s-a răspuns, dar poate adăuga ceva.
  expect(await raspundeBot(mesaj.id, 'Roma', null)).toMatchObject({ status: 'open', answer: { author: 'Vlad', text: 'Mergi mai ușor' } });
  const deDus = await preia();
  expect(deDus).toMatchObject({ author: 'Vlad', recipient: String(ANA), text: 'Mergi mai ușor' });
  await bot('member_message_delivered($1,$2)', [deDus.id, true]);
  expect(await preia()).toBeNull();
  expect((await admin())[0].messages).toMatchObject([
    { author: null, seen: true, telegram: true, effort: 3 }, { author: 'Vlad', delivered: true, seen: false }]);
  expect(await raspundeBot(crypto.randomUUID(), 'Vlad', 'x')).toEqual({ status: 'missing' });
});

it('organizatorul scrie unuia sau mai multora, doar pe unde le ajunge', async () => {
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  await expect(trimite([ana, ion], 'Salut')).rejects.toThrow('message_unreachable');
  await pornesteMesaje(ION);
  // Ana nu poate fi găsită: nu pleacă nici la Ion, ca organizatorul să nu creadă că a ajuns la amândoi.
  await expect(trimite([ana, ion], 'Salut')).rejects.toThrow('message_unreachable');
  expect((await admin()).flatMap((o: { messages: object[] }) => o.messages)).toEqual([]);
  const token = await intra();
  expect(await admin()).toMatchObject([{ id: ana, telegram: false, account: true, messages: [] }, { id: ion, telegram: true, account: false }]);
  const cerere = crypto.randomUUID();
  for (const _ of [1, 2]) await trimite([ana, ion], 'Salut', null, cerere);
  expect((await admin()).map((o: { messages: object[] }) => o.messages)).toMatchObject([
    [{ author: 'Operator', text: 'Salut', telegram: false }], [{ author: 'Operator', text: 'Salut', telegram: true }]]);
  // Ana îl are doar în cont: pe Telegram pleacă numai cel pentru Ion.
  expect(await preia()).toMatchObject({ recipient: String(ION) });
  expect(await preia()).toBeNull();
  expect((await cont(token)).conversation).toMatchObject([{ author: 'Operator', text: 'Salut', new: true }]);
});

it('fără mesaje automate, răspunsul ajunge pe Telegram, dar un mesaj nou nu', async () => {
  const ana = await memberId(ANA);
  await scrieBot(ANA, 'O întrebare');
  const { id } = await preia();
  await expect(trimite([ana], 'Mesaj nou')).rejects.toThrow('message_unreachable');
  await trimite([ana], 'Răspuns', id);
  expect(await preia()).toMatchObject({ recipient: String(ANA), text: 'Răspuns' });
  await db.exec(`update runlift.member_messages set created_at=created_at-interval '8 days'`);
  await expect(trimite([ana], 'Prea târziu', id)).rejects.toThrow('message_unreachable');
  expect(await raspundeBot(id, 'Vlad', 'Prea târziu')).toEqual({ status: 'unreachable' });
});

it('alt text cu același id nu trece drept trimis', async () => {
  const cerere = crypto.randomUUID();
  await scrieBot(ANA, 'Vin la 7', cerere);
  await expect(scrieBot(ANA, 'Vin la 6', cerere)).rejects.toThrow('message_conflict');
});

it('cine oprește botul înainte de livrare nu mai primește mesajul acolo, iar unul neconfirmat se vede ca atare', async () => {
  const ion = await memberId(ION);
  await pornesteMesaje(ION);
  await trimite([ion], 'Salut');
  await db.exec(`update public.members set bot_dm_enabled=false where telegram_user_id=${ION}`);
  expect(await preia()).toBeNull();
  await pornesteMesaje(ION);
  // Doar un id de mesaj al lui ține loc de răspuns.
  await trimite([ion], 'Al doilea', crypto.randomUUID());
  await preia();
  const stare = async () => (await admin()).find((o: { id: string }) => o.id === ion).messages;
  expect(await stare()).toMatchObject([{ delivered: false, unsure: false }, { delivered: null, unsure: false }]);
  await db.exec(`update runlift.member_messages set told_at=told_at-interval '10 minutes'`);
  expect(await stare()).toMatchObject([{ delivered: false, unsure: false }, { delivered: null, unsure: true }]);
});

it('un răspuns acoperă doar mesajele pe care organizatorul le vedea', async () => {
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  await scrieBot(ANA, 'unu');
  const unu = (await admin())[0].messages[0].id;
  await scrieBot(ANA, 'doi');
  await scrieBot(ION, 'trei');
  const vazute = async () => (await admin()).flatMap((o: { messages: { author: string | null; text: string; seen: boolean }[] }) =>
    o.messages.filter((m) => !m.author).map((m) => [m.text, m.seen]));
  // Momentele se scriu aici: cu aceeași milisecundă, răspunsul la „unu” l-ar acoperi și pe „doi”.
  await db.exec(`update runlift.member_messages
    set created_at=now()-case text when 'unu' then interval '3 minutes' when 'doi' then interval '2 minutes' else interval '1 minute' end`);
  await trimite([ana], 'Răspuns la unu', unu);
  expect(await vazute()).toEqual([['unu', true], ['doi', false], ['trei', false]]);
  // Un mesaj străin conversației nu o închide.
  await pornesteMesaje(ION);
  await trimite([ion], 'Altceva', unu);
  const doi = (await admin())[0].messages.find((m: { text: string }) => m.text === 'doi').id;
  await cheama('admin_message_done($1,$2)', [ADMIN_TOKEN, doi]);
  expect(await vazute()).toEqual([['unu', true], ['doi', true], ['trei', false]]);
});

it('în cont: scrie, vede răspunsul ca nou o singură dată și are cel mult 20 de mesaje pe zi', async () => {
  const token = await intra();
  expect((await cont(token)).conversation).toEqual([]);
  const { conversation } = await scrieCont(token, 'Despre azi', { session: AZI });
  expect(conversation).toMatchObject([{ author: null, text: 'Despre azi', new: false, date: expect.any(String) }]);
  await trimite([await memberId(ANA)], 'Bravo', conversation[0].id);
  const nou = (await cont(token)).conversation[1];
  expect(nou).toMatchObject({ author: 'Operator', new: true });
  expect((await cont(token, 'dash_seen', { upto: nou.id })).conversation[1]).toMatchObject({ new: false });
  expect((await admin())[0].messages[1]).toMatchObject({ seen: true, telegram: false });
  await expect(scrieCont(token, '  ')).rejects.toThrow('message_invalid');
  await expect(scrieCont(token, 'x'.repeat(1001))).rejects.toThrow('message_invalid');
  for (let n = 2; n <= 20; n++) await scrieCont(token, `mesaj ${n}`);
  await expect(scrieCont(token, 'mesaj 21')).rejects.toThrow('message_too_many');
});

it('o pagină de cont deschisă înainte de mesaje trimite nota în conversație', async () => {
  const token = await intra();
  await db.exec(`update public.training_sessions set session_date=x.d::date, starts_at=x.d::time from (select (now()-interval '2 hours') at time zone 'Europe/Chisinau' d) x`);
  for (const _ of [1, 2]) await cont(token, 'dash_training', { session: AZI, note: 'A fost bine' });
  expect((await cont(token)).conversation).toMatchObject([{ author: null, text: 'A fost bine', date: expect.any(String) }]);
});

it('cine nu mai e în grup nu scrie și nu citește din cont', async () => {
  const token = await intra();
  await scrieCont(token, 'Înainte');
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=${ANA}`);
  await expect(scrieCont(token, 'După')).rejects.toThrow('group_required');
  expect((await cont(token)).conversation).toBeNull();
  expect(await scrieBot(ANA, 'După')).toEqual({ status: 'not_member' });
  // Organizatorii păstrează conversația, dar nu mai au pe unde răspunde.
  expect((await admin()).find((o: { name: string }) => o.name === 'Ana Pop')).toMatchObject({ telegram: false, recent: false, account: false, messages: [{}] });
});

it('mesajul membrului apare la noutăți, cel al organizatorului nu', async () => {
  await scrieBot(ANA, 'Vin mâine cu un prieten');
  await pornesteMesaje(ANA);
  await trimite([await memberId(ANA)], 'Super');
  expect((await cheama('admin_noutati($1)', [ADMIN_TOKEN])).filter((n: { fel: string }) => n.fel === 'mesaj'))
    .toMatchObject([{ nume: 'Ana Pop', text: 'Vin mâine cu un prieten' }]);
});

it('la unirea a doi membri, conversațiile devin una', async () => {
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  await scrieBot(ANA, 'de la Ana'); await scrieBot(ION, 'de la Ion');
  await db.query('update public.members set telegram_user_id=null where id=$1', [ion]);
  await cheama('admin_sala_uneste($1,$2,$3)', [ADMIN_TOKEN, ana, ion]);
  expect((await admin())[0].messages.map((m: { text: string }) => m.text)).toEqual(['de la Ana', 'de la Ion']);
});

it('fără sesiune de organizator nu se citește și nu se scrie nimic', async () => {
  const id = crypto.randomUUID();
  await expect(cheama('admin_messages($1)', [id])).rejects.toThrow('invalid_token');
  await expect(cheama('admin_send_message($1,$2,$3,$4,null)', [id, [id], 'x', id])).rejects.toThrow('invalid_token');
  await expect(cheama('admin_message_done($1,$2)', [id, id])).rejects.toThrow('invalid_token');
});

it('notele scrise înainte de migrare trec în conversație, cu răspunsurile lor', async () => {
  const sql = (nume: string) => readFileSync(resolve(__dirname, `../../../supabase/sql/supabase-migration-${nume}.sql`), 'utf8');
  for (const nume of ['dupa-antrenament', 'intreaba-in-privat']) await db.exec(sql(nume));
  await db.query(`insert into runlift.training_notes(session_id,member_id,text,reply,reply_by,replied_at,organizers_told_at,member_told_at)
    values($1,$2,'Greu azi','Joi e mai ușor','Vlad',now()+interval '1 minute',now(),now()),($1,$2,'Încă ceva',null,null,null,now(),null)`, [AZI, await memberId(ANA)]);
  await db.exec(sql('mesaje'));
  const mesaje = (await admin())[0].messages;
  expect(mesaje).toHaveLength(3);
  expect(mesaje).toEqual(expect.arrayContaining([
    expect.objectContaining({ text: 'Greu azi', author: null, seen: true, date: expect.any(String) }),
    expect.objectContaining({ text: 'Joi e mai ușor', author: 'Vlad', delivered: true }),
    expect.objectContaining({ text: 'Încă ceva', seen: false })]));
  // Ce a plecat deja nu mai pleacă o dată.
  expect(await preia()).toBeNull();
});
