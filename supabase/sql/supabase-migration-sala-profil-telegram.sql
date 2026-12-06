-- Apply before deploying the bot and admin that use the expanded Telegram profile.
begin;

alter table public.telegram_member_profiles add column if not exists full_name text
  check (char_length(btrim(full_name)) between 2 and 80);
alter table public.telegram_birthday_preferences add column if not exists birth_date date
  check (birth_date is null or (day is not null and month is not null
    and day = extract(day from birth_date) and month = extract(month from birth_date)));

create table if not exists public.telegram_profile_welcomes (
  telegram_user_id bigint primary key,
  claimed_at timestamptz not null default now()
);
alter table public.telegram_profile_welcomes enable row level security;
revoke all on public.telegram_profile_welcomes from public, anon, authenticated, service_role;

create or replace function public.claim_telegram_profile_welcome(p_user_id bigint, p_chat_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.telegram_profile_welcomes (telegram_user_id)
  select g.telegram_user_id from public.telegram_group_memberships g
  where g.telegram_user_id = p_user_id and g.chat_id = p_chat_id and g.state = 'in_group'
    and not exists (select 1 from public.telegram_member_profiles p where p.telegram_user_id = p_user_id)
  on conflict (telegram_user_id) do nothing;
  return found;
end;
$$;

create or replace function public.release_telegram_profile_welcome(p_user_id bigint)
returns void language sql security definer set search_path = '' as $$
  delete from public.telegram_profile_welcomes where telegram_user_id = p_user_id;
$$;

-- Keep existing birthday correction and erasure paths authoritative.
create or replace function public.telegram_clear_obsolete_birth_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.birth_date is not distinct from old.birth_date
    and (new.day, new.month) is distinct from (old.day, old.month) then
    new.birth_date := null;
  end if;
  return new;
end;
$$;

drop trigger if exists telegram_clear_obsolete_birth_date on public.telegram_birthday_preferences;
create trigger telegram_clear_obsolete_birth_date before update on public.telegram_birthday_preferences
  for each row execute function public.telegram_clear_obsolete_birth_date();

create or replace function public.telegram_read_onboarding_profile(p_user_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('display_name', coalesce(p.full_name, m.full_name, p.display_name),
    'training_goal', p.training_goal, 'birth_date', birthday.birth_date, 'birth_revision', coalesce(birthday.revision, 0))
  from (select p_user_id as telegram_user_id) subject
  left join public.telegram_member_profiles p using (telegram_user_id)
  left join public.members m using (telegram_user_id)
  left join public.telegram_birthday_preferences birthday using (telegram_user_id);
$$;

create or replace function public.telegram_save_onboarding_profile(
  p_user_id bigint, p_name text, p_goal text, p_birth_date date,
  p_change_birthday boolean default true, p_expected_birthday_revision bigint default null
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_birthday public.telegram_birthday_preferences;
begin
  if p_birth_date < date '1900-01-01' or p_birth_date > (now() at time zone 'Europe/Chisinau')::date then
    raise exception 'birthday_invalid';
  end if;

  if p_change_birthday then
    insert into public.telegram_birthday_preferences (telegram_user_id) values (p_user_id)
      on conflict (telegram_user_id) do nothing;
    select * into v_birthday from public.telegram_birthday_preferences where telegram_user_id = p_user_id for update;
    if p_expected_birthday_revision is not null and v_birthday.revision <> p_expected_birthday_revision then
      raise exception 'birthday_profile_changed';
    end if;
    -- A chosen date supplies the calendar day. Existing consent stays in place.
    if v_birthday.birth_date is distinct from p_birth_date then
      update public.telegram_birthday_preferences set
        day = extract(day from p_birth_date)::integer, month = extract(month from p_birth_date)::integer,
        source = case when p_birth_date is not null then 'manual' end, birth_date = p_birth_date,
        enabled = p_birth_date is not null and v_birthday.enabled,
        import_blocked = p_birth_date is null, revision = v_birthday.revision + 1
      where telegram_user_id = p_user_id;
    end if;
  end if;

  insert into public.telegram_member_profiles (telegram_user_id, display_name, full_name, training_goal)
  values (p_user_id, p_name, p_name, p_goal)
  on conflict (telegram_user_id) do update
  set full_name = excluded.full_name, training_goal = excluded.training_goal;

  if not exists (select 1 from public.members where telegram_user_id = p_user_id) then
    insert into public.telegram_unmatched (telegram_user_id)
    values (p_user_id) on conflict (telegram_user_id) do nothing;
  end if;
end;
$$;

create or replace function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return (
    select jsonb_build_object('display_name', p.display_name, 'training_goal', p.training_goal)
      || jsonb_strip_nulls(jsonb_build_object('full_name', p.full_name, 'birth_date', birthday.birth_date))
    from public.members m
    join public.telegram_member_profiles p on p.telegram_user_id = m.telegram_user_id
    left join public.telegram_birthday_preferences birthday on birthday.telegram_user_id = p.telegram_user_id
    where m.id = p_member_id
  );
end;
$$;

create or replace function runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return (
    select jsonb_build_object('full_name', p.full_name, 'training_goal', p.training_goal,
      'birth_date', birthday.birth_date)
    from public.telegram_unmatched u
    join public.telegram_member_profiles p using (telegram_user_id)
    left join public.telegram_birthday_preferences birthday using (telegram_user_id)
    left join public.telegram_group_memberships membership using (telegram_user_id)
    where u.telegram_user_id = p_telegram_id and coalesce(membership.state, 'unknown') not in ('left', 'kicked')
      and not exists (select 1 from public.members m where m.telegram_user_id = u.telegram_user_id)
  );
end;
$$;

create or replace function runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_cont public.telegram_unmatched;
  v_telegram_legat bigint;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  select * into v_cont from public.telegram_unmatched where telegram_user_id = p_telegram_id for update;
  if not found then raise exception 'cont_inexistent'; end if;
  select telegram_user_id into v_telegram_legat from public.members where id = p_membru for update;
  if not found then raise exception 'membru_inexistent'; end if;
  if v_telegram_legat is not null then raise exception 'membru_are_telegram'; end if;
  if exists (select 1 from public.members where telegram_user_id = p_telegram_id) then
    raise exception 'telegram_deja_legat';
  end if;

  update public.members set telegram_user_id = p_telegram_id, telegram_username = v_cont.username where id = p_membru;
  delete from public.telegram_unmatched where telegram_user_id = p_telegram_id;
  perform runlift.sala_jurnal(p_token, 'sala_legare', jsonb_build_object('membru', p_membru, 'telegram', p_telegram_id));
end;
$$;

revoke all on function public.claim_telegram_profile_welcome(bigint, text),
  public.release_telegram_profile_welcome(bigint),
  public.telegram_clear_obsolete_birth_date(), public.telegram_read_onboarding_profile(bigint),
  public.telegram_save_onboarding_profile(bigint, text, text, date, boolean, bigint) from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_profile_welcome(bigint, text),
  public.release_telegram_profile_welcome(bigint),
  public.telegram_read_onboarding_profile(bigint), public.telegram_save_onboarding_profile(bigint, text, text, date, boolean, bigint)
  to service_role;
revoke all on function runlift.admin_sala_onboarding_profile(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_onboarding_profile(uuid, bigint) to anon, authenticated, service_role;

commit;
