// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, PAROLA_ADMIN, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(() => reseteaza(db));

const exchange = (kind: string, subject='one', nonce=crypto.randomUUID()) =>
  caRol(db,'service_role', async () => (await db.query<{result: Record<string,string>}>(
    "select runlift.google_exchange($1,$2,$3,'demo@gmail.com') as result", [kind,nonce,subject])).rows[0].result);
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
    expect(await manage((await exchange('admin','other')).ticket)).toEqual({error:'linked'});
    expect(await valid((await manage(null)).token)).toBe(true);
    expect(await valid(admin.token)).toBe(false);
    expect((await exchange('admin')).token).toBeUndefined();
  });
  it('isolates member profiles by subject and rejects tokens for another role',async () => {
    const member = await exchange('member');
    expect(await valid(member.token)).toBe(false);
    expect((await exchange('admin')).token).toBeUndefined();
    await expect(portal(ADMIN_TOKEN)).rejects.toThrow('invalid_token');
    const result = await portal(member.token,'apply',{first_name:'Ana',last_name:'Test',online:true,group_status:'approved'});
    expect(result).toMatchObject({user_id:member.user_id, online:false, group_status:'pending'});
    expect(result).not.toHaveProperty('google_subject');
    const other = await exchange('member','two');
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
