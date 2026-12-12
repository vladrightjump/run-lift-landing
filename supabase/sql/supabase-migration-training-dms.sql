-- Independent of the group nudge and organizer summary.
alter table public.bot_config
  add column private_confirmation boolean not null default true,
  add column private_reminder_minutes integer not null default 60
    check (private_reminder_minutes in (0,15,30,45,60,90,120));

create table runlift.training_dm_log (
  session_id uuid not null,
  recipient bigint not null check (recipient>0),
  kind text not null check (kind in ('confirmation','reminder')),
  claimed_at timestamptz not null default now(),
  outcome text not null default 'unknown' check (outcome in ('unknown','sent','failed')),
  primary key (session_id,recipient,kind)
);
alter table runlift.training_dm_log enable row level security;
revoke all on runlift.training_dm_log from public,anon,authenticated,service_role;

-- A direct claim follows a saved group vote. /start also catches a prior
-- positive answer. The minute tick recovers fresh votes and dispatches reminders.
-- Read the live session on each claim so moves, cancellations and changes of
-- mind need no job rescheduling. The committed unique key prevents replay.
create function runlift.claim_training_dm(p_group text,p_user bigint,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item record;
begin
  for item in
    select s.id, m.telegram_user_id, s.session_date, s.starts_at, s.location,
      case when c.private_confirmation and sent.session_id is null and
        (p_user is not null or a.responded_at >= now()-interval '5 minutes')
        then 'confirmation' else 'reminder' end as kind
    from public.training_sessions s
    join public.attendance a on a.session_id=s.id and a.response='yes'
    join public.members m on m.id=a.member_id and m.bot_dm_enabled and m.status='active'
    join public.bot_config c on c.id=1 and c.enabled
    left join public.telegram_group_memberships g on g.telegram_user_id=m.telegram_user_id
    left join runlift.training_dm_log sent on sent.session_id=s.id
      and sent.recipient=m.telegram_user_id and sent.kind='confirmation'
    cross join lateral (select (s.session_date+s.starts_at) at time zone 'Europe/Chisinau' as instant) t
    where s.status='scheduled' and s.session_date>=runlift.sala_azi() and t.instant>now()
      and m.telegram_user_id>0 and (p_user is null or m.telegram_user_id=p_user)
      and (p_session is null or s.id=p_session)
      and (g.telegram_user_id is null or (g.chat_id=p_group and g.state not in ('left','kicked')))
      and (p_session is not null or (
        select l.source='telegram' and l.response='yes' and l.telegram_user_id=m.telegram_user_id
        from public.attendance_log l where l.session_id=s.id and l.member_id=m.id
        order by l.created_at desc limit 1
      ))
      and (
        (c.private_confirmation and sent.session_id is null
          and (p_user is not null or a.responded_at>=now()-interval '5 minutes'))
        or (p_user is null and c.private_reminder_minutes>0
          and now() >= t.instant-make_interval(mins=>c.private_reminder_minutes)
          and now() < t.instant-make_interval(mins=>c.private_reminder_minutes)+interval '10 minutes'
          and a.responded_at < t.instant-make_interval(mins=>c.private_reminder_minutes)
          and (sent.claimed_at is null or sent.claimed_at < now()-interval '10 minutes')
          and not exists(select from runlift.training_dm_log r where r.session_id=s.id
            and r.recipient=m.telegram_user_id and r.kind='reminder'))
      )
    order by t.instant, a.responded_at
  loop
    insert into runlift.training_dm_log(session_id,recipient,kind)
      values(item.id,item.telegram_user_id,item.kind) on conflict do nothing;
    if found then
      return jsonb_build_object('session',item.id,'recipient',item.telegram_user_id::text,
        'kind',item.kind,'date',item.session_date,'time',to_char(item.starts_at,'HH24:MI'),
        'location',item.location);
    end if;
  end loop;
  return null;
end $$;

create function runlift.finish_training_dm(p_session uuid,p_user bigint,p_kind text,p_outcome text)
returns void language sql security definer set search_path='' as $$
  update runlift.training_dm_log set outcome=p_outcome
    where session_id=p_session and recipient=p_user and kind=p_kind and outcome='unknown'
$$;
revoke all on function runlift.claim_training_dm(text,bigint,uuid),runlift.finish_training_dm(uuid,bigint,text,text)
  from public,anon,authenticated,service_role;
grant execute on function runlift.claim_training_dm(text,bigint,uuid),runlift.finish_training_dm(uuid,bigint,text,text)
  to service_role;

CREATE OR REPLACE FUNCTION runlift.admin_sala_salveaza_config(p_token uuid, p_config jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_zile_sondaj smallint[];
  v_zile_rezumat smallint[];
  v_text text;
  v_cheie text;
  v_prag integer;
  -- `btrim` fără al doilea argument taie doar spațiile; clientul taie orice
  -- spațiu alb, deci un titlu din tab-uri ar fi ieșit „text propriu" gol.
  v_alb constant text := E' \t\r\n';
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_config is null or jsonb_typeof(p_config) <> 'object' then raise exception 'config_invalid'; end if;

  -- Zilele: 0 = duminică … 6 = sâmbătă, fără dubluri. O listă goală e voie
  -- (niciun sondaj programat, doar „trimite acum").
  foreach v_cheie in array array['poll_days', 'summary_days'] loop
    if jsonb_typeof(p_config -> v_cheie) is distinct from 'array'
       or exists (
         select 1 from jsonb_array_elements(p_config -> v_cheie) z
          where jsonb_typeof(z) <> 'number' or (z #>> '{}') !~ '^[0-6]$'
       )
       or (select count(*) from jsonb_array_elements(p_config -> v_cheie))
          <> (select count(distinct z) from jsonb_array_elements(p_config -> v_cheie) z)
    then
      raise exception 'zi_invalida';
    end if;
  end loop;
  select coalesce(array_agg((z #>> '{}')::smallint order by (z #>> '{}')::smallint), '{}')
    into v_zile_sondaj from jsonb_array_elements(p_config -> 'poll_days') z;
  select coalesce(array_agg((z #>> '{}')::smallint order by (z #>> '{}')::smallint), '{}')
    into v_zile_rezumat from jsonb_array_elements(p_config -> 'summary_days') z;

  foreach v_cheie in array array['poll_time', 'summary_time', 'training_time'] loop
    if coalesce(p_config ->> v_cheie, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'ora_invalida';
    end if;
  end loop;

  v_text := btrim(coalesce(p_config ->> 'location', ''), v_alb);
  if char_length(v_text) = 0 or char_length(v_text) > 120 then raise exception 'loc_invalid'; end if;

  if jsonb_typeof(p_config -> 'enabled') is distinct from 'boolean'
     or jsonb_typeof(p_config -> 'auto_reminder_enabled') is distinct from 'boolean'
  then
    raise exception 'config_invalid';
  end if;

  if jsonb_typeof(p_config -> 'reminder_threshold') is distinct from 'number'
     or (p_config ->> 'reminder_threshold') !~ '^[0-9]{1,3}$'
  then
    raise exception 'prag_invalid';
  end if;
  v_prag := (p_config ->> 'reminder_threshold')::integer;

  -- Textul sondajului: gol → null, adică textul de azi.
  if char_length(btrim(coalesce(p_config ->> 'poll_title', ''), v_alb)) > 80
     or char_length(btrim(coalesce(p_config ->> 'poll_yes_label', ''), v_alb)) > 32
     or char_length(btrim(coalesce(p_config ->> 'poll_no_label', ''), v_alb)) > 32
  then
    raise exception 'text_prea_lung';
  end if;

  -- `enabled` intră doar la prima scriere, când rândul nu există. După aceea îl
  -- schimbă numai comutatorul (`admin_sala_porneste_bot`): formularul poate
  -- purta o valoare veche, citită înainte ca cineva să oprească botul.
  insert into public.bot_config as c (
    id, enabled, poll_days, poll_time, summary_days, summary_time, training_time, location,
    auto_reminder_enabled, reminder_threshold, poll_title, poll_yes_label, poll_no_label, updated_at
  ) values (
    1,
    (p_config ->> 'enabled')::boolean,
    v_zile_sondaj,
    p_config ->> 'poll_time',
    v_zile_rezumat,
    p_config ->> 'summary_time',
    p_config ->> 'training_time',
    v_text,
    (p_config ->> 'auto_reminder_enabled')::boolean,
    v_prag,
    nullif(btrim(coalesce(p_config ->> 'poll_title', ''), v_alb), ''),
    nullif(btrim(coalesce(p_config ->> 'poll_yes_label', ''), v_alb), ''),
    nullif(btrim(coalesce(p_config ->> 'poll_no_label', ''), v_alb), ''),
    now()
  )
  on conflict (id) do update set
    poll_days = excluded.poll_days,
    poll_time = excluded.poll_time,
    summary_days = excluded.summary_days,
    summary_time = excluded.summary_time,
    training_time = excluded.training_time,
    location = excluded.location,
    auto_reminder_enabled = excluded.auto_reminder_enabled,
    reminder_threshold = excluded.reminder_threshold,
    poll_title = excluded.poll_title,
    poll_yes_label = excluded.poll_yes_label,
    poll_no_label = excluded.poll_no_label,
    updated_at = excluded.updated_at;

  -- Keep older admin clients compatible when these keys are absent.
  if (p_config ? 'private_confirmation' and jsonb_typeof(p_config->'private_confirmation') <> 'boolean')
    or (p_config ? 'private_reminder_minutes' and (jsonb_typeof(p_config->'private_reminder_minutes') <> 'number'
        or (p_config->>'private_reminder_minutes') !~ '^(0|15|30|45|60|90|120)$'))
    then raise exception 'config_invalid'; end if;
  update public.bot_config set
    private_confirmation=coalesce((p_config->>'private_confirmation')::boolean,private_confirmation),
    private_reminder_minutes=coalesce((p_config->>'private_reminder_minutes')::integer,private_reminder_minutes)
    where id=1;

  perform sala_jurnal(p_token, 'sala_config', '{}'::jsonb);
end;
$function$
;

notify pgrst,'reload schema';
