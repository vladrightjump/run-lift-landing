import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
const session='01111111-1111-1111-1111-111111111111';
beforeAll(async () => { db = await porneste(); }, 60000);
afterAll(() => db.close());
const claim = (user:number|null = null, id:string|null = null) => caRol(db, 'service_role', async () =>
  (await db.query<{item:unknown}>('select runlift.claim_training_dm($1,$2,$3) item', ['-100',user,id])).rows[0].item);
beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`
    insert into public.bot_config(id) values(1);
    insert into public.members(full_name,telegram_user_id,bot_dm_enabled) values('Ana',123,true);
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state) values(123,'-100','in_group');
    insert into public.training_sessions(id,session_date,starts_at,location)
      values('${session}',runlift.sala_azi()+1,'06:10','Parc');
    insert into public.attendance(session_id,member_id,response) select '${session}',id,'yes' from public.members;
    insert into public.attendance_log(session_id,member_id,response,source,telegram_user_id)
      select '${session}',id,'yes','telegram',123 from public.members;
  `);
});
const near = (minutes=58) => db.exec(`
  update public.attendance set responded_at=now()-interval '3 hours';
  update runlift.training_dm_log set claimed_at=now()-interval '3 hours';
  update public.training_sessions set session_date=x.d::date,starts_at=x.d::time,location='Alt parc'
    from (select (now()+interval '${minutes} minutes') at time zone 'Europe/Chisinau' as d) x;
`);
it('claims the direct confirmation once, then uses the current time and place for one reminder', async () => {
  expect(await claim(123,session)).toMatchObject({recipient:'123',kind:'confirmation',location:'Parc',time:'06:10'});
  expect(await claim(123,session)).toBeNull();
  expect(await claim()).toBeNull();
  await near();
  expect(await claim()).toMatchObject({recipient:'123',kind:'reminder',location:'Alt parc'});
  expect(await claim()).toBeNull();
  await caRol(db,'service_role',()=>db.query("select runlift.finish_training_dm($1,123,'reminder','sent')",[session]));
  expect((await db.query("select outcome from runlift.training_dm_log where kind='reminder'")).rows).toEqual([{outcome:'sent'}]);
});
it('catches an unclaimed fresh vote and suppresses back-to-back messages',async()=>{
  await near();
  await db.exec('update public.attendance set responded_at=now()');
  expect(await claim()).toMatchObject({kind:'confirmation'});
  expect(await claim()).toBeNull();
});
it('honors private settings and handles opt-in after the initial vote',async()=>{
  await near(29);
  await db.exec('update public.members set bot_dm_enabled=false');
  expect(await claim(123,session)).toBeNull();
  expect(await claim()).toBeNull();
  await db.exec('update public.members set bot_dm_enabled=true');
  expect(await claim(123)).toMatchObject({kind:'confirmation'});
  expect(await claim()).toBeNull();
  await db.exec("update runlift.training_dm_log set claimed_at=now()-interval '1 hour'; update public.bot_config set private_reminder_minutes=30");
  expect(await claim()).toMatchObject({kind:'reminder'});
});
it.each([
  "update public.members set bot_dm_enabled=false",
  "update public.members set status='cancelled'",
  "update public.telegram_group_memberships set state='left'",
  "update public.training_sessions set status='cancelled'",
  "update public.training_sessions set status='done'",
  "update public.attendance set response='no'",
  "update public.bot_config set enabled=false",
  "update public.bot_config set private_confirmation=false,private_reminder_minutes=0",
])('suppresses delivery after %s',async sql=>{
  await near();
  await db.exec(sql);
  expect(await claim(123,session)).toBeNull();
  expect(await claim()).toBeNull();
});
it('never sends for manual attendance, a missed window or a past training',async()=>{
  await near();
  await db.exec("update public.attendance_log set source='manual'");
  expect(await claim()).toBeNull();
  await db.exec("update public.attendance_log set source='telegram'");
  await near(35);
  expect(await claim()).toBeNull();
  await near(-1);
  expect(await claim(123,session)).toBeNull();
});
it('does not expose recipients or delivery actions to the web',async()=>{
  for(const role of ['anon','authenticated']) {
    await expect(caRol(db,role,()=>db.query('select * from runlift.training_dm_log'))).rejects.toThrow('permission denied');
    await expect(caRol(db,role,()=>db.query('select runlift.claim_training_dm(null,null,null)'))).rejects.toThrow('permission denied');
  }
});
