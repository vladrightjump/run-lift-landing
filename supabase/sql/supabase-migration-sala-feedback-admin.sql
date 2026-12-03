begin;

do $$
begin
  if to_regclass('public.telegram_feedback') is null
     or to_regclass('public.telegram_member_profiles') is null then
    raise exception 'Apply supabase-migration-sala-feedback.sql before this migration';
  end if;
end;
$$;

create index if not exists telegram_feedback_submitted_on_idx
  on public.telegram_feedback (submitted_on);

create table if not exists runlift.telegram_feedback_invites (
  id uuid primary key,
  -- Keep the confirmed target and label even if the roster entry is changed or removed.
  member_id uuid,
  telegram_user_id bigint,
  recipient text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'unconfirmed')),
  result text,
  created_at timestamptz not null default now(),
  deadline_at timestamptz not null default (now() + interval '30 minutes'),
  check ((member_id is null) = (telegram_user_id is null))
);

alter table runlift.telegram_feedback_invites enable row level security;
revoke all on table runlift.telegram_feedback_invites from public, anon, authenticated, service_role;

create index if not exists telegram_feedback_invites_created_idx
  on runlift.telegram_feedback_invites (created_at, id);
create index if not exists telegram_feedback_invites_open_idx
  on runlift.telegram_feedback_invites (created_at, id) where status in ('pending', 'sending');

create or replace function runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_through date := runlift.sala_azi();
  v_from date;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_days is null or p_days not in (30, 90) then raise exception 'feedback_period_invalid'; end if;
  v_from := v_through - (p_days - 1);

  return (
    with feedback as (
      select id, feeling, topics, comment, submitted_on
      from public.telegram_feedback
      where submitted_on between v_from and v_through
    ), counts as (
      select
        count(*) as total,
        jsonb_build_array(
          count(*) filter (where feeling = 1),
          count(*) filter (where feeling = 2),
          count(*) filter (where feeling = 3),
          count(*) filter (where feeling = 4)
        ) as feelings,
        -- Match the survey order used by the Telegram bot.
        jsonb_build_array(
          count(*) filter (where 'run' = any(topics)),
          count(*) filter (where 'strength' = any(topics)),
          count(*) filter (where 'technique' = any(topics)),
          count(*) filter (where 'beginners' = any(topics)),
          count(*) filter (where 'social' = any(topics)),
          count(*) filter (where 'other' = any(topics))
        ) as topics,
        count(comment) as comment_count
      from feedback
    ), recent_comments as (
      select comment, submitted_on, id
      from feedback
      where comment is not null
      order by submitted_on desc, id desc
      limit 12
    ), recent_invites as (
      select id, member_id, recipient, status, result, created_at, deadline_at <= now() as expired
      from runlift.telegram_feedback_invites
      order by created_at desc, id desc
      limit 30
    )
    select jsonb_build_object(
      'total', counts.total,
      'feelings', counts.feelings,
      'topics', counts.topics,
      'comment_count', counts.comment_count,
      'comments', coalesce((
        select jsonb_agg(jsonb_build_object('comment', comment, 'submitted_on', submitted_on)
          order by submitted_on desc, id desc)
        from recent_comments
      ), '[]'::jsonb),
      'invites', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', id, 'member_id', member_id, 'recipient', recipient, 'created_at', created_at,
          'status', case
            when expired and status = 'pending' then 'failed'
            when expired and status = 'sending' then 'unconfirmed'
            else status
          end,
          'result', case
            when expired and status = 'pending' then 'expired'
            when expired and status = 'sending' then 'delivery_unconfirmed'
            else result
          end
        ) order by created_at desc, id desc)
        from recent_invites
      ), '[]'::jsonb),
      'from_date', v_from,
      'through_date', v_through
    )
    from counts
  );
end;
$$;

create or replace function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return (
    select jsonb_build_object('display_name', p.display_name, 'training_goal', p.training_goal)
    from public.members m
    join public.telegram_member_profiles p on p.telegram_user_id = m.telegram_user_id
    where m.id = p_member_id
  );
end;
$$;

create or replace function runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_existing_member_id uuid;
  v_telegram_user_id bigint;
  v_recipient text := 'Grupul din parc';
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_request is null then raise exception 'invite_request_required'; end if;

  -- Serialize repeats so the first confirmation decides the target and later eligibility changes
  -- cannot cause a retry to lose the original invitation.
  perform pg_advisory_xact_lock(hashtextextended('telegram-feedback-invite/' || p_request::text, 0));
  select member_id into v_existing_member_id
  from runlift.telegram_feedback_invites
  where id = p_request;

  if found then
    if v_existing_member_id is distinct from p_member_id then
      raise exception 'invite_request_conflict';
    end if;
    return p_request;
  end if;

  if p_member_id is not null then
    select telegram_user_id, full_name into v_telegram_user_id, v_recipient
    from public.members
    where id = p_member_id and status in ('active', 'paused') and bot_dm_enabled and telegram_user_id is not null
    for share;
    if not found then raise exception 'invite_recipient_ineligible'; end if;
  end if;

  insert into runlift.telegram_feedback_invites (id, member_id, telegram_user_id, recipient)
  values (p_request, p_member_id, v_telegram_user_id, v_recipient);
  return p_request;
end;
$$;

create or replace function public.claim_telegram_feedback_invite()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_invite runlift.telegram_feedback_invites;
  v_failure text;
begin
  loop
    select * into v_invite
    from runlift.telegram_feedback_invites
    where status = 'pending' or (status = 'sending' and deadline_at <= clock_timestamp())
    order by created_at, id
    limit 1
    for update skip locked;
    if not found then return null; end if;

    -- A previous worker may have sent the message after claiming it, so its invitation is terminal.
    if v_invite.status = 'sending' then
      update runlift.telegram_feedback_invites
      set status = 'unconfirmed', result = 'delivery_unconfirmed'
      where id = v_invite.id;
      continue;
    end if;

    v_failure := null;
    if v_invite.member_id is not null then
      perform 1 from public.members
      where id = v_invite.member_id and status in ('active', 'paused')
        and bot_dm_enabled and telegram_user_id = v_invite.telegram_user_id
      for share;
      if not found then v_failure := 'member_unavailable'; end if;
    end if;
    if v_invite.deadline_at <= clock_timestamp() then v_failure := 'expired'; end if;

    if v_failure is not null then
      update runlift.telegram_feedback_invites
      set status = 'failed', result = v_failure
      where id = v_invite.id;
      continue;
    end if;

    update runlift.telegram_feedback_invites
    set status = 'sending', deadline_at = clock_timestamp() + interval '5 minutes'
    where id = v_invite.id;

    return jsonb_build_object(
      'id', v_invite.id, 'member_id', v_invite.member_id, 'telegram_user_id', v_invite.telegram_user_id
    );
  end loop;
end;
$$;

create or replace function public.finish_telegram_feedback_invite(p_id uuid, p_status text, p_result text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_finished_at timestamptz := clock_timestamp();
begin
  if p_status is null or p_status not in ('sent', 'failed', 'unconfirmed') then
    raise exception 'invite_status_invalid';
  end if;

  update runlift.telegram_feedback_invites
  set status = case when deadline_at <= v_finished_at then 'unconfirmed' else p_status end,
      result = case when deadline_at <= v_finished_at then 'delivery_unconfirmed' else p_result end
  where id = p_id and status = 'sending';
end;
$$;

revoke all on function runlift.admin_sala_feedback_dashboard(uuid, integer),
  runlift.admin_sala_feedback_profile(uuid, uuid),
  runlift.admin_sala_feedback_invite(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_feedback_dashboard(uuid, integer),
  runlift.admin_sala_feedback_profile(uuid, uuid),
  runlift.admin_sala_feedback_invite(uuid, uuid, uuid)
  to anon, authenticated, service_role;

revoke all on function public.claim_telegram_feedback_invite(),
  public.finish_telegram_feedback_invite(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_feedback_invite(),
  public.finish_telegram_feedback_invite(uuid, text, text) to service_role;

commit;
