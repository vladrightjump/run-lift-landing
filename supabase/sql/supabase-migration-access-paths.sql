-- Trei căi pentru fiecare cont de sportiv: evenimente, grup, online.
--  • Evenimente: activ implicit, adminul îl poate opri. Profilul arată toate edițiile.
--  • Grup: un singur drept. Aprobarea dă și programul din parc, retragerea le ia pe amândouă.
--  • Online: se poate cere din profil, ca grupul. Adminul aprobă sau respinge.
-- La fiecare decizie, sportivul primește un email (send-email, modul `access`).
-- Se poate rula de mai multe ori.
begin;

alter table runlift.member_accounts add column if not exists events_access boolean not null default true;
alter table runlift.member_accounts add column if not exists online_request text not null default 'none';
do $$ begin
  if not exists(select 1 from pg_constraint where conname='member_accounts_online_request_check') then
    alter table runlift.member_accounts add constraint member_accounts_online_request_check
      check (online_request in ('none','pending','declined'));
  end if;
end $$;

-- Copia stării dinainte, ca unirea de mai jos să se poată anula (vezi MIGRATIONS.md).
-- Se creează o singură dată: o rulare repetată nu suprascrie starea originală.
create table if not exists runlift.member_access_backup_20261219 as
  select user_id, group_status, schedule_access, now() as saved_at from runlift.member_accounts;
alter table runlift.member_access_backup_20261219 enable row level security;
revoke all on runlift.member_access_backup_20261219 from public, anon, authenticated;

-- Grupul devine un singur drept. Membrii aprobați primesc și programul din parc.
-- Cine avea doar programul, fără nicio cerere, era deja tratat ca membru: devine aprobat.
-- Cererile în așteptare sau respinse rămân la decizia organizatorilor; programul dat
-- anterior rămâne vizibil până la acea decizie.
update runlift.member_accounts set schedule_access=true where group_status='approved' and not schedule_access;
update runlift.member_accounts set group_status='approved' where schedule_access and group_status='none';

-- Emailul către sportiv după o decizie. Nu blochează niciodată decizia.
CREATE OR REPLACE FUNCTION runlift.notify_member_access(p_user uuid, p_action text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  mail text;
  first text;
  secret text := runlift.broadcast_secret();
begin
  if secret is null then return false; end if;
  select coalesce(m.member_email,u.email), m.first_name into mail, first
    from runlift.member_accounts m left join auth.users u on u.id=m.auth_id where m.user_id=p_user;
  if nullif(mail,'') is null then return false; end if;
  perform net.http_post(
    url := 'https://whyndrjcezmtajbykeil.supabase.co/functions/v1/send-email',
    headers := jsonb_build_object('Content-Type','application/json',
      'apikey','sb_publishable_SR4wCG4ZsSZYAqobBjUF_g_Xx4pRbHh','x-broadcast-secret',secret),
    body := jsonb_build_object('mode','access','email',mail,'prenume',coalesce(first,''),'action',p_action));
  return true;
exception when others then
  return false;
end
$function$;
revoke all on function runlift.notify_member_access(uuid,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION runlift.account_portal(uid uuid, mail text, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account runlift.member_accounts;
  edition jsonb := runlift.public_config();
  visible boolean;
  registrations jsonb := '[]';
  program jsonb;
  fingerprint text;
  idx integer;
  workout jsonb;
  schedule jsonb;
  history jsonb;
  today date := (now() at time zone 'Europe/Chisinau')::date;
begin
  select * into account from runlift.member_accounts where user_id=uid for update;

  if p_action in ('profile','apply') then
    if nullif(trim(p_data->>'first_name'),'') is null or nullif(trim(p_data->>'last_name'),'') is null
      then raise exception 'name_required'; end if;
    update runlift.member_accounts set first_name=trim(p_data->>'first_name'), last_name=trim(p_data->>'last_name'),
      goal=coalesce(trim(p_data->>'goal'),''),
      group_status=case when p_action='apply' and group_status in ('none','declined') then 'pending' else group_status end
      where user_id=uid returning * into account;
  elsif p_action='request_online' then
    if nullif(trim(account.first_name),'') is null then raise exception 'name_required'; end if;
    update runlift.member_accounts set online_request='pending'
      where user_id=uid and not online and online_request in ('none','declined') returning * into account;
    if not found then select * into account from runlift.member_accounts where user_id=uid; end if;
  elsif p_action in ('start','log') then
    if not account.online then raise exception 'online_required'; end if;
    select published into program from runlift.online_program where id=1 for share;
    fingerprint := md5(program::text);
    if program is null or fingerprint is distinct from p_data->>'program_key' then raise exception 'program_changed'; end if;
    if p_action='start' then
      if (p_data->>'date')::date not between date '0001-01-01' and date '9999-12-31' then raise exception 'date_invalid'; end if;
      update runlift.member_accounts set starts_on=(p_data->>'date')::date where user_id=uid;
    else
      idx := (p_data->>'day_index')::integer;
      workout := program->'weeks'->(idx/7)->'days'->(idx%7);
      if idx < 0 or workout->>'status' is distinct from 'training' then raise exception 'training_required'; end if;
      insert into runlift.member_workouts(user_id,program_key,day_index,title,done,note,effort)
        values(uid,fingerprint,idx,workout->>'title',(p_data->>'done')::boolean,p_data->>'note',p_data->>'effort')
      on conflict (user_id,program_key,day_index) do update set done=excluded.done, note=excluded.note,
        effort=excluded.effort, logged_at=now();
    end if;
    return jsonb_build_object('saved',true);
  elsif p_action is null or p_action not in ('read','program') then
    raise exception 'action_invalid';
  end if;

  if account.group_status='approved' or account.schedule_access then
    select jsonb_agg(s order by s.session_date, s.starts_at) into schedule from (
      select session_date, starts_at, location from public.training_sessions
      where session_date between today and today+13 and status='scheduled'
        and session_date+starts_at >= (now() at time zone 'Europe/Chisinau')
    ) s;
  end if;
  if account.online then
    if p_action='program' then
      select published into program from runlift.online_program where id=1;
      fingerprint := md5(program::text);
    end if;
    select jsonb_agg(w order by w.logged_at desc) into history from (
      select program_key, day_index, title, done, effort, note, logged_at
      from runlift.member_workouts where user_id=uid and (p_action <> 'program' or program_key=fingerprint)
      order by logged_at desc limit 200
    ) w;
  end if;
  -- Ediția curentă e deschisă cât timp nu s-a încheiat; toate înscrierile rămân în istoric.
  visible := account.events_access and coalesce(((edition->>'start') || (edition->>'tz'))::timestamptz
    + (edition->>'durationHours')::numeric * interval '1 hour' > now(),false);
  if account.events_access then
    select coalesce(jsonb_agg(e || jsonb_build_object('current',visible and e->>'edition'=edition->>'number')),'[]')
      into registrations from jsonb_array_elements(runlift.account_events(mail)) e;
  end if;
  return (to_jsonb(account) - 'google_subject' - 'member_email' - 'auth_id') || jsonb_build_object('email',mail, 'events',registrations,
    'event_visible',visible or jsonb_array_length(registrations) > 0,'registration_open',visible and
      ((edition->>'registrationDeadline') || (edition->>'tz'))::timestamptz > now(),
    'schedule_access',account.group_status='approved' or account.schedule_access,
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$function$;

CREATE OR REPLACE FUNCTION runlift.admin_accounts(p_token uuid, p_user uuid DEFAULT NULL::uuid, p_action text DEFAULT 'list'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_action in ('approve','decline','revoke','enable','disable','decline_online','enable_events','disable_events') then
    update runlift.member_accounts set
      group_status=case p_action when 'approve' then 'approved' when 'decline' then 'declined'
        when 'revoke' then 'none' else group_status end,
      schedule_access=case p_action when 'approve' then true when 'revoke' then false when 'decline' then false
        else schedule_access end,
      online=case p_action when 'enable' then true when 'disable' then false else online end,
      online_request=case p_action when 'enable' then 'none' when 'disable' then 'none'
        when 'decline_online' then 'declined' else online_request end,
      events_access=case p_action when 'enable_events' then true when 'disable_events' then false else events_access end
    where user_id=p_user and case p_action
      when 'decline' then group_status='pending' when 'revoke' then group_status='approved' or schedule_access
      when 'approve' then group_status <> 'approved' when 'enable' then not online when 'disable' then online
      when 'decline_online' then online_request='pending' and not online
      when 'enable_events' then not events_access else events_access end;
    if not found then raise exception 'account_changed'; end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
    perform runlift.notify_member_access(p_user,p_action);
  elsif p_action is distinct from 'list' then raise exception 'action_invalid'; end if;
  return (select coalesce(jsonb_agg(row_data order by (row_data.group_status='pending' or row_data.online_request='pending') desc,
      row_data.created_at desc),'[]')
    from (
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status,
        m.group_status='approved' or m.schedule_access as schedule_access, m.online, m.online_request, m.events_access,
        exists(select from runlift.admin_users a where a.member_id=m.user_id) as is_admin,
        exists(select from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
          where s.token=p_token and a.member_id is null) as can_delegate,
        exists(select from runlift.member_passwords w where w.user_id=m.user_id) as has_password,
        exists(select from runlift.organizer_google_access g where g.subject=m.google_subject) as owner_google,
        m.google_subject is not null and not exists(select from runlift.organizer_google_access g
          join runlift.admin_sessions s on s.user_id=g.user_id where s.token=p_token) as may_pair,
        m.created_at, coalesce(m.member_email,u.email) as email,
        runlift.account_events(coalesce(m.member_email,u.email)) as events,
        (select count(*) from runlift.member_workouts w where w.user_id=m.user_id and done) as completed
      from runlift.member_accounts m left join auth.users u on u.id=m.auth_id
      where m.member_email is not null or (u.email_confirmed_at is not null and u.deleted_at is null)
    ) row_data);
end
$function$;

commit;
