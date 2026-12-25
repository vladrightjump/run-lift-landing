// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, PAROLA_ADMIN, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`
    insert into runlift.organizer_google_access select id,'one' from runlift.admin_users where username='operator';
    insert into runlift.admin_users(username,password_hash) select 'second',password_hash from runlift.admin_users;
  `);
});

const exchange = (kind: string, subject='one', nonce=crypto.randomUUID(), email='demo@gmail.com') =>
  caRol(db,'service_role', async () => (await db.query<{result: Record<string,string>}>(
    "select runlift.google_exchange($1,$2,$3,$4) as result", [kind,nonce,subject,email])).rows[0].result);
const manage = (ticket: string | null, password=PAROLA_ADMIN) => caRol(db,'anon',async () =>
  (await db.query<{result: Record<string,string>}>("select runlift.google_manage('operator',$1,$2,$3) as result",
    [password,ticket?'link':'unlink',ticket])).rows[0].result);
const portal = (token:string, action='read', data={}) => caRol(db,'anon',async () =>
  (await db.query<{result:Record<string,unknown>}>('select runlift.google_member($1,$2,$3) as result',
    [token,action,JSON.stringify(data)])).rows[0].result);
const valid = async (token:string) => (await db.query<{ok:boolean}>(
  'select runlift.admin_check_token($1) ok',[token])).rows[0].ok;

describe('Google', () => {
  it('requires a fresh password and a single-use ticket, and can recover with password alone',async () => {
    const nonce = crypto.randomUUID();
    const {ticket,token} = await exchange('admin','one',nonce);
    expect(token).toBeUndefined();
    expect(await exchange('admin','one',nonce)).toBeNull();
    expect(await manage(ticket,'bad')).toEqual({error:'password'});
    expect((await exchange('admin')).token).toBeUndefined();
    expect(await valid((await manage(ticket)).token)).toBe(true);
    expect(await manage(ticket)).toEqual({error:'expired'});
    const admin = await exchange('admin');
    expect(await valid(admin.token)).toBe(true);
    expect(await exchange('admin','other')).toEqual({error:'restricted'});
    expect(await valid((await manage(null)).token)).toBe(true);
    expect(await valid(admin.token)).toBe(false);
    expect((await exchange('admin')).token).toBeUndefined();
  });
  it('checks the approved pair during exchange, pairing and each new sign-in', async () => {
    expect(await exchange('admin','other')).toEqual({error:'restricted'});
    const {ticket} = await exchange('admin');
    const second = await caRol(db, 'anon', () => db.query(
      "select runlift.google_manage('second',$1,'link',$2) as result", [PAROLA_ADMIN,ticket]));
    expect(second.rows[0]).toEqual({result:{error:'restricted'}});
    await db.exec("delete from runlift.organizer_google_access");
    expect(await manage(ticket)).toEqual({error:'restricted'});
    await db.exec("insert into runlift.organizer_google_access select id,'one' from runlift.admin_users where username='operator'");
    expect(await valid((await manage((await exchange('admin')).ticket)).token)).toBe(true);
    await db.exec("delete from runlift.organizer_google_access");
    expect(await exchange('admin')).toEqual({error:'restricted'});
    for (const username of ['operator','second']) {
      const login = await caRol(db,'anon',()=>db.query<{token:string}>(
        'select runlift.admin_login($1,$2) as token',[username,PAROLA_ADMIN]));
      expect(await valid(login.rows[0].token)).toBe(true);
    }
  }, 30000);
  it('isolates member profiles by subject and rejects tokens for another role',async () => {
    const member = await exchange('member');
    expect(await valid(member.token)).toBe(false);
    expect((await exchange('admin')).token).toBeUndefined();
    await expect(portal(ADMIN_TOKEN)).rejects.toThrow('invalid_token');
    const result = await portal(member.token,'apply',{first_name:'Ana',last_name:'Test',online:true,group_status:'approved'});
    expect(result).toMatchObject({user_id:member.user_id, online:false, group_status:'pending'});
    expect(result).not.toHaveProperty('google_subject');
    // Another Google subject never joins this profile, and never gets a second one on its address.
    expect(await exchange('member','two')).toEqual({error:'email_taken'});
    const other = await exchange('member','two',crypto.randomUUID(),'two@gmail.com');
    expect((await portal(other.token)).first_name).toBe('');
    expect((await portal((await exchange('member')).token)).first_name).toBe('Ana');
    const list = await caRol(db,'anon',()=>db.query<{result:unknown}>('select runlift.admin_accounts($1) as result',[ADMIN_TOKEN]));
    expect(list.rows[0].result).toContainEqual(expect.objectContaining({email:'demo@gmail.com',first_name:'Ana'}));
    await portal(member.token,'logout');
    await expect(portal(member.token)).rejects.toThrow('invalid_token');
    await db.exec("update runlift.google_member_sessions set expires_at=now()");
    await expect(portal(other.token)).rejects.toThrow('invalid_token');
  });
});

describe('Invitația de administrator', () => {
  const organizer = (action:string, email:string|null=null, password:string|null=PAROLA_ADMIN, token=ADMIN_TOKEN, user:string|null=null) =>
    caRol(db,'anon',async () => (await db.query<{result:unknown}>('select runlift.admin_organizer($1,$2,$3,$4,$5) as result',
      [token,user,action,password,email])).rows[0].result);
  const enter = (email:string, subject:string, kind='admin') => exchange(kind,subject,crypto.randomUUID(),email);
  const admins = async () => (await db.query<{n:number}>('select count(*)::int n from runlift.admin_users where member_id is not null')).rows[0].n;

  it('deschide panoul cu un singur pas Google, numai pentru adresa numită',async () => {
    expect(await organizer('invite_admin','nou@gmail.com')).toEqual({saved:true});
    expect(await organizer('invites')).toEqual([{email:'nou@gmail.com',expires_at:expect.any(String)}]);
    expect(await enter('altul@gmail.com','altul')).toEqual({error:'restricted'});
    expect(await admins()).toBe(0);
    const {token} = await enter('Nou@gmail.com','nou');
    expect(await valid(token)).toBe(true);
    // Invitația se consumă; de acum intră cu același cont Google.
    expect(await organizer('invites')).toEqual([]);
    expect(await valid((await enter('nou@gmail.com','nou')).token)).toBe(true);
    expect(await enter('nou@gmail.com','strain')).toEqual({error:'restricted'});
    // E un administrator obișnuit: nu numește și nu vede invitații.
    for (const action of ['invites','owners','invite_admin'])
      await expect(organizer(action,'prieten@gmail.com',PAROLA_ADMIN,token)).rejects.toThrow('invalid_token');
    const journal = await db.query<{action:string}>("select detaliu->>'action' action from runlift.admin_events where tip='member_access' order by created_at");
    expect(journal.rows.map(r=>r.action)).toEqual(['invite_admin','accept_invite']);
  });

  it('cere parola, o adresă Gmail și pe cineva care nu e deja administrator',async () => {
    expect(await organizer('invite_admin','nou@gmail.com','greșită')).toEqual({error:'password'});
    for (const email of [null,'nou@yahoo.com','Nou@gmail.com','a@b@gmail.com'])
      expect(await organizer('invite_admin',email)).toEqual({error:'email'});
    expect(await organizer('invites')).toEqual([]);
    await organizer('invite_admin','nou@gmail.com');
    await enter('nou@gmail.com','nou');
    expect(await organizer('invite_admin','nou@gmail.com')).toEqual({error:'already'});
    await enter('demo@gmail.com','one','member');
    expect(await organizer('invite_admin','demo@gmail.com')).toEqual({error:'already'});
  }, 30_000);

  it('nu mai merge după anulare, expirare sau retragerea dreptului',async () => {
    await organizer('invite_admin','nou@gmail.com');
    expect(await organizer('cancel_invite','nou@gmail.com')).toEqual({saved:true});
    expect(await enter('nou@gmail.com','nou')).toEqual({error:'restricted'});
    await organizer('invite_admin','nou@gmail.com');
    await db.exec('update runlift.admin_invites set expires_at=now()');
    expect(await organizer('invites')).toEqual([]);
    expect(await enter('nou@gmail.com','nou')).toEqual({error:'restricted'});
    // Invitat din nou, după ce și-a făcut singur profilul.
    const {user_id} = await enter('nou@gmail.com','nou','member');
    await organizer('invite_admin','nou@gmail.com');
    const {token} = await enter('nou@gmail.com','nou');
    expect(await valid(token)).toBe(true);
    await db.exec("insert into runlift.admin_invites(email,invited_by) select 'nou@gmail.com',id from runlift.admin_users where username='operator'");
    expect(await organizer('revoke_admin','nou@gmail.com',PAROLA_ADMIN,ADMIN_TOKEN,user_id)).toEqual({saved:true});
    expect(await valid(token)).toBe(false);
    expect(await enter('nou@gmail.com','nou')).toEqual({error:'restricted'});
  }, 30_000);

  it('nu mută dreptul pe altă adresă a aceluiași cont Google',async () => {
    await organizer('invite_admin','nou@gmail.com');
    const {token} = await enter('nou@gmail.com','nou');
    expect(await enter('schimbat@gmail.com','nou')).toEqual({error:'restricted'});
    await enter('schimbat@gmail.com','nou','member');
    expect(await valid(token)).toBe(false);
    expect(await admins()).toBe(0);
    expect(await enter('schimbat@gmail.com','nou')).toEqual({error:'restricted'});
  });
});

describe('Parola uitată a unui administrator principal', () => {
  const NOUA = 'parola nouă 2026';
  const schimba = (token:string, password:string|null=NOUA) => caRol(db,'anon',async () =>
    (await db.query<{result:Record<string,unknown>}>('select runlift.admin_set_password($1,$2) as result',[token,password])).rows[0].result);
  const login = (password:string) => caRol(db,'anon',async () =>
    (await db.query<{token:string|null}>("select runlift.admin_login('operator',$1) as token",[password])).rows[0].token);
  /** Contul Google „one", asociat cu organizatorul din teste. */
  const legat = async () => { await manage((await exchange('admin')).ticket); return (await exchange('admin')).token; };

  it('se schimbă după o intrare proaspătă cu Google și închide celelalte sesiuni',async () => {
    const veche = (await login(PAROLA_ADMIN))!;
    const token = await legat();
    expect(await schimba(token)).toEqual({saved:true,username:'operator'});
    expect(await valid(token)).toBe(true);
    expect(await valid(veche)).toBe(false);
    expect(await login(PAROLA_ADMIN)).toBeNull();
    expect(await valid((await login(NOUA))!)).toBe(true);
    // Celălalt organizator nu e atins.
    const second = await db.query<{token:string|null}>("select runlift.admin_login('second',$1) as token",[PAROLA_ADMIN]);
    expect(second.rows[0].token).not.toBeNull();
  }, 30_000);

  it('refuză o sesiune veche, una inventată, o parolă nepotrivită și un administrator numit',async () => {
    const token = await legat();
    for (const slaba of [null,'','scurta',  'x'.repeat(73)]) expect(await schimba(token,slaba)).toEqual({error:'length'});
    await db.query("update runlift.admin_sessions set created_at=now()-interval '11 minutes' where token=$1",[token]);
    expect(await valid(token)).toBe(true);
    await expect(schimba(token)).rejects.toThrow('invalid_token');
    await expect(schimba(crypto.randomUUID())).rejects.toThrow('invalid_token');
    expect(await login(PAROLA_ADMIN)).not.toBeNull();
    await db.exec("insert into runlift.admin_invites(email,invited_by) select 'nou@gmail.com',id from runlift.admin_users where username='operator'");
    const numit = await exchange('admin','nou',crypto.randomUUID(),'nou@gmail.com');
    expect(await schimba(numit.token)).toEqual({error:'member'});
  }, 30_000);
});
