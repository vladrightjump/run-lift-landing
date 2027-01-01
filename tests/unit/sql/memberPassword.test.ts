// @vitest-environment node
import { afterAll, beforeAll, beforeEach, it, expect } from 'vitest';
import { ADMIN_TOKEN, PAROLA_ADMIN, caRol, porneste, reseteaza, type BazaTest } from './db';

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

const owner = (uid:string,action:string,password=PAROLA_ADMIN,token=ADMIN_TOKEN) =>
  caRol(db,'anon',async()=>(await db.query<{result:Record<string,unknown>}>(
    'select runlift.admin_organizer($1,$2,$3,$4,$5) result',[token,uid,action,password,email])).rows[0].result);
const validAdmin = async(token:string) => (await db.query<{ok:boolean}>(
  'select runlift.admin_check_token($1) ok',[token])).rows[0].ok;

it('only original organizers can delegate, and removal immediately revokes all delegated sessions',async()=>{
  await auth('register');
  const user=await auth('confirm');
  expect(await auth('admin')).toEqual({error:'credentials'});
  await expect(owner(user.user_id,'grant_admin',PAROLA_ADMIN,user.token)).rejects.toThrow('invalid_token');
  expect(await owner(user.user_id,'grant_admin','wrong')).toEqual({error:'password'});
  expect(await auth('admin')).toEqual({error:'credentials'});
  expect(await owner(user.user_id,'grant_admin')).toEqual({saved:true});
  expect(await validAdmin(user.token)).toBe(false);
  expect(await auth('admin','','wrong')).toEqual({error:'credentials'});
  const admin=await auth('admin');
  expect(await validAdmin(admin.token)).toBe(true);
  await expect(owner(user.user_id,'grant_admin',PAROLA_ADMIN,admin.token)).rejects.toThrow('invalid_token');
  await expect(profile(admin.token)).rejects.toThrow('invalid_token');
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
  await auth('recover');
  await auth('reset','verified','new');
  expect(await validAdmin(admin.token)).toBe(false);
  const next=await auth('admin','','new');
  expect(await validAdmin(next.token)).toBe(true);
  expect(await owner(user.user_id,'revoke_admin')).toEqual({saved:true});
  expect(await validAdmin(next.token)).toBe(false);
  expect(await auth('admin','','new')).toEqual({error:'credentials'});
  expect(await validAdmin(ADMIN_TOKEN)).toBe(true);
  expect((await auth('login','','new')).user_id).toBe(user.user_id);
},30000);

it('allows the signed-in owner to preapprove their own verified Google identity only after password confirmation',async()=>{
  const user=await google();
  await expect(owner(user.user_id,'grant_admin')).rejects.toThrow('password_required');
  expect(await owner(user.user_id,'allow_google')).toEqual({saved:true});
  const result=await caRol(db,'service_role',()=>db.query<{value:Record<string,string>}>(
    "select runlift.google_exchange('admin',$1,'google-id',$2) value",[crypto.randomUUID(),email]));
  expect(result.rows[0].value.ticket).toBeTruthy();
  expect(result.rows[0].value.token).toBeUndefined();
  await expect(owner(user.user_id,'grant_admin')).rejects.toThrow('account_changed');
});

it('keeps past registrations, only opens the current released event and closes the link at the registration deadline',async()=>{
  const user=await google();
  await db.query("insert into runlift.registrations(nume,telefon,email,acord) values('Ion Test','069123456',$1,true)",[email]);
  expect(await profile(user.token)).toMatchObject({event_visible:true,registration_open:true,
    events:[{edition:7,status:'registered'}],schedule_access:false,group_status:'none',online:false});
  await db.exec(`update runlift.event_config set config=config || '{"registrationDeadline":"2020-01-01T00:00:00"}'`);
  expect(await profile(user.token)).toMatchObject({event_visible:true,registration_open:false});
  await db.exec(`update runlift.event_config set config=config || '{"start":"2020-01-01T10:00:00"}'`);
  // După încheiere, înscrierea rămâne în istoric, fără link de înscriere.
  expect(await profile(user.token)).toMatchObject({event_visible:true,registration_open:false,
    events:[{edition:7,status:'registered',current:false}]});
  await db.exec(`update runlift.event_config set config=config || '{"launchAt":"2099-01-01T00:00:00","start":"2099-02-01T00:00:00"}'`);
  expect((await db.query('select runlift.public_config() config')).rows[0]).toEqual({config:null});
  expect(await profile(user.token)).toMatchObject({registration_open:false,events:[{edition:7,current:false}]});
  await expect(db.query("insert into runlift.registrations(nume,telefon,email,acord) values('Ana Test','069123444',$1,true)",[email])).rejects.toThrow('registration_closed');
  await db.exec("update runlift.event_config set status='draft'");
  expect(await profile(user.token)).toMatchObject({registration_open:false,events:[{edition:7,current:false}]});
});

it('never puts two profiles on one address, so password sign-in keeps working for it',async()=>{
  await auth('register');
  const account=await auth('confirm');
  const moved=(subject:string,address:string)=>caRol(db,'service_role',async()=>(await db.query<{result:Record<string,string>}>(
    "select runlift.google_exchange('member',$1,$2,$3) result",[crypto.randomUUID(),subject,address])).rows[0].result);
  const other=await moved('other-google','old@gmail.com');
  // The Google account now reports the address that already has a password profile.
  expect(await moved('other-google',email)).toEqual({error:'email_taken'});
  // A different Google subject claiming a bound address is refused too.
  expect((await moved('google-id',email)).user_id).toBe(account.user_id);
  expect(await moved('third-google',email)).toEqual({error:'email_taken'});
  expect((await db.query<{n:number}>('select count(*)::int n from runlift.member_accounts where lower(member_email)=$1',[email])).rows[0].n).toBe(1);
  expect((await moved('other-google','old@gmail.com')).user_id).toBe(other.user_id);
  expect((await auth('login','')).user_id).toBe(account.user_id);
  await expect(db.query("insert into runlift.member_accounts(user_id,member_email) values(gen_random_uuid(),'ANA@gmail.com')"))
    .rejects.toThrow('duplicate key');
});
