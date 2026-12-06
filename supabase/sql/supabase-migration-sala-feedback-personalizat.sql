-- Optional text for private feedback invitations. Apply before enabling the admin UI.
begin;

alter table runlift.telegram_feedback_invites add column if not exists message text
  check (message is null or (member_id is not null and char_length(message) between 1 and 600));

-- Older PostgREST and SQL callers can omit the optional arguments.
drop function if exists runlift.admin_sala_feedback_invite(uuid, uuid, uuid);
create or replace function runlift.admin_sala_feedback_invite(
  p_token uuid, p_request uuid, p_member_id uuid, p_message text default null,
  p_expected_telegram_user_id bigint default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_existing_member_id uuid;
  v_existing_telegram_id bigint;
  v_existing_message text;
  v_telegram_user_id bigint;
  v_recipient text := 'Grupul din parc';
  -- Match JavaScript trim(), including non-breaking space from pasted text.
  v_message text := nullif(btrim(p_message,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'), '');
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_request is null then raise exception 'invite_request_required'; end if;
  if p_member_id is null and (v_message is not null or p_expected_telegram_user_id is not null) then
    raise exception 'invite_message_requires_member';
  end if;
  if char_length(v_message) > 600 then raise exception 'invite_message_too_long'; end if;
  if v_message is not null and p_expected_telegram_user_id is null then raise exception 'invite_recipient_required'; end if;

  perform pg_advisory_xact_lock(hashtextextended('telegram-feedback-invite/' || p_request::text, 0));
  select member_id, telegram_user_id, message into v_existing_member_id, v_existing_telegram_id, v_existing_message
  from runlift.telegram_feedback_invites
  where id = p_request;

  if found then
    if v_existing_member_id is distinct from p_member_id or v_existing_message is distinct from v_message
      or (p_expected_telegram_user_id is not null and v_existing_telegram_id is distinct from p_expected_telegram_user_id) then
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
    if p_expected_telegram_user_id is not null and v_telegram_user_id is distinct from p_expected_telegram_user_id then
      raise exception 'invite_recipient_changed';
    end if;
  end if;

  insert into runlift.telegram_feedback_invites (id, member_id, telegram_user_id, recipient, message)
  values (p_request, p_member_id, v_telegram_user_id, v_recipient, v_message);
  return p_request;
end;
$$;

-- Older bot versions can keep delivering standard invitations during deployment.
drop function if exists public.claim_telegram_feedback_invite();
create or replace function public.claim_telegram_feedback_invite(p_include_custom boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_invite runlift.telegram_feedback_invites;
  v_failure text;
begin
  loop
    select * into v_invite
    from runlift.telegram_feedback_invites
    where (status = 'pending' or (status = 'sending' and deadline_at <= clock_timestamp()))
      and (message is null or p_include_custom is true)
    order by created_at, id
    limit 1
    for update skip locked;
    if not found then return null; end if;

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

    return jsonb_build_object('id', v_invite.id, 'member_id', v_invite.member_id,
      'telegram_user_id', v_invite.telegram_user_id) || case when v_invite.message is null then '{}'::jsonb
        else jsonb_build_object('message', v_invite.message) end;
  end loop;
end;
$$;

revoke all on function runlift.admin_sala_feedback_invite(uuid, uuid, uuid, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_feedback_invite(uuid, uuid, uuid, text, bigint)
  to anon, authenticated, service_role;

revoke all on function public.claim_telegram_feedback_invite(boolean) from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_feedback_invite(boolean) to service_role;

commit;
