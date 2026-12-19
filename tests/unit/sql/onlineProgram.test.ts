// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest, apeluriEdge } from './db';

let db: BazaTest;

beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
const ana = '00000000-0000-4000-8000-000000000001';
const ion = '00000000-0000-4000-8000-000000000002';
const identify = (id: string) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
beforeEach(async () => {
  await reseteaza(db);
  await db.query(`insert into auth.users(id,email,email_confirmed_at)
    values($1,'ana@example.com',now()),($2,'ion@example.com',now()) on conflict do nothing`, [ana,ion]);
  await identify(ana);
  await db.query('insert into runlift.member_accounts(user_id,auth_id,online) values($1,$1,true)', [ana]);
});

const rest = { status: 'rest', title: '', blocks: [] };
const training = {
  status: 'training', title: 'Sesiune 1',
  blocks: [{ title: 'Alergare', text: '3 × 1 km\nPauză 90 secunde', videos: ['dQw4w9WgXcQ'] }],
};
const program = {
  version: 1, title: 'Program de test', source: 'Fixture', sourceStart: '2026-09-07',
  weeks: Array.from({ length: 12 }, (_, index) => ({
    title: `Săptămâna ${index + 1}`,
    days: [training, ...Array.from({ length: 6 }, () => rest)],
  })),
};
const empty = { revision: 0, draft: null, published: null, published_at: null };

const citeste = (token: string | null = ADMIN_TOKEN) => caRol(db, 'anon', async () => {
  const { rows } = await db.query<{ document: unknown }>(
    'select runlift.admin_read_online_program($1) as document', [token],
  );
  return rows[0].document;
});
const scrie = (revision: number | null, document: unknown, action: string | null, token: string | null = ADMIN_TOKEN) =>
  caRol(db, 'anon', async () => {
    const { rows } = await db.query<{ document: unknown }>(
      'select runlift.admin_write_online_program($1, $2, $3::jsonb, $4) as document',
      [token, revision, JSON.stringify(document), action],
    );
    return rows[0].document;
  });
const publice = () => caRol(db, 'authenticated', async () => {
  const { rows } = await db.query<{ program: unknown; homepage: Record<string, unknown> }>(
    `select runlift.member_portal('program')->'program' as program, runlift.public_homepage() as homepage`,
  );
  return rows[0];
});

describe('Program online', () => {
  it('separă ciorna de publicare, apoi retrage programul fără a șterge ciorna', async () => {
    expect(await citeste()).toEqual(empty);
    const original = await publice();
    expect(original.program).toBeNull();
    expect(original.homepage).not.toHaveProperty('online_program');

    expect(await scrie(0, program, 'draft')).toEqual({ ...empty, revision: 1, draft: program });
    expect(await publice()).toEqual(original);

    const published = await scrie(1, program, 'publish');
    expect(published).toEqual({ revision: 2, draft: program, published: program, published_at: expect.any(String) });
    expect(await publice()).toEqual({
      program,
      homepage: { ...original.homepage, online_program: true },
    });

    const revised = { ...program, title: 'Titlu nou în ciornă' };
    expect(await scrie(2, revised, 'draft')).toEqual({
      ...(published as object), revision: 3, draft: revised,
    });
    expect((await publice()).program).toEqual(program);
    expect(await scrie(3, null, 'withdraw')).toEqual({ ...empty, revision: 4, draft: revised });
    expect(await publice()).toEqual(original);
  });

  it('verifică tokenul și revizia la fiecare scriere', async () => {
    await expect(citeste(null)).rejects.toThrow('invalid_token');
    await expect(scrie(0, program, 'publish', null)).rejects.toThrow('invalid_token');
    await expect(scrie(4, program, 'draft')).rejects.toThrow('program_conflict');
    await expect(scrie(0, null, 'withdraw')).rejects.toThrow('program_conflict');
    await scrie(0, program, 'draft');
    await expect(scrie(0, program, 'publish')).rejects.toThrow('program_conflict');
    await expect(scrie(1, program, 'withdraw')).rejects.toThrow('program_invalid');
    await expect(scrie(1, program, null)).rejects.toThrow('program_invalid');
    await expect(scrie(null, program, 'publish')).rejects.toThrow('program_invalid');
    expect(await citeste()).toEqual({ ...empty, revision: 1, draft: program });
  });

  it('păstrează zilele neverificate în ciornă și refuză publicarea până sunt verificate', async () => {
    const incomplete = { ...program, weeks: [{ title: '', days: [{ ...rest, status: 'unverified' }, ...program.weeks[0].days.slice(1)] }] };
    await scrie(0, incomplete, 'draft');
    await expect(scrie(1, incomplete, 'publish')).rejects.toThrow('program_invalid');
    expect(await citeste()).toEqual({ ...empty, revision: 1, draft: incomplete });
    expect((await publice()).program).toBeNull();
  });

  it('refuză câmpuri neacceptate, date imposibile, dimensiuni incorecte și linkuri în câmpul video', async () => {
    const withDay = (day: unknown) => ({
      ...program, weeks: [{ title: '', days: [day, ...program.weeks[0].days.slice(1)] }],
    });
    for (const invalid of [
      null,
      { ...program, sourceStart: '2026-02-29' },
      { ...program, sourceStart: '0000-01-01' },
      { ...program, title: '\u00a0\t' },
      { ...program, title: 'a'.repeat(121) },
      { ...program, weeks: [{ title: '', days: [] }] },
      { ...program, privateNotes: 'draft only' },
      withDay({ ...rest, blocks: training.blocks }),
      withDay({ ...training, title: '' }),
      withDay({ ...training, blocks: [{ ...training.blocks[0], text: '\n\t' }] }),
      withDay({ ...training, blocks: [{ ...training.blocks[0], videos: ['https://youtu.be/dQw4w9WgXcQ'] }] }),
    ]) {
      await expect(scrie(0, invalid, 'draft')).rejects.toThrow('program_invalid');
    }
    expect(await citeste()).toEqual(empty);
  });

  it('refuză accesul direct la tabel, inclusiv după publicare', async () => {
    await scrie(0, program, 'publish');
    for (const role of ['anon', 'authenticated', 'service_role'] as const) {
      await caRol(db, role, async () => {
        await expect(db.query('select * from runlift.online_program')).rejects.toThrow('permission denied');
      });
    }
    expect((await publice()).program).toEqual(program);
  });
});

const portal = (action: string, data = {}) => caRol(db, 'authenticated', async () =>
  (await db.query<{result: Record<string, unknown>}>('select runlift.member_portal($1,$2) as result',
    [action, JSON.stringify(data)])).rows[0].result);
const access = (action: string) => caRol(db, 'anon', () =>
  db.query('select runlift.admin_accounts($1,$2,$3)', [ADMIN_TOKEN,ion,action]));

describe('Conturi Run + Lift', () => {
  it('separă instalarea privată de activare pe schema veche a aplicației vecine', async () => {
    const legacy = await porneste({aplicaMigrari:false});
    try {
      const sql = readFileSync('supabase/sql/supabase-migration-member-accounts.sql','utf8');
      await legacy.exec(sql);
      const activation = readFileSync('supabase/sql/supabase-migration-member-activation.sql','utf8');
      await expect(legacy.exec(activation)).rejects.toThrow('member_accounts_require_private_gym_tables');
      await legacy.exec('rollback');
      const result = await legacy.query(`select to_regclass('runlift.member_accounts') as accounts,
        has_table_privilege('authenticated','public.payments','SELECT') as legacy_grant`);
      expect(result.rows[0]).toEqual({accounts:'runlift.member_accounts',legacy_grant:true});
      for (const role of ['anon','authenticated']) {
        await expect(caRol(legacy,role,()=>legacy.query('select runlift.public_online_program()'))).rejects.toThrow('permission denied');
      }
      for (const role of ['anon','authenticated']) {
        await expect(caRol(legacy,role,()=>legacy.query("select runlift.member_portal('read')"))).rejects.toThrow('permission denied');
        await expect(caRol(legacy,role,()=>legacy.query('select runlift.admin_accounts(null)'))).rejects.toThrow('permission denied');
      }
    } finally { await legacy.close(); }
  }, 60_000);
  it('refuză accesul anonim, neverificat și scrierea directă', async () => {
    for (const table of ['public.members','public.payments','runlift.member_workouts']) {
      for (const role of ['anon','authenticated']) {
        const permission = await db.query<{ok:boolean}>(`select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as ok`,[role,table]);
        expect(permission.rows[0].ok).toBe(false);
      }
    }
    await expect(caRol(db,'anon', () => db.query("select runlift.member_portal('read')"))).rejects.toThrow('permission denied');
    await expect(db.query('select runlift.public_online_program()')).rejects.toThrow('does not exist');
    await expect(caRol(db,'authenticated', () => db.query('select * from runlift.member_accounts'))).rejects.toThrow('permission denied');
    await db.exec("insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000003','test@example.com') on conflict do nothing");
    await identify('00000000-0000-4000-8000-000000000003');
    await expect(portal('read')).rejects.toThrow('verification_required');
  });
  it('înscrierile și cererea nu oferă acces. Grupul include programul din parc, online e separat', async () => {
    await scrie(0,program,'publish');
    await db.exec(`insert into public.training_sessions(session_date) values (runlift.sala_azi()+1);
      insert into runlift.registrations(nume,telefon,email,acord) values('Ion Exemplu','069123456','Ion@example.com',true)`);
    expect((await portal('read')).events).toEqual([]);
    await identify(ion);
    const profile = {first_name:'Ion',last_name:'Exemplu',user_id:ana,online:true,group_status:'approved'};
    expect(await portal('apply',profile)).toMatchObject({user_id:ion, group_status:'pending',online:false,
      events:[{edition:7,status:'registered',current:true}],schedule:[],schedule_access:false});
    await access('decline');
    expect((await portal('read')).group_status).toBe('declined');
    await portal('apply',profile);
    await access('approve');
    expect(await portal('read')).toMatchObject({group_status:'approved',schedule_access:true,
      schedule:[{starts_at:'06:30:00'}],online:false});
    await access('enable');
    expect(await portal('program')).toMatchObject({online:true,program,group_status:'approved'});
    await access('revoke');
    expect(await portal('program')).toMatchObject({online:true,program,schedule:[],schedule_access:false,group_status:'none'});
  });
  it('online se poate cere din profil; adminul aprobă sau respinge, iar sportivul primește email', async () => {
    await identify(ion);
    await expect(portal('request_online')).rejects.toThrow('name_required');
    await portal('profile',{first_name:'Ion',last_name:'Exemplu'});
    expect(await portal('request_online')).toMatchObject({online:false,online_request:'pending'});
    const pending = (await caRol(db,'anon',()=>db.query<{r:{user_id:string;online_request:string}[]}>(
      'select runlift.admin_accounts($1) r',[ADMIN_TOKEN]))).rows[0].r;
    expect(pending[0]).toMatchObject({user_id:ion,online_request:'pending'});
    await access('decline_online');
    expect(await portal('read')).toMatchObject({online:false,online_request:'declined'});
    await expect(access('decline_online')).rejects.toThrow('account_changed');
    await portal('request_online');
    await access('enable');
    expect(await portal('read')).toMatchObject({online:true,online_request:'none'});
    expect(await portal('request_online')).toMatchObject({online:true,online_request:'none'});
    await access('disable');
    const mails = (await apeluriEdge(db)).map(a => a.body as Record<string,string>).filter(b => b.mode === 'access');
    expect(mails.map(m => m.action)).toEqual(['decline_online','enable','disable']);
    expect(mails[0]).toEqual({mode:'access',email:'ion@example.com',prenume:'Ion',action:'decline_online'});
  });
  it('fiecare decizie trimite emailul ei, iar fiecare acțiune are un text în send-email', async () => {
    await identify(ion);
    await portal('profile',{first_name:'Ion',last_name:'Exemplu'});
    await portal('apply',{first_name:'Ion',last_name:'Exemplu'});
    for (const action of ['decline']) await access(action);
    await portal('apply',{first_name:'Ion',last_name:'Exemplu'});
    for (const action of ['approve','revoke','disable_events','enable_events']) await access(action);
    const sent = (await apeluriEdge(db)).map(a => a.body as Record<string,string>).filter(b => b.mode === 'access');
    expect(sent.map(m => m.action)).toEqual(['decline','approve','revoke','disable_events','enable_events']);
    for (const old of ['show_schedule','hide_schedule']) await expect(access(old)).rejects.toThrow('action_invalid');
    const sql = readFileSync('supabase/sql/supabase-migration-access-paths.sql','utf8');
    const actions = /if p_action in \(([^)]*)\) then\s+update runlift\.member_accounts set\s+group_status/.exec(sql)![1]
      .match(/'([a-z_]+)'/g)!.map(a => a.slice(1,-1)).sort();
    const edge = readFileSync('supabase/functions/send-email/moduri/access.ts','utf8');
    const messages = /const ACCESS_MESSAGES[^=]*= \{([\s\S]*?)\n\};/.exec(edge)![1].match(/^\s+([a-z_]+):/gm)!.map(k => k.trim().slice(0,-1)).sort();
    expect(messages).toEqual(actions);
  });
  it('unirea grupului nu aprobă cererile, salvează starea veche și se poate anula', async () => {
    const rows = [['00000000-0000-4000-8000-0000000000a1','approved',false],['00000000-0000-4000-8000-0000000000a2','none',true],
      ['00000000-0000-4000-8000-0000000000a3','pending',true],['00000000-0000-4000-8000-0000000000a4','declined',true],
      ['00000000-0000-4000-8000-0000000000a5','none',false]] as const;
    for (const [id,group,schedule] of rows) await db.query(
      `insert into runlift.member_accounts(user_id,member_email,group_status,schedule_access) values($1,$2,$3,$4)`,
      [id,id.slice(-2)+'@example.com',group,schedule]);
    await db.exec('drop table if exists runlift.member_access_backup_20261219');
    await db.exec(readFileSync('supabase/sql/supabase-migration-access-paths.sql','utf8'));
    await db.exec(readFileSync('supabase/sql/supabase-migration-access-paths.sql','utf8'));
    const state = async () => (await db.query<{user_id:string;group_status:string;schedule_access:boolean}>(
      `select user_id,group_status,schedule_access from runlift.member_accounts where user_id::text like '%00a_' order by 1`)).rows
      .map(r => [r.group_status, r.schedule_access]);
    expect(await state()).toEqual([['approved',true],['approved',true],['pending',true],['declined',true],['none',false]]);
    expect((await db.query("select count(*)::int n from runlift.member_access_backup_20261219 where user_id::text like '%00a_'")).rows[0]).toEqual({n:5});
    await expect(caRol(db,'anon',()=>db.query('select * from runlift.member_access_backup_20261219'))).rejects.toThrow('permission denied');
    const rollback = /```sql\n(update runlift\.member_accounts m set group_status=b\.group_status[\s\S]*?)```/.exec(readFileSync('MIGRATIONS.md','utf8'))![1];
    await db.exec(rollback);
    expect(await state()).toEqual(rows.map(([,group,schedule]) => [group,schedule]));
  });
  it('evenimentele sînt active implicit, se pot opri și păstrează toate edițiile', async () => {
    await db.exec(`insert into runlift.registrations(nume,telefon,email,acord) values('Ion Exemplu','069123456','ion@example.com',true);
      select set_config('runlift.guard_bypass','1',false);
      insert into runlift.registrations(nume,telefon,email,acord,editie) values('Ion Exemplu','069123457','ion@example.com',true,5);
      select set_config('runlift.guard_bypass','',false);`);
    await identify(ion);
    expect(await portal('read')).toMatchObject({events_access:true,event_visible:true,registration_open:true});
    expect((await portal('read')).events).toHaveLength(2);
    await access('disable_events');
    expect(await portal('read')).toMatchObject({events_access:false,event_visible:false,registration_open:false,events:[]});
    await expect(access('disable_events')).rejects.toThrow('account_changed');
    await access('enable_events');
    expect((await portal('read')).event_visible).toBe(true);
  });
  it('izolează jurnalele, verifică ziua publicată și oprește scrierea după retragerea accesului', async () => {
    await scrie(0,program,'publish');
    const {program_key} = await portal('program');
    const log = {program_key,day_index:0,done:true,effort:'4',note:'Privat'};
    await portal('log',log);
    await expect(portal('log',{...log,day_index:2})).rejects.toThrow('training_required');
    await expect(portal('log',{...log,program_key:'old'})).rejects.toThrow('program_changed');
    await identify(ion);
    await portal('read');
    await access('enable');
    expect((await portal('read')).history).toEqual([]);
    await portal('start',{program_key,date:'2026-09-07'});
    await portal('log',{...log,note:'Bine'});
    expect(await portal('program')).toMatchObject({starts_on:'2026-09-07',history:[{note:'Bine'}]});
    await access('disable');
    await expect(portal('log',log)).rejects.toThrow('online_required');
    expect(await portal('program')).toMatchObject({program:null,history:[]});
    await identify(ana);
    expect((await portal('read')).history).toMatchObject([{note:'Privat'}]);
  });
});
