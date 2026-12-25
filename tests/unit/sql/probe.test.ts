// @vitest-environment node
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { porneste, reseteaza, caRol, ADMIN_TOKEN, type BazaTest } from './db';
let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
 await reseteaza(db);
 await db.exec(`insert into public.trial_config(id,enabled,organizer_telegram_id,permissions_verified_at) values(1,true,900,now());
 insert into public.bot_config(id,poll_days) values(1,'{0,1,2,3,4,5,6}');
 insert into public.members(full_name,telegram_user_id,is_admin) values('Organizer',900,true);
 insert into public.trial_prospects(full_name,telegram_user_id) values('Maria',100);`);
});
const book = async () => (await db.query<{b: {id:string;version:number;prospect_id:string}}>(`select public.trial_book(100,(now() at time zone 'Europe/Chisinau')::date+1,'{"accepted":true}') b`)).rows[0].b;
const finish = async (id:string) => db.query(`update public.trial_bookings set session_start=now()-interval '2 hours' where id=$1`,[id]);
describe('trial onboarding transactions', () => {
 it('isolates prospects, deduplicates booking/outbox and rejects public writes', async () => {
  const a=await book(); const b=await book(); expect(a.id).toBe(b.id);
  expect((await db.query(`select * from public.members where telegram_user_id=100`)).rows).toHaveLength(0);
  expect((await db.query(`select * from public.trial_messages`)).rows).toHaveLength(4);
  await expect(db.query(`select public.trial_book(100,(now() at time zone 'Europe/Chisinau')::date+2,'{"accepted":true}')`)).rejects.toThrow('trial_booking_exists');
  await expect(caRol(db,'anon',()=>db.query(`select * from public.trial_prospects`))).rejects.toThrow('permission denied');
  await expect(caRol(db,'anon',()=>db.query(`select public.trial_book(100,current_date,'{}')`))).rejects.toThrow('permission denied');
 });
 it('requires actual attendance and an explicit later yes before invite and conversion', async () => {
  const b=await book();
  await expect(db.query(`select public.trial_continue(100,$1,1,true)`,[b.id])).rejects.toThrow('trial_attendance_required');
  await expect(db.query(`select public.trial_attendance($1,1,true,100)`,[b.id])).rejects.toThrow('trial_unauthorized_organizer');
  await expect(db.query(`select public.trial_attendance($1,1,true,900)`,[b.id])).rejects.toThrow('trial_not_finished');
  await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  expect((await db.query(`select * from public.trial_messages where kind='continuation'`)).rows).toHaveLength(1);
  expect((await db.query(`select * from public.trial_messages where kind='invite'`)).rows).toHaveLength(0);
  await expect(db.query(`select public.trial_continue(101,$1,2,true)`,[b.id])).rejects.toThrow('trial_wrong_person');
  await db.query(`select public.trial_continue(100,$1,2,true)`,[b.id]);
  await db.query(`select public.trial_continue(100,$1,2,true)`,[b.id]);
  expect((await db.query(`select * from public.trial_messages where kind='invite'`)).rows).toHaveLength(1);
  expect((await db.query<{trial_convert:null}>(`select public.trial_convert(100)`)).rows[0].trial_convert).toBeNull();
  await db.exec(`insert into public.telegram_group_memberships(telegram_user_id,chat_id,state) values(100,'-1','in_group')`);
  const x=await db.query(`select public.trial_convert(100)`); const y=await db.query(`select public.trial_convert(100)`); expect(x.rows).toEqual(y.rows);
  expect((await db.query(`select * from public.members where telegram_user_id=100`)).rows).toHaveLength(1);
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=100; select public.trial_convert(100);`);
  expect((await db.query<{stage:string}>(`select stage from public.trial_prospects where telegram_user_id=100`)).rows[0].stage).toBe('closed');
  expect((await db.query(`select * from public.members where telegram_user_id=100`)).rows).toHaveLength(1);
 });
 it('preserves first attendance answer; admin corrections revoke eligibility without sending contradictory messages', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  await expect(db.query(`select public.trial_attendance($1,1,false,900)`,[b.id])).rejects.toThrow('trial_stale_booking');
  await db.query(`select public.trial_continue(100,$1,2,true)`,[b.id]);
  await db.query(`select runlift.admin_trial_attendance($1,$2,false,2,true)`,[ADMIN_TOKEN,b.id]);
  expect((await db.query(`select * from public.trial_messages where status='pending' and kind in ('invite','rebook')`)).rows).toHaveLength(0);
  await expect(db.query(`select public.trial_continue(100,$1,3,true)`,[b.id])).rejects.toThrow('trial_attendance_required');
 });
 it('rejects cancelled and started sessions; cancellation invalidates old jobs and allows rebooking', async () => {
  await db.exec(`insert into public.training_sessions(session_date,status) values((now() at time zone 'Europe/Chisinau')::date+1,'cancelled')`);
  await expect(book()).rejects.toThrow('trial_session_unavailable');
  await db.exec(`update public.training_sessions set status='scheduled'`); const b=await book();
  await db.query(`select public.trial_cancel(100,$1,1)`,[b.id]);
  expect((await db.query(`select * from public.trial_messages where booking_version=1 and status='pending'`)).rows).toHaveLength(0);
  expect((await book()).id).not.toBe(b.id);
 });
 it('reconciles session changes and cancellations with versioned jobs', async () => {
  const b=await book();
  await db.exec(`update public.training_sessions set location='New park'`); await db.exec(`select public.trial_sync_sessions()`);
  expect((await db.query<{version:number}>(`select version from public.trial_bookings where id=$1`,[b.id])).rows[0].version).toBe(2);
  expect((await db.query(`select * from public.trial_messages where kind='session_changed'`)).rows).toHaveLength(1);
  await db.exec(`update public.training_sessions set status='cancelled'; select public.trial_sync_sessions(); select public.trial_sync_sessions();`);
  expect((await db.query(`select * from public.trial_messages where kind='cancelled'`)).rows).toHaveLength(1);
  expect((await db.query(`select * from public.trial_messages where status='pending' and kind in ('reminder','attendance_request')`)).rows).toHaveLength(0);
 });
 it('claims once and leaves expired leases ambiguous instead of automatically duplicating sends', async () => {
  await book(); const first=await db.query(`select * from public.trial_claim_messages(10)`); expect(first.rows).toHaveLength(2);
  expect((await db.query(`select * from public.trial_claim_messages(10)`)).rows).toHaveLength(0);
  await db.exec(`update public.trial_messages set lease_until=now()-interval '1 minute' where status='processing'; select public.trial_claim_messages(10)`);
  expect((await db.query(`select * from public.trial_messages where status='ambiguous'`)).rows).toHaveLength(2);
 });
 it('keeps question response queued until actual successful delivery', async () => {
  const q=(await db.query<{q:{id:string}}>(`select public.trial_question(100,'Where?') q`)).rows[0].q;
  await db.query(`select runlift.admin_trial_reply($1,$2,'At the park')`,[ADMIN_TOKEN,q.id]);
  await db.query(`select runlift.admin_trial_reply($1,$2,'At the park')`,[ADMIN_TOKEN,q.id]);
  const m=(await db.query<{id:string}>(`select * from public.trial_claim_messages(10)`)).rows;
  const answer=(await db.query<{id:string}>(`select id from public.trial_messages where kind='answer'`)).rows[0]; expect(m.length).toBe(2);
  expect((await db.query<{status:string}>(`select status from public.trial_questions`)).rows[0].status).toBe('queued');
  await db.query(`select public.trial_complete_message($1,'sent',null)`,[answer.id]);
  expect((await db.query<{status:string}>(`select status from public.trial_questions`)).rows[0].status).toBe('answered');
 });
 it('does not invite after absence, a negative answer, or a ban', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,false,900)`,[b.id]);
  await expect(db.query(`select public.trial_continue(100,$1,2,true)`,[b.id])).rejects.toThrow('trial_attendance_required');
  await db.query(`select runlift.admin_trial_attendance($1,$2,true,2,true)`,[ADMIN_TOKEN,b.id]);
  await db.query(`select public.trial_continue(100,$1,3,false)`,[b.id]);
  await expect(db.query(`select public.trial_continue(100,$1,3,true)`,[b.id])).rejects.toThrow('trial_continuation_already_recorded');
  expect((await db.query(`select * from public.trial_messages where kind='invite'`)).rows).toHaveLength(0);
  await db.exec(`insert into public.telegram_group_memberships(telegram_user_id,chat_id,state) values(100,'-1','kicked')`);
  await expect(book()).rejects.toThrow('trial_membership_ineligible');
 });
 it('suspends all automation while disabled and participant messages when opted out', async () => {
  await book(); await db.exec(`update public.trial_prospects set dm_enabled=false`);
  const organizerOnly=await db.query<{recipient_telegram_id:number}>(`select * from public.trial_claim_messages(10)`);
  expect(organizerOnly.rows).toHaveLength(1); expect(Number(organizerOnly.rows[0].recipient_telegram_id)).toBe(900);
  await db.exec(`update public.trial_config set enabled=false`);
  expect((await db.query(`select * from public.trial_claim_messages(10)`)).rows).toHaveLength(0);
  await expect(book()).rejects.toThrow('trial_disabled');
 });
 it('guards renewal and explicitly renews only eligible invitations', async () => {
  const b=await book();
  await expect(db.query(`select public.trial_request_invite(100,$1)`,[b.id])).rejects.toThrow('trial_invitation_ineligible');
  await finish(b.id); await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  await db.query(`select public.trial_continue(100,$1,2,true)`,[b.id]);
  await db.query(`select public.trial_request_invite(100,$1)`,[b.id]);
  expect((await db.query(`select * from public.trial_messages where kind='invite'`)).rows).toHaveLength(1);
  await db.exec(`update public.trial_messages set status='sent' where kind='invite'`);
  await db.query(`select public.trial_request_invite(100,$1)`,[b.id]);
  expect((await db.query(`select * from public.trial_messages where kind='invite'`)).rows).toHaveLength(2);
 });
 it('invalidates permission verification when changing bot identity or organizer', async () => {
  await db.exec(`update public.trial_config set enabled=false,permissions_verified_at=now(),bot_username='test_bot'`);
  await db.query(`select runlift.admin_trial_config($1,'{"bot_username":"other_bot"}')`,[ADMIN_TOKEN]);
  expect((await db.query<{permissions_verified_at:null}>(`select permissions_verified_at from public.trial_config`)).rows[0].permissions_verified_at).toBeNull();
 });
 it('records stable administrator identity without exposing the session credential', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select runlift.admin_trial_attendance($1,$2,true,1,false)`,[ADMIN_TOKEN,b.id]);
  const actor=(await db.query<{attendance_actor:string}>(`select attendance_actor from public.trial_bookings where id=$1`,[b.id])).rows[0].attendance_actor;
  const user=(await db.query<{user_id:number}>(`select user_id from runlift.admin_sessions where token=$1`,[ADMIN_TOKEN])).rows[0].user_id;
  expect(actor).toBe(`admin:${user}`);
  expect(JSON.stringify((await db.query(`select runlift.admin_trial_data($1)`,[ADMIN_TOKEN])).rows)).not.toContain(ADMIN_TOKEN);
 });
 it('deduplicates questions using the Telegram message identity', async () => {
  const first=await db.query(`select public.trial_question(100,'Where?',123)`);
  const again=await db.query(`select public.trial_question(100,'Where?',123)`);
  expect(first.rows).toEqual(again.rows);
  expect((await db.query(`select * from public.trial_questions`)).rows).toHaveLength(1);
  expect((await db.query(`select * from public.trial_messages where kind='question'`)).rows).toHaveLength(1);
 });
 it('bounds configuration text on the server and requires a public contact at activation', async () => {
  await expect(db.query(`select runlift.admin_trial_config($1,$2::jsonb)`,[ADMIN_TOKEN,JSON.stringify({enabled:false,welcome_text:'x'.repeat(1501)})])).rejects.toThrow('trial_config_text_too_long');
  await db.exec(`update public.trial_config set bot_username='trial_bot',welcome_text='Welcome',trial_conditions='Terms',trial_price='10 EUR',bring_text='Shoes',continuation_conditions='Terms',permissions_verified_at=now()`);
  await expect(db.query(`select runlift.admin_trial_config($1,'{"enabled":true}')`,[ADMIN_TOKEN])).rejects.toThrow('trial_config_incomplete');
  await db.query(`select runlift.admin_trial_config($1,'{"enabled":true,"contact_text":"@organizer"}')`,[ADMIN_TOKEN]);
 });
 it('exposes only public config and requires service permission proof before activation', async () => {
  const x=await caRol(db,'anon',()=>db.query<{c:object}>(`select runlift.public_trial_config() c`));
  expect(Object.keys(x.rows[0].c).sort()).toEqual(['bot_username','bring_text','contact_text','enabled','next_session','trial_price']);
  await expect(db.query(`select runlift.admin_trial_config($1,'{"enabled":true}')`,[ADMIN_TOKEN])).rejects.toThrow('trial_config_incomplete');
  await db.query(`select runlift.admin_trial_config($1,'{"enabled":false,"welcome_text":""}')`,[ADMIN_TOKEN]);
  await expect(db.query(`select runlift.admin_trial_data('00000000-0000-0000-0000-000000000000')`)).rejects.toThrow('invalid_token');
 });
});

it.each([
 { vineri: '2026-03-27', sambata: '2026-03-28', oraSesiunii: '2026-03-28T06:30:00Z', oraRecurenta: '2026-03-29T04:15:00Z' },
 { vineri: '2026-10-23', sambata: '2026-10-24', oraSesiunii: '2026-10-24T05:30:00Z', oraRecurenta: '2026-10-25T05:15:00Z' },
])('alege proba și ora locală în weekendul schimbării orei din $sambata', async ({
 vineri, sambata, oraSesiunii, oraRecurenta,
}) => {
 const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(vineri + 'T04:00:00Z'));
 const next = async () => (await caRol(db, 'anon', () => db.query<{s: {location: string; starts_at: string} | null}>(
   "select runlift.public_trial_config()->'next_session' s"
 ))).rows[0].s;
 try {
  // Sondajul de sâmbătă programează antrenamentul de duminică.
  await db.exec(`update public.bot_config set poll_days='{4,6}', location='Intrare nord', training_time='07:15';
    update public.trial_config set enabled=false, permissions_verified_at=now();`);
  await db.query("insert into public.training_sessions(session_date, status) values ($1,'done')", [vineri]);
  await db.query("insert into public.training_sessions(session_date, location, starts_at) values ($1,'Intrare sud','08:30')", [sambata]);
  expect(await next()).toBeNull();
  await db.exec('update public.trial_config set enabled=true');
  const special = await next();
  expect(special?.location).toBe('Intrare sud');
  expect(Date.parse(special!.starts_at)).toBe(Date.parse(oraSesiunii));

  await db.query("update public.training_sessions set status='cancelled' where session_date=$1", [sambata]);
  const recurent = await next();
  expect(recurent?.location).toBe('Intrare nord');
  expect(Date.parse(recurent!.starts_at)).toBe(Date.parse(oraRecurenta));
  await db.exec("update public.bot_config set poll_days='{}'");
  expect(await next()).toBeNull();
 } finally {
  clock.mockRestore();
 }
});

it('validează și păstrează mesajele personalizate numai pentru admini', async () => {
 await db.exec('update public.trial_config set enabled=false');
 const save = (messages: unknown, token = ADMIN_TOKEN) => db.query('select runlift.admin_trial_config($1,$2::jsonb)', [token, JSON.stringify({message_texts: messages})]);
 await expect(save({reminder: 'Salut!'}, '00000000-0000-0000-0000-000000000000')).rejects.toThrow('invalid_token');
 for (const invalid of [null, [], {reminder: 3}, {reminder: ' '}, {reminder: 'a'.repeat(1501)}, {unknown: 'text'}]) await expect(save(invalid)).rejects.toThrow('invalid_trial_messages');
 await save({reminder: 'Salut!\nVino cu apă.'});
 expect((await db.query<{message_texts: unknown}>('select message_texts from public.trial_config')).rows[0].message_texts).toEqual({reminder: 'Salut!\nVino cu apă.'});
 const publicConfig = (await db.query<{c: object}>('select runlift.public_trial_config() c')).rows[0].c;
 expect(publicConfig).not.toHaveProperty('message_texts');
 await save({});
 expect((await db.query<{message_texts: unknown}>('select message_texts from public.trial_config')).rows[0].message_texts).toEqual({});
});

it('rejects stale admin attendance and requires explicit correction intent', async () => {
 const b = await book(); await finish(b.id);
 await db.query('select public.trial_attendance($1,1,false,900)',[b.id]);
 await expect(db.query('select runlift.admin_trial_attendance($1,$2,true,1,false)',[ADMIN_TOKEN,b.id])).rejects.toThrow('trial_stale_booking');
 await expect(db.query('select runlift.admin_trial_attendance($1,$2,true,2,false)',[ADMIN_TOKEN,b.id])).rejects.toThrow('trial_stale_booking');
 await expect(db.query('select runlift.admin_trial_attendance($1,$2,true)',[ADMIN_TOKEN,b.id])).rejects.toThrow('trial_refresh_required');
 expect((await db.query<{status:string}>('select status from public.trial_bookings where id=$1',[b.id])).rows[0].status).toBe('absent');
 await db.query('select runlift.admin_trial_attendance($1,$2,true,2,true)',[ADMIN_TOKEN,b.id]);
 expect((await db.query("select * from public.trial_messages where kind='continuation'")).rows).toHaveLength(0);
});
it('binds send and discard to the immutable preview and consumes it atomically', async () => {
 const q=(await db.query<{q:{id:string}}>("select public.trial_question(100,'Where?',1) q")).rows[0].q;
 const old='10000000-0000-0000-0000-000000000001', next='10000000-0000-0000-0000-000000000002';
 await db.query("insert into public.trial_reply_drafts(telegram_user_id,question_id,body,expires_at,draft_id) values(900,$1,'Answer B',now()+interval '15 minutes',$2)",[q.id,next]);
 for(const send of [true,false]) await expect(db.query('select public.trial_confirm_reply(900,$1,$2)',[old,send])).rejects.toThrow('trial_stale_draft');
 expect((await db.query('select * from public.trial_reply_drafts')).rows).toHaveLength(1);
 await expect(db.query('select public.trial_confirm_reply(100,$1,true)',[next])).rejects.toThrow('trial_unauthorized_organizer');
 await db.query('select public.trial_confirm_reply(900,$1,true)',[next]);
 await expect(db.query('select public.trial_confirm_reply(900,$1,true)',[next])).rejects.toThrow('trial_stale_draft');
 expect((await db.query<{response:string}>('select response from public.trial_questions')).rows[0].response).toBe('Answer B');
 expect((await db.query("select * from public.trial_messages where kind='answer'")).rows).toHaveLength(1);
 expect((await db.query('select * from public.trial_reply_drafts')).rows).toHaveLength(0);
});
it('does not falsely confirm an empty preview or an expired one', async () => {
 const q=(await db.query<{q:{id:string}}>("select public.trial_question(100,'Where?',1) q")).rows[0].q;
 const id='10000000-0000-0000-0000-000000000001';
 await db.query("insert into public.trial_reply_drafts(telegram_user_id,question_id,body,expires_at,draft_id) values(900,$1,null,now()+interval '15 minutes',$2)",[q.id,id]);
 await expect(db.query('select public.trial_confirm_reply(900,$1,true)',[id])).rejects.toThrow('trial_stale_draft');
 await db.exec("update public.trial_reply_drafts set body='text',expires_at=now()-interval '1 minute'");
 await expect(db.query('select public.trial_confirm_reply(900,$1,true)',[id])).rejects.toThrow('trial_stale_draft');
});
it('returns only owned unsent claims to pending and delivers after resume', async () => {
 await book();
 const claimed=(await db.query<{id:string;lease_until:string}>('select * from public.trial_claim_messages(10)')).rows;
 expect(claimed.length).toBeGreaterThan(0);
 await db.exec('update public.trial_config set enabled=false');
 const claims=claimed.map(m=>({id:m.id,lease_until:m.lease_until}));
 await db.query('select public.trial_release_messages($1::jsonb)',[JSON.stringify(claims.map(c=>({...c,lease_until:'2000-01-01T00:00Z'})))]);
 expect((await db.query("select * from public.trial_messages where status='processing'")).rows).toHaveLength(claimed.length);
 await db.query('select public.trial_release_messages($1::jsonb)',[JSON.stringify(claims)]);
 expect((await db.query("select * from public.trial_messages where status='processing'")).rows).toHaveLength(0);
 expect((await db.query('select * from public.trial_claim_messages(10)')).rows).toHaveLength(0);
 await db.exec('update public.trial_config set enabled=true');
 const resumed=(await db.query<{id:string;attempts:number}>('select * from public.trial_claim_messages(10)')).rows;
 expect(resumed.map(m=>m.id).sort()).toEqual(claimed.map(m=>m.id).sort());
 expect(resumed.every(m=>m.attempts===1)).toBe(true);
});
it('pauses public intake when permission proof is lost without deleting existing bookings', async () => {
 const b=await book();
 await db.exec('update public.trial_config set permissions_verified_at=null');
 expect((await db.query<{c:{enabled:boolean}}>('select runlift.public_trial_config() c')).rows[0].c.enabled).toBe(false);
 await expect(book()).rejects.toThrow('trial_permissions_unverified');
 expect((await db.query('select * from public.trial_bookings where id=$1',[b.id])).rows).toHaveLength(1);
 await db.exec('update public.trial_config set permissions_verified_at=now()');
 expect((await book()).id).toBe(b.id);
});
it('uses distinct participant cancellation copy and restricts new helpers to service role', async () => {
 const b=await book();await db.query('select public.trial_cancel(100,$1,1)',[b.id]);
 expect((await db.query("select * from public.trial_messages where kind='self_cancelled'")).rows).toHaveLength(1);
 expect((await db.query("select * from public.trial_messages where kind='cancelled'")).rows).toHaveLength(0);
 for(const role of ['anon','authenticated']) {
  await expect(caRol(db,role,()=>db.query("select public.trial_release_messages('[]')"))).rejects.toThrow('permission denied');
  await expect(caRol(db,role,()=>db.query('select public.trial_confirm_reply(900,$1,true)',[b.id]))).rejects.toThrow('permission denied');
 }
});

describe('istoricul pe persoană (trial_events)', () => {
 const evenimente = async () => (await db.query<{kind:string;detail:Record<string,unknown>;backfilled:boolean}>(
  `select e.kind, e.detail, e.backfilled from public.trial_events e join public.trial_prospects p on p.id=e.prospect_id where p.telegram_user_id=100 order by e.occurred_at, e.seq`)).rows;
 const tipuri = async () => (await evenimente()).map(e => e.kind);

 it('fluxul complet produce evenimentele în ordine', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  await db.query(`select public.trial_continue(100,$1,2,true)`,[b.id]);
  const invite=(await db.query<{id:string}>(`select id from public.trial_messages where kind='invite'`)).rows[0];
  await db.query(`update public.trial_messages set status='processing' where id=$1`,[invite.id]);
  await db.query(`select public.trial_complete_message($1,'sent',null)`,[invite.id]);
  await db.exec(`insert into public.telegram_group_memberships(telegram_user_id,chat_id,state) values(100,'-1','in_group')`);
  await db.query(`select public.trial_convert(100)`);
  // `finish` mută ora probei ca să simuleze trecerea timpului: în test apare și ca „schimbat".
  expect((await tipuri()).filter(k=>k!=='session_changed')).toEqual(['started','name_set','booked','attended','continuation_yes','invite_sent','joined_group']);
  const [start]=await evenimente();
  expect(start.detail).toEqual({source:'direct'});
 });

 it('o corectare a prezenței produce „corectat", nu un al doilea „prezent"', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  // Ceasul PGlite merge în milisecunde: fără pauză, ambele marcaje pot avea același now().
  await db.query('select pg_sleep(0.005)');
  await db.query(`select runlift.admin_trial_attendance($1,$2,false,2,true)`,[ADMIN_TOKEN,b.id]);
  const k=await tipuri();
  expect(k.filter(x=>x==='attended')).toHaveLength(1);
  expect(k.at(-1)).toBe('attendance_corrected');
 });

 it('anularea urmată de o nouă rezervare: „anulat", apoi „a ales proba"', async () => {
  const b=await book(); await db.query('select public.trial_cancel(100,$1,1)',[b.id]); await book();
  expect((await tipuri()).slice(-3)).toEqual(['booked','cancelled','booked']);
 });

 it('o probă mutată de program produce „schimbat"', async () => {
  await book();
  await db.exec(`update public.training_sessions set location='Alt parc'; select public.trial_sync_sessions();`);
  const ultim=(await evenimente()).at(-1)!;
  expect(ultim).toMatchObject({kind:'session_changed',detail:{location:'Alt parc'}});
 });

 it('răspunsul „nu" la continuare: „nu vrea să continue" și „închis"', async () => {
  const b=await book(); await finish(b.id);
  await db.query(`select public.trial_attendance($1,1,true,900)`,[b.id]);
  await db.query(`select public.trial_continue(100,$1,2,false)`,[b.id]);
  expect((await tipuri()).slice(-2)).toEqual(['continuation_no','closed']);
 });

 it('mesajele oprite/repornite apar; o actualizare doar de profil nu produce nimic', async () => {
  await db.exec(`update public.trial_prospects set dm_enabled=false; update public.trial_prospects set dm_enabled=true;`);
  const inainte=(await tipuri()).length;
  await db.exec(`update public.trial_prospects set telegram_username='maria_new', telegram_first_name='Maria', telegram_last_name='Rusu'`);
  expect(await tipuri()).toHaveLength(inainte);
  expect((await tipuri()).slice(-2)).toEqual(['dm_off','dm_on']);
 });

 it('o întrebare produce un eveniment; un mesaj trimis care nu e invitație, nu', async () => {
  await db.query(`select public.trial_question(100,'Unde ne vedem?')`);
  await book();
  const m=(await db.query<{id:string}>(`select id from public.trial_messages where kind<>'invite' limit 1`)).rows[0];
  await db.query(`update public.trial_messages set status='processing' where id=$1`,[m.id]);
  await db.query(`select public.trial_complete_message($1,'sent',null)`,[m.id]);
  const k=await tipuri();
  expect(k).toContain('question');
  expect(k).not.toContain('invite_sent');
 });

 it('admin_trial_data întoarce evenimentele; anon nu citește tabelul', async () => {
  const data=(await db.query<{d:{events:{kind:string}[]}}>(`select runlift.admin_trial_data($1) d`,[ADMIN_TOKEN])).rows[0].d;
  expect(data.events.map(e=>e.kind)).toEqual(['started','name_set']);
  await expect(caRol(db,'anon',()=>db.query('select * from public.trial_events'))).rejects.toThrow('permission denied');
  await expect(caRol(db,'anon',()=>db.query(`select public.trial_event_add(gen_random_uuid(),'x')`))).rejects.toThrow('permission denied');
 });

 it('reconstituirea: o persoană fără evenimente primește un singur „a pornit botul", marcat; a doua rulare nu-l dublează', async () => {
  await db.exec(`delete from public.trial_events`);
  const sql=readFileSync(resolve(__dirname,'../../../supabase/sql/supabase-migration-sala-istoric-probe.sql'),'utf8');
  await db.exec(sql); await db.exec(sql);
  expect(await evenimente()).toEqual([{kind:'started',detail:{source:'direct'},backfilled:true}]);
 });
});
