// @vitest-environment node
import { afterAll, beforeAll, beforeEach, it, expect } from 'vitest';
import { caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async()=>{ db=await porneste(); },60000);
afterAll(async()=>{ await db.close(); });
beforeEach(()=>reseteaza(db));
const email='ana@gmail.com';
const auth=(action:string,proof='verified',digest='hash')=>caRol(db,'service_role',async()=>
  (await db.query<{result:Record<string,string>}>('select runlift.password_exchange($1,$2,$3,$4,$5) result',
    [action,email,proof,'salt',digest])).rows[0].result);
const google=()=>caRol(db,'service_role',async()=>(await db.query<{result:Record<string,string>}>(
  "select runlift.google_exchange('member',$1,'google-id',$2) result",[crypto.randomUUID(),email])).rows[0].result);
const profile=(token:string)=>caRol(db,'anon',async()=>(await db.query<{result:Record<string,string>}>(
  "select runlift.google_member($1,'read') result",[token])).rows[0].result);

it('email verification creates one profile, sign-in needs only the password, reset revokes older sessions',async()=>{
  expect(await auth('register')).toEqual({mail:'register'});
  expect(await auth('confirm','bad')).toEqual({error:'code'});
  expect(await auth('reset')).toEqual({error:'code'});
  expect((await db.query('select * from runlift.member_accounts')).rows).toHaveLength(0);
  const first=await auth('confirm');
  expect(await profile(first.token)).toMatchObject({user_id:first.user_id,email,online:false,group_status:'none'});
  expect(await auth('confirm')).toEqual({error:'code'});
  expect(await auth('login','','wrong')).toEqual({error:'credentials'});
  expect(await auth('salt')).toEqual({salt:'salt'});
  expect((await auth('login','')).user_id).toEqual(first.user_id);
  expect((await google()).user_id).toEqual(first.user_id);
  expect(await auth('recover')).toEqual({error:'limit'});
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
  expect(await auth('recover')).toEqual({mail:'recover'});
  const reset=await auth('reset','verified','new');
  expect(reset.user_id).toBe(first.user_id);
  await expect(profile(first.token)).rejects.toThrow('invalid_token');
  expect(await auth('login')).toEqual({error:'credentials'});
  expect((await auth('login','','new')).user_id).toBe(first.user_id);
});

it('preserves existing Google profiles and never overwrites a password through registration',async()=>{
  const existing=await google();
  await auth('register');
  expect((await auth('confirm')).user_id).toBe(existing.user_id);
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
  expect(await auth('register')).toEqual({mail:'existing'});
  expect(await auth('confirm','verified','other')).toBeNull();
  expect((await auth('login')).user_id).toBe(existing.user_id);
  for(let i=0;i<8;i++) await auth('login','','bad');
  expect(await auth('login')).toEqual({error:'limit'});
});

it('locks codes after five guesses and rejects stale codes',async()=>{
  await auth('register');
  for(let i=0;i<5;i++) await auth('confirm','bad');
  expect(await auth('confirm')).toEqual({error:'code'});
  await db.exec("update runlift.member_challenges set guesses=0,sent_at=now()-interval '11 minutes'");
  expect(await auth('confirm')).toEqual({error:'code'});
  for(const role of ['anon','authenticated']) for(const table of ['member_passwords','member_challenges']) {
    await expect(caRol(db,role,()=>db.query('select * from runlift.'+table))).rejects.toThrow('permission denied');
  }
});
