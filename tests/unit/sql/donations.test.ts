import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';
import type { Register } from '../../../bot/src/lib/donations';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60000);
afterAll(() => db.close());
const today = (date: string) => db.exec(`create or replace function runlift.sala_azi() returns date language sql as $$select date '${date}'$$`);
beforeEach(async () => {
  await reseteaza(db);
  await today('2027-01-10');
  await db.exec(`
    insert into public.members(full_name,telegram_user_id,is_admin,bot_dm_enabled)
      values ('Ana',11,false,true),('Bob',12,false,false),('C',13,true,true),('Dan',14,false,true),('E',15,false,true);
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state)
      select telegram_user_id,'-123',case when telegram_user_id=15 then 'left' else 'in_group' end from public.members;
  `);
});
const call = async (change: object = {}, month: string | null = null) => caRol(db, 'anon', async () =>
  (await db.query<{d: Register}>('select runlift.admin_sala_donations($1,$2,$3) d',
    [ADMIN_TOKEN,month,JSON.stringify(change)])).rows[0].d);
const sync = () => call({ action:'sync', revision:0 });
const claim = () => caRol(db, 'service_role', async () =>
  (await db.query<{d: unknown}>('select runlift.claim_donation() d')).rows[0].d);
const mark = { action:'member', id:'11', date:'2027-01-09', excluded:false };
const remind = { action:'remind', ids:['11','12','14'] };

it('allows January preparation only, with no December record or immediate message', async () => {
  await today('2026-12-12');
  await expect(call({},'2026-12-01')).rejects.toThrow('invalid_month');
  expect(await call()).toMatchObject({revision:0,month:'2027-01-01',newCount:3});
  const {revision} = await sync();
  await expect(call({...mark,revision})).rejects.toThrow('invalid_record');
  await expect(call({...remind,revision})).rejects.toThrow('invalid_schedule');
  expect(await claim()).toBeNull();
});
it('protects the roster and supports edits, exclusions, history and independent months', async () => {
  for (const role of ['anon','authenticated']) {
    await expect(caRol(db,role,() => db.query('select * from runlift.donation_members'))).rejects.toThrow('permission denied');
    await expect(caRol(db,role,() => db.query('select runlift.claim_donation()'))).rejects.toThrow('permission denied');
  }
  const {revision,members} = await sync();
  expect(members.map(m=>m.name)).toEqual(['Ana','Bob','Dan']);
  await expect(call({...mark,revision,date:'2027-01-11'})).rejects.toThrow('invalid_record');
  await expect(call({...mark,revision,date:'2026-12-30'})).rejects.toThrow('check constraint');
  const paid = await call({...mark,revision});
  await expect(call({...mark,revision})).rejects.toThrow('stale_register');
  const edited = await call({...mark,date:'2027-01-04',revision:paid.revision});
  expect(edited.members[0].date).toBe('2027-01-04');
  const skipped = await call({...mark,id:'14',date:null,excluded:true,revision:edited.revision});
  await expect(call({...remind,revision:skipped.revision})).rejects.toThrow('nobody_eligible');
  await today('2027-02-04');
  expect((await sync()).members[0].date).toBeNull();
  expect((await call({},'2027-01-01')).members[0].date).toBe('2027-01-04');
});
it('limits a confirmed batch to reachable, still pending members and never repeats a claimed send', async () => {
  const start = await sync();
  const message = await call({action:'message',message:'Bună!',revision:start.revision});
  const batch = await call({...remind,revision:message.revision});
  expect(batch.members.map(m=>m.delivery)).toEqual(['queued',null,'queued']);
  await call({...mark,revision:batch.revision});
  expect(await claim()).toEqual({month:'2027-01-01',id:'14',message:'Bună!'});
  expect(await claim()).toBeNull();
  await db.query("select runlift.finish_donation('2027-01-01',14,'sent')");
  await expect(call({...remind,revision:(await call()).revision})).rejects.toThrow('nobody_eligible');
});
it('honors /stop and changed group membership after confirmation', async () => {
  await call({...remind,revision:(await sync()).revision});
  await db.exec("update public.members set bot_dm_enabled=false where telegram_user_id=11; update public.telegram_group_memberships set state='left' where telegram_user_id=14");
  expect(await claim()).toBeNull();
});
it('schedules for 10 local time, locks the approved text and supports cancellation', async () => {
  await today('2099-01-01');
  const revision = (await sync()).revision;
  const d = await call({...remind,revision,date:'2099-01-14'});
  expect(d.members[0].due).toBe('2099-01-14 10:00');
  expect(await claim()).toBeNull();
  await expect(call({action:'message',message:'Altul',revision:d.revision})).rejects.toThrow('cancel_first');
  const cancelled = await call({action:'cancel',revision:d.revision});
  expect(cancelled.members[0].delivery).toBeNull();
});
