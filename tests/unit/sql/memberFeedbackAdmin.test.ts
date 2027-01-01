import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

const MEMBER_ID = '3ce09928-1224-4e75-9284-aebbde9b7bc2';
const GROUP_REQUEST = '6a393499-7fc7-4210-a570-17f5016ccee3';
const PRIVATE_REQUEST = 'e22696d0-25cc-4abb-890b-06c8c0e7d840';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
beforeEach(async () => { await reseteaza(db); });
afterAll(async () => { await db?.close(); });

const invite = (request: string, member: string | null = null, message?: string, telegramId: number | null = 70123) => caRol(db, 'anon', async () => {
  const { rows } = await db.query<{ id: string }>(
    message === undefined ? 'select runlift.admin_sala_feedback_invite($1, $2, $3) as id'
      : 'select runlift.admin_sala_feedback_invite($1, $2, $3, $4, $5) as id',
    message === undefined ? [ADMIN_TOKEN, request, member] : [ADMIN_TOKEN, request, member, message, telegramId],
  );
  return rows[0].id;
});

const dashboard = (days = 30) => caRol(db, 'anon', async () => {
  const { rows } = await db.query<{ dashboard: Record<string, unknown> }>(
    'select runlift.admin_sala_feedback_dashboard($1, $2) as dashboard', [ADMIN_TOKEN, days],
  );
  return rows[0].dashboard;
});

const claim = () => caRol(db, 'service_role', async () => {
  const { rows } = await db.query<{ invite: unknown }>('select public.claim_telegram_feedback_invite() as invite');
  return rows[0].invite;
});

const finish = (id: string, status: string, result: string) => caRol(db, 'service_role', () =>
  db.query('select public.finish_telegram_feedback_invite($1, $2, $3)', [id, status, result]),
);

const seedMember = (status = 'paused', enabled = true) => db.query(
  'insert into public.members (id, full_name, status, telegram_user_id, bot_dm_enabled) values ($1, $2, $3, $4, $5)',
  [MEMBER_ID, 'Ana Test', status, 70123, enabled],
);

describe('Organizer Telegram feedback', () => {
  it('uses inclusive Chișinău dates, survey-ordered counts, and anonymous comments', async () => {
    const { rows: [dates] } = await db.query<{ today: string; start30: string; start90: string }>(`
      select today::text, (today - 29)::text as start30, (today - 89)::text as start90
      from (select (now() at time zone 'Europe/Chisinau')::date as today) dates
    `);
    await db.exec(`
      select set_config('TimeZone', case
        when (now() at time zone 'Etc/GMT+12')::date <> runlift.sala_azi() then 'Etc/GMT+12'
        else 'Pacific/Kiritimati'
      end, false);
    `);
    try {
      await db.query(`
        insert into public.telegram_feedback (id, feeling, topics, comment, submitted_on)
        values
          (gen_random_uuid(), 1, array['run','social'], null, $1::date - 1),
          (gen_random_uuid(), 2, array['strength','other'], 'Mai devreme', $1::date - 29),
          (gen_random_uuid(), 3, array['technique','technique'], 'Tehnică la început', $1::date),
          (gen_random_uuid(), 4, array['beginners'], 'Pentru începători', $1::date - 89),
          (gen_random_uuid(), 1, array['run'], 'Prea vechi', $1::date - 90),
          (gen_random_uuid(), 1, array['run'], 'Din viitor', $1::date + 1)
      `, [dates.today]);
      const recentComments = [
        { comment: 'Tehnică la început', submitted_on: dates.today },
        { comment: 'Mai devreme', submitted_on: dates.start30 },
      ];
      expect(await dashboard(30)).toEqual({
        total: 3, feelings: [1, 1, 1, 0], topics: [1, 1, 1, 0, 1, 1],
        comment_count: 2, comments: recentComments, invites: [],
        from_date: dates.start30, through_date: dates.today,
      });
      expect(await dashboard(90)).toEqual({
        total: 4, feelings: [1, 1, 1, 1], topics: [1, 1, 1, 1, 1, 1],
        comment_count: 3, comments: [...recentComments, { comment: 'Pentru începători', submitted_on: dates.start90 }],
        invites: [], from_date: dates.start90, through_date: dates.today,
      });
      await expect(dashboard(31)).rejects.toThrow(/feedback_period_invalid/);
    } finally {
      await db.exec('reset TimeZone');
    }
  });

  it('finds the named profile only by the roster member’s linked account', async () => {
    await seedMember();
    await db.exec(`
      select public.telegram_save_member_profile(70123, 'Ani', null, null, false, '5 km');
      select public.telegram_save_member_profile(70124, 'Unmatched', null, null, false, 'Alt obiectiv');
    `);
    const readProfile = () => caRol(db, 'authenticated', async () => {
      const { rows } = await db.query<{ profile: unknown }>(
        'select runlift.admin_sala_feedback_profile($1, $2) as profile', [ADMIN_TOKEN, MEMBER_ID],
      );
      return rows[0].profile;
    });
    expect(await readProfile()).toEqual({ display_name: 'Ani', training_goal: '5 km' });
    await db.query('update public.members set telegram_user_id = null where id = $1', [MEMBER_ID]);
    expect(await readProfile()).toBeNull();
  });

  it('requires a live organizer token and reserves worker RPCs for the service role', async () => {
    for (const role of ['anon', 'authenticated']) {
      await caRol(db, role, async () => {
        await expect(db.query('select runlift.admin_sala_feedback_dashboard(null, 30)'))
          .rejects.toThrow(/invalid_token/);
        await expect(db.query('select runlift.admin_sala_feedback_profile(null, $1)', [MEMBER_ID]))
          .rejects.toThrow(/invalid_token/);
        await expect(db.query('select runlift.admin_sala_feedback_invite(null, $1, null)', [GROUP_REQUEST]))
          .rejects.toThrow(/invalid_token/);
        await expect(db.query('select public.claim_telegram_feedback_invite()')).rejects.toThrow(/permission denied/);
        await expect(db.query("select public.finish_telegram_feedback_invite($1, 'sent', 'telegram_accepted')", [GROUP_REQUEST]))
          .rejects.toThrow(/permission denied/);
      });
    }
    await expect(caRol(db, 'service_role', () => db.query('select * from runlift.telegram_feedback_invites')))
      .rejects.toThrow(/permission denied/);
  });

  it('keeps the confirmed recipient and returns the original UUID for repeated requests', async () => {
    await seedMember();
    expect(await invite(GROUP_REQUEST)).toBe(GROUP_REQUEST);
    expect(await invite(GROUP_REQUEST)).toBe(GROUP_REQUEST);
    await expect(invite(GROUP_REQUEST, MEMBER_ID)).rejects.toThrow(/invite_request_conflict/);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID)).toBe(PRIVATE_REQUEST);
    await db.query("update public.members set full_name = 'Alt nume' where id = $1", [MEMBER_ID]);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID)).toBe(PRIVATE_REQUEST);
    expect(await claim()).toEqual({ id: GROUP_REQUEST, member_id: null, telegram_user_id: null });
    await finish(GROUP_REQUEST, 'sent', 'telegram_accepted');
    await finish(GROUP_REQUEST, 'failed', 'telegram_rejected');
    expect(await claim()).toEqual({ id: PRIVATE_REQUEST, member_id: MEMBER_ID, telegram_user_id: 70123 });
    expect(await claim()).toBeNull();
    expect((await dashboard()).invites).toEqual([
      { id: PRIVATE_REQUEST, member_id: MEMBER_ID, recipient: 'Ana Test', status: 'sending', result: null, created_at: expect.any(String) },
      { id: GROUP_REQUEST, member_id: null, recipient: 'Grupul din parc', status: 'sent', result: 'telegram_accepted', created_at: expect.any(String) },
    ]);
  });

  it('binds a private request ID to the trimmed message and limits custom claims to the updated worker', async () => {
    await seedMember();
    const message = 'Salut, Ana!\nCe ți-a plăcut joi?';
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID, ' \n' + message + '\u00a0\t')).toBe(PRIVATE_REQUEST);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID, message)).toBe(PRIVATE_REQUEST);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID, 'Alt mesaj')).rejects.toThrow(/invite_request_conflict/);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID)).rejects.toThrow(/invite_request_conflict/);
    await expect(invite(GROUP_REQUEST, null, message)).rejects.toThrow(/invite_message_requires_member/);
    await expect(invite(GROUP_REQUEST, MEMBER_ID, '😀'.repeat(601))).rejects.toThrow(/invite_message_too_long/);
    expect(await invite(GROUP_REQUEST, null, '\n\t \u00a0', null)).toBe(GROUP_REQUEST);
    expect(await invite(GROUP_REQUEST)).toBe(GROUP_REQUEST);
    expect(await claim()).toEqual({ id: GROUP_REQUEST, member_id: null, telegram_user_id: null });
    expect(await claim()).toBeNull();
    const personal = await caRol(db, 'service_role', () => db.query<{ invite: unknown }>(
      'select public.claim_telegram_feedback_invite(true) as invite',
    ));
    expect(personal.rows[0].invite).toEqual({ id: PRIVATE_REQUEST, member_id: MEMBER_ID, telegram_user_id: 70123, message });
    expect(JSON.stringify(await dashboard())).not.toContain('Salut, Ana!');
  });

  it('requires the Telegram account from the preview and prevents relinking from changing the recipient', async () => {
    await seedMember();
    const message = 'Salut, Ana!';
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID, message, null)).rejects.toThrow(/invite_recipient_required/);
    await db.query('update public.members set telegram_user_id = 70124 where id = $1', [MEMBER_ID]);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID, message)).rejects.toThrow(/invite_recipient_changed/);
    expect((await dashboard()).invites).toEqual([]);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID, message, 70124)).toBe(PRIVATE_REQUEST);
    await db.query('update public.members set telegram_user_id = 70125 where id = $1', [MEMBER_ID]);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID, message, 70124)).toBe(PRIVATE_REQUEST);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID, message, 70125)).rejects.toThrow(/invite_request_conflict/);
    await caRol(db, 'service_role', async () => {
      const { rows } = await db.query<{ invite: unknown }>('select public.claim_telegram_feedback_invite(true) as invite');
      expect(rows[0].invite).toBeNull();
    });
    expect((await dashboard()).invites).toMatchObject([{ id: PRIVATE_REQUEST, status: 'failed', result: 'member_unavailable' }]);
  });

  it('rejects ineligible recipients at enqueue and refuses an account changed since confirmation', async () => {
    await seedMember('cancelled');
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID)).rejects.toThrow(/invite_recipient_ineligible/);
    await db.query("update public.members set status = 'active', bot_dm_enabled = false where id = $1", [MEMBER_ID]);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID)).rejects.toThrow(/invite_recipient_ineligible/);
    await db.query('update public.members set bot_dm_enabled = true, telegram_user_id = null where id = $1', [MEMBER_ID]);
    await expect(invite(PRIVATE_REQUEST, MEMBER_ID)).rejects.toThrow(/invite_recipient_ineligible/);
    await db.query('update public.members set telegram_user_id = 70123 where id = $1', [MEMBER_ID]);
    await invite(PRIVATE_REQUEST, MEMBER_ID);
    await db.query('update public.members set telegram_user_id = 70124 where id = $1', [MEMBER_ID]);
    expect(await invite(PRIVATE_REQUEST, MEMBER_ID)).toBe(PRIVATE_REQUEST);
    expect(await claim()).toBeNull();
    expect((await dashboard()).invites).toMatchObject([
      { id: PRIVATE_REQUEST, recipient: 'Ana Test', status: 'failed', result: 'member_unavailable' },
    ]);
  });

  it('expires stale requests and exposes interrupted sends without making them claimable', async () => {
    await seedMember();
    await invite(GROUP_REQUEST);
    expect(await claim()).toMatchObject({ id: GROUP_REQUEST });
    await invite(PRIVATE_REQUEST, MEMBER_ID);
    await db.exec("update runlift.telegram_feedback_invites set deadline_at = now() - interval '1 minute'");
    expect((await dashboard()).invites).toMatchObject([
      { id: PRIVATE_REQUEST, status: 'failed', result: 'expired' },
      { id: GROUP_REQUEST, status: 'unconfirmed', result: 'delivery_unconfirmed' },
    ]);
    await finish(GROUP_REQUEST, 'sent', 'telegram_accepted');
    expect(await claim()).toBeNull();
    expect(await invite(GROUP_REQUEST)).toBe(GROUP_REQUEST);
    expect(await claim()).toBeNull();
    expect((await dashboard()).invites).toMatchObject([
      { id: PRIVATE_REQUEST, status: 'failed', result: 'expired' },
      { id: GROUP_REQUEST, status: 'unconfirmed', result: 'delivery_unconfirmed' },
    ]);
  });
});
