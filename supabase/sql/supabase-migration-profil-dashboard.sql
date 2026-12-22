-- Panoul personal din /cont: antrenamentul următor, progresul, grupul și rezultatele.
--  • Contul de pe site se leagă de persoana din grupul Telegram cu un cod de unică
--    folosință, confirmat în bot. Fără legătură nu există prezențe personale.
--  • Răspunsul „Vin / Nu pot" dat pe site ajunge în aceleași prezențe ca sondajul. Pentru o
--    zi fără rând încă (botul îl creează cu sondajul), răspunsul așteaptă în
--    `member_answers` și se copiază când apare rândul. Așa, o schimbare de oră sau de zi
--    din setările botului nu rămâne în urma unor rânduri create prea devreme.
--  • Obiectivul lunar și recordurile sunt private, ale contului.
-- Doar adăugiri. Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;

create table if not exists runlift.member_dashboards (
  user_id uuid primary key references runlift.member_accounts(user_id) on delete cascade,
  member_id uuid unique references public.members(id) on delete set null,
  linked_at timestamptz,
  monthly_goal smallint not null default 8 check (monthly_goal between 1 and 31)
);

create table if not exists runlift.member_link_codes (
  user_id uuid primary key references runlift.member_accounts(user_id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null default now() + interval '15 minutes'
);

create table if not exists runlift.member_answers (
  user_id uuid not null references runlift.member_accounts(user_id) on delete cascade,
  session_date date not null,
  response text not null check (response in ('yes','no')),
  answered_at timestamptz not null default now(),
  primary key (user_id, session_date)
);

create table if not exists runlift.member_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references runlift.member_accounts(user_id) on delete cascade,
  kind text not null check (kind in ('run_1k','run_5k','run_10k','ski_1000','sled_push','sled_pull',
    'burpee_broad_jump','row_1000','farmers_carry','sandbag_lunges','wall_balls','hyrox')),
  seconds integer not null check (seconds between 1 and 86399),
  done_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists member_results_user_idx on runlift.member_results(user_id, kind, done_on);

do $$ declare t text; begin
  foreach t in array array['member_dashboards','member_link_codes','member_answers','member_results'] loop
    execute format('alter table runlift.%I enable row level security', t);
    execute format('revoke all on table runlift.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- Un răspuns de pe site cere redesenarea sondajului; botul o face la primul tic după trimiterea lui.
alter table public.training_sessions add column if not exists poll_stale boolean not null default false;
alter table public.attendance_log drop constraint if exists attendance_log_source_check;
alter table public.attendance_log add constraint attendance_log_source_check
  check (source in ('telegram','manual','site'));

-- Scrie un răspuns ca botul: prima prezență, jurnal, sondaj de redesenat.
create or replace function runlift.save_site_answer(p_session uuid, p_member uuid, p_response text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  insert into public.attendance as a (session_id, member_id, response, is_first_training, responded_at)
  values (p_session, p_member, p_response, p_response='yes' and not exists (
    select 1 from public.attendance x where x.member_id=p_member and x.response='yes' and x.session_id<>p_session), now())
  on conflict (session_id, member_id) do update set response=excluded.response,
    is_first_training=excluded.is_first_training, responded_at=excluded.responded_at;
  -- Identitatea din Telegram însoțește votul, ca la sondaj: de ea depind mesajele private.
  insert into public.attendance_log(session_id, member_id, response, source, telegram_user_id)
    select p_session, p_member, p_response, 'site', m.telegram_user_id from public.members m where m.id=p_member;
  update public.training_sessions set poll_stale=true where id=p_session;
end $$;
revoke all on function runlift.save_site_answer(uuid,uuid,text) from public, anon, authenticated, service_role;

-- Cine a ieșit sau a fost scos din grupul Telegram, chiar dacă accesul de pe site a rămas.
create or replace function runlift.left_group(p_member uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists(select 1 from public.members m
    join public.telegram_group_memberships g on g.telegram_user_id=m.telegram_user_id
    where m.id=p_member and g.state in ('left','kicked'))
$$;
revoke all on function runlift.left_group(uuid) from public, anon, authenticated, service_role;

-- Un singur scriitor pe zi: fără el, un răspuns dat exact când botul creează rândul s-ar pierde.
create or replace function runlift.lock_training_day(p_day date)
returns void language sql volatile security definer set search_path to '' as $$
  select pg_advisory_xact_lock(hashtext('runlift.site_answer'), p_day - date '2000-01-01')
$$;
revoke all on function runlift.lock_training_day(date) from public, anon, authenticated, service_role;

-- Răspunsurile date înainte să existe rândul intră în prezențe odată cu el.
-- O eroare aici nu oprește niciodată sondajul botului.
create or replace function runlift.copy_site_answers()
returns trigger language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  perform runlift.lock_training_day(new.session_date);
  for r in select d.member_id, a.response from runlift.member_answers a
    join runlift.member_dashboards d on d.user_id=a.user_id
    join runlift.member_accounts m on m.user_id=a.user_id
    where a.session_date=new.session_date and d.member_id is not null
      and (m.group_status='approved' or m.schedule_access) and not runlift.left_group(d.member_id)
  loop
    perform runlift.save_site_answer(new.id, r.member_id, r.response);
  end loop;
  delete from runlift.member_answers where session_date=new.session_date
    or session_date < (now() at time zone 'Europe/Chisinau')::date;
  return null;
exception when others then
  raise warning 'copy_site_answers: %', sqlerrm;
  return null;
end $$;
revoke all on function runlift.copy_site_answers() from public, anon, authenticated, service_role;
drop trigger if exists copy_site_answers on public.training_sessions;
create trigger copy_site_answers after insert on public.training_sessions
  for each row execute function runlift.copy_site_answers();

create or replace function runlift.account_dashboard(uid uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  account runlift.member_accounts;
  board runlift.member_dashboards;
  person public.members;
  cfg public.bot_config;
  edition jsonb := runlift.public_config();
  local_now timestamp := now() at time zone 'Europe/Chisinau';
  today date := (now() at time zone 'Europe/Chisinau')::date;
  in_group boolean;
  gone boolean;
  code text;
  target record;
  upcoming jsonb;
  event jsonb;
begin
  select * into account from runlift.member_accounts where user_id=uid;
  insert into runlift.member_dashboards(user_id) values(uid) on conflict do nothing;
  select * into board from runlift.member_dashboards where user_id=uid for update;
  select * into cfg from public.bot_config where id=1;
  gone := runlift.left_group(board.member_id);
  in_group := (account.group_status='approved' or account.schedule_access) and not gone;

  if p_action='dash_goal' then
    update runlift.member_dashboards set monthly_goal=(p_data->>'goal')::smallint where user_id=uid returning * into board;
  elsif p_action='dash_result_add' then
    if (p_data->>'done_on')::date not between date '2000-01-01' and today then raise exception 'date_invalid'; end if;
    if (select count(*) from runlift.member_results where user_id=uid) >= 500 then raise exception 'too_many_results'; end if;
    insert into runlift.member_results(user_id,kind,seconds,done_on)
      values(uid,p_data->>'kind',(p_data->>'seconds')::integer,(p_data->>'done_on')::date);
  elsif p_action='dash_result_delete' then
    delete from runlift.member_results where user_id=uid and id=(p_data->>'id')::uuid;
  elsif p_action='dash_link' then
    if board.member_id is not null then raise exception 'already_linked'; end if;
    code := encode(extensions.gen_random_bytes(16),'hex');
    insert into runlift.member_link_codes(user_id,code_hash) values(uid,encode(extensions.digest(code,'sha256'),'hex'))
      on conflict (user_id) do update set code_hash=excluded.code_hash, expires_at=excluded.expires_at;
  elsif p_action='dash_unlink' then
    update runlift.member_dashboards set member_id=null, linked_at=null where user_id=uid returning * into board;
    delete from runlift.member_link_codes where user_id=uid;
    delete from runlift.member_answers where user_id=uid;
  elsif p_action='dash_messages' then
    if board.member_id is null then raise exception 'link_required'; end if;
    update public.members set bot_dm_enabled=(p_data->>'on')::boolean where id=board.member_id;
  elsif p_action is null or p_action not in ('dashboard','dash_answer') then
    raise exception 'action_invalid';
  end if;

  select * into person from public.members where id=board.member_id;

  if p_action='dash_answer' then
    if not in_group then raise exception 'group_required'; end if;
    if board.member_id is null then raise exception 'link_required'; end if;
    if p_data->>'response' is null or p_data->>'response' not in ('yes','no') then raise exception 'answer_invalid'; end if;
    perform runlift.lock_training_day((p_data->>'date')::date);
    select * into target from runlift.upcoming_trainings() u where u.session_date=(p_data->>'date')::date;
    if not found or target.status<>'scheduled' then raise exception 'training_unavailable'; end if;
    -- Fără rând încă, răspunsul așteaptă; îl mută triggerul când botul creează ziua.
    if target.id is null then
      insert into runlift.member_answers(user_id,session_date,response) values(uid,target.session_date,p_data->>'response')
        on conflict (user_id,session_date) do update set response=excluded.response, answered_at=now();
    else
      perform runlift.save_site_answer(target.id, board.member_id, p_data->>'response');
    end if;
  end if;

  if in_group then
    -- Prenumele celor care vin le văd doar membrii aprobați, ca în sondajul din grup.
    select jsonb_agg(jsonb_build_object('date',u.session_date,'starts_at',u.starts_at,
        'at',(u.session_date+u.starts_at::time) at time zone 'Europe/Chisinau','location',u.location,
        'status',u.status,'mine',mine.response,'coming',coalesce(c.names,'[]')) order by u.session_date)
      into upcoming
      from (select * from runlift.upcoming_trainings() order by session_date limit 5) u
      left join lateral (
        select a.response from public.attendance a where a.session_id=u.id and a.member_id=board.member_id
        union all
        select w.response from runlift.member_answers w where u.id is null and w.user_id=uid
          and w.session_date=u.session_date and board.member_id is not null
      ) mine on true
      left join lateral (
        select jsonb_agg(split_part(btrim(m.full_name),' ',1) order by v.at) names from (
          select a.member_id, a.responded_at at from public.attendance a where a.session_id=u.id and a.response='yes'
          union all
          select d.member_id, w.answered_at from runlift.member_answers w
            join runlift.member_dashboards d on d.user_id=w.user_id
            join runlift.member_accounts ma on ma.user_id=w.user_id
            where u.id is null and w.session_date=u.session_date and w.response='yes'
              and (ma.group_status='approved' or ma.schedule_access) and not runlift.left_group(d.member_id)
        ) v join public.members m on m.id=v.member_id
      ) c on true;
  end if;

  if account.events_access and ((edition->>'start')||(edition->>'tz'))::timestamptz
      + (edition->>'durationHours')::numeric * interval '1 hour' > now() then
    event := jsonb_build_object('number',edition->'number','starts_at',((edition->>'start')||(edition->>'tz'))::timestamptz);
  end if;

  return jsonb_build_object(
    'user_id',uid,
    'linked',board.member_id is not null,
    'left_group',gone,
    'telegram_name',person.full_name,
    'member_status',person.status,
    'messages',person.bot_dm_enabled,
    'member_since',case when person.id is null then (account.created_at at time zone 'Europe/Chisinau')::date
      else least(person.join_date,(select min(s.session_date) from public.attendance a join public.training_sessions s on s.id=a.session_id
        where a.member_id=person.id and a.response='yes')) end,
    'goal',board.monthly_goal,
    'upcoming',coalesce(upcoming,'[]'),
    'event',event,
    -- Antrenamentele ținute, cu răspunsul meu: din ele se calculează luna, seria și insignele.
    'trainings',case when person.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('date',s.session_date,'came',coalesce(a.response='yes',false)) order by s.session_date)
        from public.training_sessions s left join public.attendance a on a.session_id=s.id and a.member_id=person.id
        where s.status<>'cancelled' and s.session_date+s.starts_at <= local_now),'[]') end,
    'results',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'seconds',r.seconds,'done_on',r.done_on)
      order by r.done_on, r.created_at) from runlift.member_results r where r.user_id=uid),'[]'),
    'link',case when code is not null then jsonb_build_object('code',code,
      'bot_username',(select t.bot_username from public.trial_config t where t.id=1)) end);
end $$;

-- Zilele următoare: rândurile existente, plus zilele din programul botului fără rând.
create or replace function runlift.upcoming_trainings()
returns table(id uuid, session_date date, starts_at text, location text, status text)
language sql stable security definer set search_path to '' as $$
  select s.id, d.day, to_char(coalesce(s.starts_at,b.training_time::time),'HH24:MI'), coalesce(s.location,b.location),
    coalesce(s.status,'scheduled')
  from (select (now() at time zone 'Europe/Chisinau')::date+n as day from generate_series(0,27) n) d
  cross join public.bot_config b
  left join public.training_sessions s on s.session_date=d.day
  where b.id=1 and d.day+coalesce(s.starts_at,b.training_time::time) > now() at time zone 'Europe/Chisinau'
    and (s.status in ('scheduled','cancelled')
      or (s.id is null and b.enabled and ((extract(dow from d.day)::int+6)%7)=any(b.poll_days)))
$$;
revoke all on function runlift.upcoming_trainings() from public, anon, authenticated, service_role;
revoke all on function runlift.account_dashboard(uuid,text,jsonb) from public, anon, authenticated, service_role;

-- Aceleași uși ca până acum; acțiunile panoului merg la funcția lui.
create or replace function runlift.google_member(p_token uuid, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  uid uuid;
  mail text;
begin
  if p_action='logout' then
    delete from runlift.google_member_sessions where token=p_token;
    return jsonb_build_object('saved',true);
  end if;
  update runlift.google_member_sessions s
     set expires_at = least(now()+interval '7 days', s.created_at+interval '30 days')
    from runlift.member_accounts m
   where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '30 days'
     and m.user_id=s.user_id and m.member_email is not null
  returning s.user_id, m.member_email into uid, mail;
  if uid is null then raise exception 'invalid_token'; end if;
  if p_action like 'dash%' then return runlift.account_dashboard(uid,p_action,p_data); end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end $$;

create or replace function runlift.member_portal(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := auth.uid();
  mail text;
begin
  select email into mail from auth.users
    where id=uid and email_confirmed_at is not null and deleted_at is null
      and (banned_until is null or banned_until <= now());
  if nullif(mail,'') is null then raise exception 'verification_required'; end if;
  insert into runlift.member_accounts(user_id,auth_id) values(uid,uid) on conflict do nothing;
  if not exists(select 1 from runlift.member_accounts where auth_id=uid) then raise exception 'verification_required'; end if;
  if p_action like 'dash%' then return runlift.account_dashboard(uid,p_action,p_data); end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end $$;

-- Legarea, din bot. Fără `p_confirm` doar arată al cui e contul: cine primește linkul
-- altcuiva vede adresa străină și renunță. După confirmare, codul răspunde `linked` doar aceluiași
-- om (apăsare dublă, mesaj retrimis de Telegram) și e `expired` pentru oricine altcineva.
create or replace function public.link_member_account(p_code text, p_telegram_id bigint, p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  account uuid;
  mail text;
  person uuid;
  owner uuid;
begin
  select c.user_id, coalesce(m.member_email,u.email) into account, mail
    from runlift.member_link_codes c join runlift.member_accounts m on m.user_id=c.user_id
    left join auth.users u on u.id=m.auth_id
    where c.code_hash=encode(extensions.digest(coalesce(p_code,''),'sha256'),'hex') and c.expires_at>now()
    for update of c;
  if account is null then return jsonb_build_object('status','expired'); end if;
  select id into person from public.members where telegram_user_id=p_telegram_id;
  if person is null then return jsonb_build_object('status','not_member'); end if;
  select member_id into owner from runlift.member_dashboards where user_id=account;
  if owner=person then return jsonb_build_object('status','linked'); end if;
  if owner is not null then return jsonb_build_object('status','expired'); end if;
  if exists(select 1 from runlift.member_dashboards where member_id=person and user_id<>account) then
    return jsonb_build_object('status','taken');
  end if;
  if not p_confirm then
    return jsonb_build_object('status','confirm','email',regexp_replace(mail,'^(.{1,2})[^@]*(@.*)$','\1***\2'));
  end if;
  insert into runlift.member_dashboards(user_id,member_id,linked_at) values(account,person,now())
    on conflict (user_id) do update set member_id=excluded.member_id, linked_at=excluded.linked_at;
  return jsonb_build_object('status','linked');
end $$;
revoke all on function public.link_member_account(text,bigint,boolean) from public, anon, authenticated;
grant execute on function public.link_member_account(text,bigint,boolean) to service_role;

-- Mesajele private și cronologia din admin numără și răspunsurile de pe site.
CREATE OR REPLACE FUNCTION runlift.claim_training_dm(p_group text, p_user bigint, p_session uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        select l.source in ('telegram','site') and l.response='yes' and l.telegram_user_id=m.telegram_user_id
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
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return jsonb_build_object(
    'posted_at', (select poll_recorded_at from public.training_sessions where id = p_sesiune),
    'votes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', m.id, 'name', m.full_name, 'response', l.response, 'at', l.created_at
      ) order by l.created_at, l.id)
      from public.attendance_log l
      join public.members m on m.id = l.member_id
      where l.session_id = p_sesiune and l.source in ('telegram','site')
        and not m.is_admin and l.response in ('yes', 'no')
    ), '[]'::jsonb)
  );
end $function$
;

-- Unirea a două persoane păstrează legătura cu contul.
create or replace function public.merge_members(keep uuid, remove uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
DECLARE
  r_tg bigint;
  r_un text;
  r_dm boolean;
BEGIN
  IF keep = remove THEN
    RAISE EXCEPTION 'Nu poți îmbina un membru cu el însuși';
  END IF;

  SELECT telegram_user_id, telegram_username, bot_dm_enabled
    INTO r_tg, r_un, r_dm
    FROM public.members WHERE id = remove;

  -- Drop duplicate attendance where the kept member already voted that session.
  DELETE FROM public.attendance a
   WHERE a.member_id = remove
     AND EXISTS (
       SELECT 1 FROM public.attendance b
        WHERE b.member_id = keep AND b.session_id = a.session_id
     );
  UPDATE public.attendance SET member_id = keep WHERE member_id = remove;
  UPDATE public.payments   SET member_id = keep WHERE member_id = remove;
  UPDATE runlift.member_dashboards SET member_id = keep WHERE member_id = remove
     AND NOT EXISTS (SELECT 1 FROM runlift.member_dashboards d WHERE d.member_id = keep);

  -- Free the unique telegram id on the removed row before copying it over.
  UPDATE public.members SET telegram_user_id = NULL WHERE id = remove;
  UPDATE public.members k SET
      telegram_user_id  = COALESCE(k.telegram_user_id, r_tg),
      telegram_username = COALESCE(k.telegram_username, r_un),
      bot_dm_enabled    = k.bot_dm_enabled OR COALESCE(r_dm, false)
   WHERE k.id = keep;

  DELETE FROM public.members WHERE id = remove;
END $function$;

commit;
