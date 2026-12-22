-- Instantaneul schemei `runlift` din producție (proiectul ironworks-gym).
--
-- Generat din baza REALĂ, nu scris de mână: `scripts/schema-snapshot.sql` conține
-- interogarea care îl reproduce. E fixture-ul pe care rulează testele SQL
-- (`tests/unit/sql/*.test.ts`) pe un Postgres în proces (PGlite).
--
-- NU se aplică nicăieri: nu e o migrare. Migrările rămân fișierele
-- `supabase-migration-*.sql`. Ăsta e „ce e acum în producție", regenerat după
-- fiecare migrare aplicată — vezi MIGRATIONS.md.
--
-- Ultima regenerare: 12 decembrie 2026 (drepturi individuale).

CREATE OR REPLACE FUNCTION runlift.account_events(p_email text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(e order by e.edition desc), '[]') from (
    select editie as edition, case when renuntat_la is null then 'registered' else 'withdrawn' end as status
      from runlift.registrations where lower(trim(email))=lower(trim(p_email)) and deleted_at is null
    union all
    select editie, 'waiting' from runlift.event_waitlist
      where lower(trim(email))=lower(trim(p_email)) and deleted_at is null
  ) e
$function$
;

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

  if account.schedule_access then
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
  visible := coalesce(((edition->>'start') || (edition->>'tz'))::timestamptz
    + (edition->>'durationHours')::numeric * interval '1 hour' > now(),false);
  if visible then
    select coalesce(jsonb_agg(e),'[]') into registrations
      from jsonb_array_elements(runlift.account_events(mail)) e where e->>'edition'=edition->>'number';
  end if;
  return (to_jsonb(account) - 'google_subject' - 'member_email' - 'auth_id') || jsonb_build_object('email',mail, 'events',registrations,
    'event_visible',visible,'registration_open',visible and
      ((edition->>'registrationDeadline') || (edition->>'tz'))::timestamptz > now(),
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_accounts(p_token uuid, p_user uuid DEFAULT NULL::uuid, p_action text DEFAULT 'list'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_action in ('approve','decline','revoke','enable','disable','show_schedule','hide_schedule') then
    update runlift.member_accounts set
      group_status=case p_action when 'approve' then 'approved' when 'decline' then 'declined'
        when 'revoke' then 'none' else group_status end,
      schedule_access=case p_action when 'show_schedule' then true when 'hide_schedule' then false else schedule_access end,
      online=case p_action when 'enable' then true when 'disable' then false else online end
    where user_id=p_user and case p_action
      when 'decline' then group_status='pending' when 'revoke' then group_status='approved'
      when 'approve' then group_status <> 'approved' when 'enable' then not online
      when 'show_schedule' then not schedule_access when 'hide_schedule' then schedule_access else online end;
    if not found then raise exception 'account_changed'; end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  elsif p_action is distinct from 'list' then raise exception 'action_invalid'; end if;
  return (select coalesce(jsonb_agg(row_data order by (row_data.group_status='pending') desc, row_data.created_at desc),'[]')
    from (
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status, m.schedule_access, m.online,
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_id uuid; v_cap int; v_count int; v_ed smallint := current_event_edition();
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  if not p_force then
    select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
      into v_cap;
    select count(*) into v_count
      from registrations where editie = v_ed and deleted_at is null;
    if v_count >= v_cap then raise exception 'event_full'; end if;
  end if;

  perform set_config('runlift.guard_bypass', '1', true);
  insert into registrations (nume, telefon, email, acord, editie)
  values (trim(p_nume), trim(p_telefon), lower(trim(p_email)), true, v_ed)
  returning id into v_id;

  insert into admin_events (tip, detaliu)
  values ('admin_add', jsonb_build_object(
    'id', v_id, 'nume', trim(p_nume), 'email', lower(trim(p_email)),
    'editie', v_ed, 'fortat', p_force));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_check_token(p_token uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  update runlift.admin_sessions
     set expires_at = least(now()+interval '2 hours', created_at+interval '12 hours')
   where token = p_token and expires_at > now() and created_at > now()-interval '12 hours';
  return found;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_create_edition(p_token uuid)
 RETURNS smallint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_max  smallint;
  v_next smallint;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select greatest(
    coalesce((select max(r.editie) from registrations r), 0),
    coalesce((select max(w.editie) from event_waitlist w), 0),
    coalesce((select max(l.editie) from launch_notifications l), 0),
    current_event_edition(),
    current_launch_edition()
  ) into v_max;

  v_next := v_max + 1;
  if v_next > 100 then raise exception 'edition_limit'; end if;

  insert into app_config (key, value) values ('current_event_edition', v_next::text)
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value) values ('current_launch_edition', v_next::text)
    on conflict (key) do update set value = excluded.value;
  delete from app_config where key in ('registration_deadline', 'event_start');

  insert into admin_events (tip, detaliu)
  values ('editie_noua', jsonb_build_object('editie', v_next, 'anterioara', v_max));

  return v_next;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_delete_registration(p_token uuid, p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie, nume, email into v_ed, v_nume, v_email
    from registrations where id = p_id and deleted_at is null;
  if v_ed is null then return; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  update registrations set deleted_at = now() where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_delete', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_delete_training_reel(p_token uuid, p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_numar int;
  v_youtube text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select r.numar, r.youtube_id into v_numar, v_youtube from training_reels r where r.id = p_id;
  if v_numar is null then raise exception 'not_found'; end if;

  delete from training_reels where id = p_id;

  update training_reels set numar = 0 - numar where numar > v_numar;
  update training_reels set numar = (0 - numar) - 1 where numar < 0;

  insert into admin_events (tip, detaliu)
  values ('reel_delete', jsonb_build_object('id', p_id, 'numar', v_numar, 'youtube', v_youtube));

  return v_numar;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_delete_waitlist(p_token uuid, p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie, nume, email into v_ed, v_nume, v_email
    from event_waitlist where id = p_id and deleted_at is null;
  if v_ed is null then return; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  update event_waitlist set deleted_at = now() where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_delete_waitlist', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_delete_weekly_workout(p_token uuid, p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_numar int;
  v_titlu text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  -- Titlul se citeste INAINTE de stergere: dupa compactare, `numar` arata deja
  -- spre alta saptamana si singur n-ar mai identifica nimic in jurnal.
  select w.numar, w.titlu into v_numar, v_titlu from weekly_workout w
  where w.id = p_id and w.status = 'published';
  if v_numar is null then raise exception 'not_found'; end if;

  delete from weekly_workout where numar = v_numar;

  update weekly_workout set numar = 0 - numar where numar > v_numar;
  update weekly_workout set numar = (0 - numar) - 1 where numar < 0;

  insert into admin_events (tip, detaliu)
  values ('workout_delete',
          jsonb_build_object('id', p_id, 'numar', v_numar, 'titlu', v_titlu));

  return v_numar;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_get_event_config(p_token uuid, p_editie integer DEFAULT NULL::integer)
 RETURNS TABLE(id uuid, editie smallint, config jsonb, status text, created_at timestamp with time zone, published_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select c.id, c.editie, c.config, c.status, c.created_at, c.published_at
    from event_config c
    order by
      case c.status when 'draft' then 0 when 'published' then 1 else 2 end,
      c.published_at desc nulls last,
      c.created_at desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_confirma(p_token uuid, p_giveaway_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_g     giveaways%rowtype;
  v_extras giveaway_entries%rowtype;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select * into v_g from giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;
  if v_g.incheiat_la is not null then raise exception 'giveaway_incheiat'; end if;
  select * into v_extras from giveaway_entries
   where giveaway_id = v_g.id and extrasa_la is not null and inlocuita_la is null;
  if not found then raise exception 'fara_extras'; end if;
  if v_g.confirmat_la is not null then raise exception 'deja_confirmat'; end if;
  update giveaways
     set confirmat_la = now(),
         castigator_nume = v_extras.nume,
         castigator_instagram = v_extras.instagram,
         castigator_extras_la = v_extras.extrasa_la
   where id = v_g.id;
  insert into admin_events (tip, detaliu)
  values ('giveaway_confirmare', jsonb_build_object('giveaway', v_g.slug, 'participare', v_extras.id));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_date(p_token uuid, p_giveaway_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  v_id := coalesce(p_giveaway_id, giveaway_curent());
  return jsonb_build_object(
    'giveaways', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'slug', g.slug, 'titlu', g.titlu, 'stare', giveaway_stare(g.id)
      ) order by g.starts_at desc)
      from giveaways g
    ), '[]'::jsonb),
    'giveaway', (
      select jsonb_build_object(
        'id', g.id,
        'slug', g.slug,
        'titlu', g.titlu,
        'starts_at', g.starts_at,
        'ends_at', g.ends_at,
        'stare', giveaway_stare(g.id),
        'castigator', case when g.confirmat_la is null then null else jsonb_build_object(
          'nume', g.castigator_nume,
          'instagram', g.castigator_instagram,
          'extras_la', g.castigator_extras_la,
          'confirmat_la', g.confirmat_la
        ) end,
        'incheiat_la', g.incheiat_la,
        'total_participari', g.total_participari
      )
      from giveaways g where g.id = v_id
    ),
    'participari', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nume', e.nume,
        'telefon', e.telefon,
        'email', e.email,
        'instagram', e.instagram,
        'acord_contact', e.acord_contact,
        'created_at', e.created_at,
        'extrasa_la', e.extrasa_la,
        'inlocuita_la', e.inlocuita_la
      ) order by e.created_at, e.id)
      from giveaway_entries e where e.giveaway_id = v_id
    ), '[]'::jsonb)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_extrage(p_token uuid, p_giveaway_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_g        giveaways%rowtype;
  v_eligibile int;
  v_ales     uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select * into v_g from giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;
  if v_g.incheiat_la is not null then raise exception 'giveaway_incheiat'; end if;
  if now() < v_g.ends_at then raise exception 'giveaway_deschis'; end if;
  select count(*) into v_eligibile
    from giveaway_entries where giveaway_id = v_g.id and extrasa_la is null;
  if v_eligibile = 0 then raise exception 'fara_participari'; end if;
  update giveaway_entries set inlocuita_la = now()
   where giveaway_id = v_g.id and extrasa_la is not null and inlocuita_la is null;
  update giveaways
     set confirmat_la = null, castigator_nume = null,
         castigator_instagram = null, castigator_extras_la = null
   where id = v_g.id;
  select id into v_ales
    from giveaway_entries
   where giveaway_id = v_g.id and extrasa_la is null
   order by gen_random_uuid()
   limit 1;
  update giveaway_entries set extrasa_la = now() where id = v_ales;
  insert into admin_events (tip, detaliu)
  values ('giveaway_extragere', jsonb_build_object(
    'giveaway', v_g.slug, 'participare', v_ales, 'din', v_eligibile
  ));
  return v_ales;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_extrage_verificat(p_token uuid, p_giveaway_id uuid, p_extras_id uuid, p_confirmat boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_confirmat boolean;
  v_extras_id uuid;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;

  select confirmat_la is not null into v_confirmat
  from runlift.giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;

  select id into v_extras_id
  from runlift.giveaway_entries
  where giveaway_id = p_giveaway_id and extrasa_la is not null and inlocuita_la is null;

  if v_extras_id is distinct from p_extras_id or v_confirmat is distinct from p_confirmat then
    raise exception 'giveaway_extragere_schimbata';
  end if;

  return runlift.admin_giveaway_extrage(p_token, p_giveaway_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_incheie(p_token uuid, p_giveaway_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_g      giveaways%rowtype;
  v_total  int;
  v_sterse int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select * into v_g from giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;
  if v_g.incheiat_la is not null then raise exception 'giveaway_incheiat'; end if;
  if v_g.confirmat_la is null then raise exception 'fara_castigator'; end if;
  select count(*) into v_total from giveaway_entries where giveaway_id = v_g.id;
  delete from giveaway_entries where giveaway_id = v_g.id and not acord_contact;
  get diagnostics v_sterse = row_count;
  update giveaways set incheiat_la = now(), total_participari = v_total where id = v_g.id;
  insert into admin_events (tip, detaliu)
  values ('giveaway_incheiere', jsonb_build_object(
    'giveaway', v_g.slug, 'total', v_total, 'sterse', v_sterse
  ));
  return v_sterse;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_opreste_inscrierile(p_token uuid, p_giveaway_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_g runlift.giveaways%rowtype;
  v_acum timestamptz;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;

  select * into v_g from runlift.giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;

  v_acum := clock_timestamp();
  if v_g.ends_at <= v_acum then return; end if;
  if v_g.ends_at <> 'infinity' then raise exception 'giveaway_cu_termen'; end if;
  if v_acum <= v_g.starts_at then raise exception 'giveaway_neinceput'; end if;

  update runlift.giveaways set ends_at = v_acum where id = v_g.id;
  insert into runlift.admin_events (tip, detaliu)
  values ('giveaway_inscrieri_oprite', jsonb_build_object('giveaway', v_g.slug));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_giveaway_sterge(p_token uuid, p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_giveaway uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  delete from giveaway_entries where id = p_id returning giveaway_id into v_giveaway;
  if v_giveaway is null then raise exception 'participare_inexistenta'; end if;
  insert into admin_events (tip, detaliu)
  values ('giveaway_stergere', jsonb_build_object(
    'giveaway', (select g.slug from giveaways g where g.id = v_giveaway),
    'participare', p_id
  ));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_editions(p_token uuid)
 RETURNS TABLE(editie smallint, participanti integer, asteptare integer, lansare integer, prima timestamp with time zone, ultima timestamp with time zone, este_curenta boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_ed  smallint := current_event_edition();
  v_led smallint := current_launch_edition();
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    with toate as (
      select r.editie from registrations r
      union select w.editie from event_waitlist w
      union select l.editie from launch_notifications l
      union select v_ed
      union select v_led
    )
    select
      t.editie,
      (select count(*)::int from registrations r        where r.editie = t.editie and r.deleted_at is null),
      (select count(*)::int from event_waitlist w       where w.editie = t.editie and w.deleted_at is null),
      (select count(*)::int from launch_notifications l where l.editie = t.editie),
      (select min(r.created_at) from registrations r    where r.editie = t.editie and r.deleted_at is null),
      (select max(r.created_at) from registrations r    where r.editie = t.editie and r.deleted_at is null),
      t.editie = v_ed
    from toate t
    where t.editie is not null
    order by t.editie asc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_email_log(p_token uuid, p_editie integer DEFAULT NULL::integer, p_limit integer DEFAULT 500, p_cu_text boolean DEFAULT true)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, email text, nume text, subiect text, text_email text, mod text, audienta text, sablon text, status text, provider_status integer, eroare text, editie smallint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_ed    smallint := coalesce(p_editie::smallint, current_event_edition());
  v_limit int      := least(greatest(coalesce(p_limit, 500), 1), 2000);
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select e.id, e.created_at, e.email, e.nume, e.subiect,
           case when coalesce(p_cu_text, true) then e.text_email else '' end,
           e.mod, e.audienta, e.sablon, e.status, e.provider_status, e.eroare, e.editie
    from email_log e where e.editie = v_ed
    order by e.created_at desc
    limit v_limit;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_email_templates(p_token uuid)
 RETURNS TABLE(cheie text, subiect text, text_email text, actualizat_la timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query select t.cheie, t.subiect, t.text_email, t.actualizat_la from email_templates t order by t.cheie;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_events(p_token uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, tip text, detaliu jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select e.id, e.created_at, e.tip, e.detaliu
    from admin_events e
    -- Urma scrierilor din ecranele grupului rămâne în tabel (cine a făcut ce),
    -- dar nu ocupă locurile fluxului edițiilor.
    where e.tip not like 'sala\_%'
    order by e.created_at desc
    limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_launch_notifications(p_token uuid)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, nume text, prenume text, email text, telefon text, editie smallint, sursa text, confirmat_la timestamp with time zone, dezabonat_la timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select l.id, l.created_at, l.nume, l.prenume, l.email, l.telefon, l.editie,
           l.sursa, l.confirmat_la, l.dezabonat_la
    from launch_notifications l order by l.created_at asc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_registrations(p_token uuid, p_editie integer DEFAULT NULL::integer)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, nume text, telefon text, email text, echipa text, editie smallint, dezabonat_la timestamp with time zone, token_renunt uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint := coalesce(p_editie::smallint, current_event_edition());
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select r.id, r.created_at, r.nume, r.telefon, r.email, r.echipa, r.editie,
           r.dezabonat_la, r.token_renunt
    from registrations r
    where r.editie = v_ed and r.deleted_at is null
    order by r.created_at asc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_training_reels(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  return coalesce(
    (select jsonb_agg(
       jsonb_build_object(
         'id', r.id,
         'numar', r.numar,
         'youtube', r.youtube_id,
         'caption', r.caption,
         'url', r.url,
         'vizibil', r.vizibil
       )
       order by r.numar
     )
     from training_reels r),
    '[]'::jsonb
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_waitlist(p_token uuid, p_editie integer DEFAULT NULL::integer)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, nume text, telefon text, email text, editie smallint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint := coalesce(p_editie::smallint, current_event_edition());
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return query
    select w.id, w.created_at, w.nume, w.telefon, w.email, w.editie
    from event_waitlist w
    where w.editie = v_ed and w.deleted_at is null
    order by w.created_at asc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_list_weekly_workout(p_token uuid)
 RETURNS TABLE(id uuid, numar integer, status text, titlu text, corp text, vizibil boolean, creat_la timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  return query
    select w.id, w.numar, w.status, w.titlu, w.corp, w.vizibil, w.creat_la
    from weekly_workout w
    order by w.numar asc, w.creat_la desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_login(p_username text, p_password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  organizer runlift.admin_users;
  attempt runlift.admin_login_attempts;
  session_id uuid;
  failures integer;
  started timestamptz := clock_timestamp();
begin
  -- Serialize checks per organizer, including the first failed attempt.
  select * into organizer from runlift.admin_users where username=p_username and member_id is null for update;
  if not found then
    perform pg_sleep(1);
    return null;
  end if;
  select * into attempt from runlift.admin_login_attempts where username=p_username;
  if attempt.locked_until > now() then
    perform pg_sleep(1);
    return null;
  end if;
  if nullif(p_password,'') is null or extensions.crypt(p_password,organizer.password_hash)
     is distinct from organizer.password_hash then
    failures := case when attempt.locked_until is null and attempt.updated_at > now()-interval '15 minutes'
      then attempt.failed_count+1 else 1 end;
    insert into runlift.admin_login_attempts(username,failed_count,locked_until,updated_at)
      values(p_username,failures,case when failures>=5 then now()+interval '15 minutes' end,now())
      on conflict(username) do update set failed_count=excluded.failed_count,
        locked_until=excluded.locked_until,updated_at=excluded.updated_at;
    perform pg_sleep(greatest(0,1-extract(epoch from clock_timestamp()-started)));
    return null;
  end if;
  -- Upgrade legacy bcrypt costs only after verifying the password.
  if split_part(organizer.password_hash,'$',3)::int < 11 then
    update runlift.admin_users set password_hash=extensions.crypt(p_password,extensions.gen_salt('bf',11))
      where id=organizer.id;
  end if;
  delete from runlift.admin_login_attempts where username=p_username;
  delete from runlift.admin_sessions where expires_at <= now();
  insert into runlift.admin_sessions(user_id) values(organizer.id) returning token into session_id;
  return session_id;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_logout(p_token uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
  delete from admin_sessions where token = p_token;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_move_training_reel(p_token uuid, p_id uuid, p_directie integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_numar int;
  v_vecin int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_directie is null or p_directie not in (-1, 1) then raise exception 'directie_invalida'; end if;

  select r.numar into v_numar from training_reels r where r.id = p_id;
  if v_numar is null then raise exception 'not_found'; end if;

  v_vecin := v_numar + p_directie;
  if not exists (select 1 from training_reels r where r.numar = v_vecin) then return v_numar; end if;

  update training_reels set numar = 0 - v_numar where numar = v_numar;
  update training_reels set numar = v_numar where numar = v_vecin;
  update training_reels set numar = v_vecin where numar = 0 - v_numar;

  insert into admin_events (tip, detaliu)
  values ('reel_move', jsonb_build_object('id', p_id, 'din', v_numar, 'in', v_vecin));
  return v_vecin;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_move_weekly_workout(p_token uuid, p_id uuid, p_directie integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_numar int;
  v_vecin int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_directie is null or p_directie not in (-1, 1) then
    raise exception 'directie_invalida';
  end if;

  select w.numar into v_numar from weekly_workout w
  where w.id = p_id and w.status = 'published';
  if v_numar is null then raise exception 'not_found'; end if;

  v_vecin := v_numar + p_directie;

  if not exists (select 1 from weekly_workout w where w.numar = v_vecin) then
    return v_numar;
  end if;

  update weekly_workout set numar = 0 - v_numar where numar = v_numar;
  update weekly_workout set numar = v_numar where numar = v_vecin;
  update weekly_workout set numar = v_vecin where numar = 0 - v_numar;

  insert into admin_events (tip, detaliu)
  values ('workout_move', jsonb_build_object('id', p_id, 'din', v_numar, 'in', v_vecin));

  return v_vecin;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_organizer(p_token uuid, p_user uuid, p_action text, p_password text, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor runlift.admin_users;
  target runlift.member_accounts;
  proof uuid;
  delegated bigint;
begin
  select a.* into actor from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
    where s.token=p_token and s.expires_at>now() and a.member_id is null for update of a;
  if not found then raise exception 'invalid_token'; end if;
  if p_action='owners' then
    return (select jsonb_agg(jsonb_build_object('username',a.username,'self',a.id=actor.id,
      'google',exists(select from runlift.google_admin_links g join runlift.organizer_google_access w
        on w.user_id=g.user_id and w.subject=g.subject where g.user_id=a.id)) order by a.id)
      from runlift.admin_users a where a.member_id is null);
  end if;
  if p_action is null or p_action not in ('grant_admin','revoke_admin','allow_google') then raise exception 'action_invalid'; end if;
  proof := runlift.admin_login(actor.username,p_password);
  if proof is null then return jsonb_build_object('error','password'); end if;
  delete from runlift.admin_sessions where token=proof;
  select * into target from runlift.member_accounts where user_id=p_user and member_email=p_email for update;
  if not found then raise exception 'account_changed'; end if;
  select id into delegated from runlift.admin_users where member_id=p_user for update;
  if p_action='revoke_admin' then
    if delegated is null then raise exception 'account_changed'; end if;
    delete from runlift.admin_sessions where user_id=delegated;
    delete from runlift.admin_users where id=delegated;
  else
    if delegated is not null or exists(select from runlift.organizer_google_access where subject=target.google_subject)
      then raise exception 'account_changed'; end if;
    if p_action='allow_google' then
      -- An owner may preapprove only their own pairing. The Google proof and
      -- password are still required at /admin before the first Google login.
      if target.google_subject is null then raise exception 'google_required'; end if;
      insert into runlift.organizer_google_access(user_id,subject) values(actor.id,target.google_subject);
    else
      if not exists(select from runlift.member_passwords where user_id=p_user) then raise exception 'password_required'; end if;
      insert into runlift.admin_users(username,password_hash,member_id) values('member-'||p_user,'!',p_user);
    end if;
  end if;
  perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  return jsonb_build_object('saved',true);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_promote_waitlist(p_token uuid, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_w runlift.event_waitlist; v_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select * into v_w from event_waitlist where id = p_id and deleted_at is null;
  if v_w.id is null then raise exception 'not_found'; end if;
  perform set_config('runlift.guard_bypass', '1', true);
  insert into registrations (nume, telefon, email, data_nasterii, acord, editie)
  values (trim(v_w.nume), trim(v_w.telefon), lower(trim(v_w.email)), v_w.data_nasterii, true, v_w.editie)
  on conflict (lower(email), editie) where deleted_at is null do nothing
  returning id into v_id;
  delete from event_waitlist where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_promote', jsonb_build_object(
    'id', v_id, 'nume', v_w.nume, 'email', lower(trim(v_w.email)), 'editie', v_w.editie));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_publish_event_config(p_token uuid, p_editie integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id uuid;
  v_config jsonb;
  v_deadline timestamptz;
  v_ascunde_inscrierea boolean;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select c.id, c.config into v_id, v_config
  from event_config c
  where c.editie = p_editie::smallint and c.status = 'draft';

  if v_id is null then raise exception 'no_draft'; end if;

  perform event_config_validate(v_config);

  v_deadline := ((v_config ->> 'registrationDeadline') || (v_config ->> 'tz'))::timestamptz;
  select coalesce(bool_or(not (s ->> 'visible')::boolean), false)
    into v_ascunde_inscrierea
  from jsonb_array_elements(v_config -> 'layout') s
  where s ->> 'key' = 'registration';

  if v_ascunde_inscrierea and v_deadline > now() then
    raise exception 'registration_hidden_while_open: inscrierile sunt deschise pana la %', v_deadline;
  end if;

  update event_config set status = 'superseded'
    where status = 'published' and id <> v_id;
  update event_config set status = 'published', published_at = now()
    where id = v_id;

  perform scrie_scalarele_editiei(v_config);

  insert into admin_events (tip, detaliu)
  values ('config_publish', jsonb_build_object(
    'id', v_id, 'editie', p_editie, 'config', v_config));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_read_online_program(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saved runlift.online_program%rowtype;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  select * into v_saved from runlift.online_program where id = 1;
  return jsonb_build_object(
    'revision', coalesce(v_saved.revision, 0),
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  );
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_read_site_page(p_token uuid, p_page text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saved runlift.site_pages%rowtype;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting', 'group', 'about', 'training', 'online') then raise exception 'page_invalid'; end if;

  select * into v_saved from runlift.site_pages where page = p_page;
  return jsonb_build_object(
    'revision', coalesce(v_saved.revision, 0),
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  ) || case
    when p_page = 'group' then jsonb_build_object('homepage_mode',
      coalesce((select homepage_mode from runlift.homepage_settings where id = 1), 'community'))
    when p_page in ('launch', 'waiting') then jsonb_build_object(
      'trial_first', coalesce((select trial_first from runlift.homepage_settings where id = 1), false),
      'legacy_draft', coalesce(v_saved.legacy_draft, false),
      'legacy_published', coalesce(v_saved.legacy_published, false))
    else '{}'::jsonb end;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_replay_anunt_lookup(p_token uuid, p_log_id uuid)
 RETURNS TABLE(ok boolean, motiv text, email text, nume text, subiect text, text_email text, token_unsub uuid, editie smallint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_log runlift.email_log;
  v_dest record;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select * into v_log from email_log where id = p_log_id;
  if v_log.id is null then
    return query select false, 'jurnal_lipsa', null::text, null::text, null::text,
                        null::text, null::uuid, null::smallint;
    return;
  end if;

  if v_log.mod <> 'anunt' then
    return query select false, 'mod_exclus', v_log.email, v_log.nume, null::text,
                        null::text, null::uuid, v_log.editie;
    return;
  end if;

  select * into v_dest
    from anunt_recipients('{}') a
   where lower(btrim(a.email)) = lower(btrim(v_log.email));

  if not found then
    if exists (
      select 1 from registrations r
       where lower(btrim(r.email)) = lower(btrim(v_log.email)) and r.dezabonat_la is not null
      union all
      select 1 from launch_notifications l
       where lower(btrim(l.email)) = lower(btrim(v_log.email)) and l.dezabonat_la is not null
    ) then
      return query select false, 'dezabonat', v_log.email, v_log.nume, null::text,
                          null::text, null::uuid, v_log.editie;
    else
      return query select false, 'nu_mai_e_in_audienta', v_log.email, v_log.nume, null::text,
                          null::text, null::uuid, v_log.editie;
    end if;
    return;
  end if;

  return query select true, null::text, v_dest.email, v_dest.nume, v_log.subiect,
                      v_log.text_email, v_dest.token_unsub, v_log.editie;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_replay_lookup(p_token uuid, p_log_id uuid)
 RETURNS TABLE(ok boolean, motiv text, mod text, sablon text, audienta text, email text, nume text, token_renunt uuid, token_unsub uuid, editie smallint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_log    runlift.email_log;
  v_sablon text;
  v_r      runlift.registrations;
  v_email  text;
  v_nume   text;
  v_unsub  uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select * into v_log from email_log where id = p_log_id;
  if v_log.id is null then
    return query select false, 'jurnal_lipsa', null::text, null::text, null::text,
                        null::text, null::text, null::uuid, null::uuid, null::smallint;
    return;
  end if;

  if v_log.mod not in ('confirm', 'promoted', 'broadcast') then
    return query select false, 'mod_exclus', v_log.mod, null::text, v_log.audienta,
                        v_log.email, v_log.nume, null::uuid, null::uuid, v_log.editie;
    return;
  end if;

  v_sablon := case v_log.mod
    when 'confirm'  then 'bulk_participant_confirmare'
    when 'promoted' then 'bulk_waitlist_promovare'
    else v_log.sablon
  end;
  if v_sablon is null then
    return query select false, 'sablon_necunoscut', v_log.mod, null::text, v_log.audienta,
                        v_log.email, v_log.nume, null::uuid, null::uuid, v_log.editie;
    return;
  end if;

  -- Audiența „asteptare" a unei difuzări NU e `event_waitlist`:
  -- `waitlist_recipients()` citește `launch_notifications` (confirmați,
  -- nedezabonați). Sunt două tabele cu populații diferite.
  if v_log.mod = 'broadcast' and v_log.audienta = 'asteptare' then
    select l.email,
           trim(coalesce(l.prenume, '') || ' ' || coalesce(l.nume, '')),
           l.token_unsub
      into v_email, v_nume, v_unsub
      from launch_notifications l
     where lower(l.email) = lower(v_log.email)
       and l.confirmat_la is not null
       and l.dezabonat_la is null
     limit 1;
    if v_email is null then
      return query select false, 'destinatar_lipsa', v_log.mod, v_sablon, v_log.audienta,
                          v_log.email, v_log.nume, null::uuid, null::uuid, v_log.editie;
      return;
    end if;
    return query select true, null::text, v_log.mod, v_sablon, v_log.audienta,
                        v_email, v_nume, null::uuid, v_unsub, v_log.editie;
    return;
  end if;

  select * into v_r
    from registrations r
   where r.editie = v_log.editie and lower(r.email) = lower(v_log.email)
     and r.deleted_at is null
   limit 1;
  if v_r.id is null then
    return query select false, 'destinatar_lipsa', v_log.mod, v_sablon, v_log.audienta,
                        v_log.email, v_log.nume, null::uuid, null::uuid, v_log.editie;
    return;
  end if;

  -- Filtrul de dezabonare al difuzării, aplicat și la rejucare.
  if v_log.mod = 'broadcast' and v_r.dezabonat_la is not null then
    return query select false, 'dezabonat', v_log.mod, v_sablon, v_log.audienta,
                        v_log.email, v_log.nume, null::uuid, null::uuid, v_log.editie;
    return;
  end if;

  return query select true, null::text, v_log.mod, v_sablon, v_log.audienta,
                      v_r.email, v_r.nume, v_r.token_renunt, v_r.token_unsub, v_r.editie;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_restore_event_config(p_token uuid, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_config jsonb; v_editie smallint;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select c.config, c.editie into v_config, v_editie
  from event_config c where c.id = p_id;
  if v_config is null then raise exception 'not_found'; end if;

  perform event_config_validate(v_config);

  update event_config set status = 'superseded'
    where status = 'published' and id <> p_id;
  update event_config set status = 'published', published_at = now()
    where id = p_id;

  perform scrie_scalarele_editiei(v_config);

  insert into admin_events (tip, detaliu)
  values ('config_restore', jsonb_build_object(
    'id', p_id, 'editie', v_editie, 'config', v_config));

  return p_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_restore_weekly_workout(p_token uuid, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_numar int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select w.numar into v_numar from weekly_workout w where w.id = p_id;
  if v_numar is null then raise exception 'not_found'; end if;

  update weekly_workout set status = 'superseded'
    where status = 'published' and numar = v_numar and id <> p_id;
  update weekly_workout set status = 'published' where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('workout_restore', jsonb_build_object('id', p_id, 'numar', v_numar));

  return p_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_birthdays_status(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('member_id', m.id, 'source', p.source) order by m.id)
    from public.members m
    join public.telegram_birthday_preferences p on p.telegram_user_id = m.telegram_user_id
    where p.day is not null
  ), '[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_comanda(p_token uuid, p_actiune text, p_html text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id uuid;
  v_html text := btrim(coalesce(p_html, ''));
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_actiune is null or p_actiune not in ('send_poll', 'send_summary', 'send_reminder', 'send_message') then
    raise exception 'comanda_necunoscuta';
  end if;
  if p_actiune = 'send_message' then
    if char_length(v_html) = 0 then raise exception 'mesaj_gol'; end if;
    -- Limita fermă a Telegram pentru `sendMessage`.
    if char_length(v_html) > 4096 then raise exception 'mesaj_prea_lung'; end if;
  end if;

  -- Sondajul și reminderul sunt despre antrenamentul de mâine. Pentru o zi
  -- anulată botul nu trimite nimic, dar comanda ar fi ieșit „făcută".
  if p_actiune in ('send_poll', 'send_reminder') and exists (
    select 1 from public.training_sessions
     where session_date = sala_azi() + 1 and status = 'cancelled'
  ) then
    raise exception 'antrenament_anulat';
  end if;

  -- O a doua apăsare cât prima încă așteaptă nu mai pune nimic în coadă: botul
  -- ar trimite de două ori. Mesajul liber e altceva la fiecare apăsare.
  if p_actiune <> 'send_message' then
    select b.id into v_id from public.bot_actions b
     where b.action = p_actiune and b.status = 'pending'
     order by b.created_at desc limit 1;
    if v_id is not null then return v_id; end if;
  end if;

  insert into public.bot_actions (action, payload)
  values (p_actiune, case when p_actiune = 'send_message' then jsonb_build_object('html', v_html) end)
  returning id into v_id;

  perform sala_jurnal(p_token, 'sala_comanda', jsonb_build_object('actiune', p_actiune, 'comanda', v_id));
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_date(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_de_la date := sala_azi() - 800;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  return jsonb_build_object(
    'azi', sala_azi(),
    'config', (
      select to_jsonb(c) from public.bot_config c where c.id = 1
    ),
    'membri', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'full_name', m.full_name, 'status', m.status, 'is_admin', m.is_admin,
        'telegram_user_id', m.telegram_user_id, 'telegram_username', m.telegram_username,
        'bot_dm_enabled', m.bot_dm_enabled, 'join_date', m.join_date,
        'telegram_membership', coalesce(g.state, 'unknown'),
        'telegram_checked_at', g.observed_at, 'telegram_check_failed', coalesce(g.check_failed, false)
      ) order by m.full_name)
      from public.members m
      left join public.telegram_group_memberships g on g.telegram_user_id = m.telegram_user_id
    ), '[]'::jsonb),
    'antrenamente', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'session_date', t.session_date, 'starts_at', to_char(t.starts_at, 'HH24:MI'),
        'location', t.location, 'status', t.status, 'poll_sent', t.poll_message_id is not null,
        'poll_roster', t.poll_roster
      ) order by t.session_date desc)
      from public.training_sessions t where t.session_date >= v_de_la
    ), '[]'::jsonb),
    'raspunsuri', coalesce((
      select jsonb_agg(jsonb_build_object(
        'session_id', a.session_id, 'member_id', a.member_id, 'response', a.response,
        'is_first_training', a.is_first_training, 'responded_at', a.responded_at
      ) order by a.responded_at desc)
      from public.attendance a
      join public.training_sessions t on t.id = a.session_id
      where t.session_date >= v_de_la
    ), '[]'::jsonb),
    'necunoscuti', coalesce((
      select jsonb_agg(jsonb_build_object(
        'telegram_user_id', n.telegram_user_id, 'username', n.username,
        'first_name', n.first_name, 'last_name', n.last_name, 'created_at', n.created_at
      ) order by n.created_at desc)
      from public.telegram_unmatched n
      left join public.telegram_group_memberships g on g.telegram_user_id = n.telegram_user_id
      where coalesce(g.state, 'unknown') not in ('left', 'kicked')
        and not exists (select 1 from public.members m where m.telegram_user_id = n.telegram_user_id)
    ), '[]'::jsonb),
    'comenzi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'action', b.action, 'member_id', b.member_id, 'status', b.status,
        'reviewed_at', b.reviewed_at, 'result', b.result, 'created_at', b.created_at, 'processed_at', b.processed_at,
        'sursa', b.payload ->> 'sursa', 'organizator', b.payload ->> 'organizator',
        'data', b.payload ->> 'data'
      ) order by b.created_at desc)
      from (select * from public.bot_actions order by created_at desc limit 30) b
    ), '[]'::jsonb),
    -- Ultima scoatere a fiecărui membru, oricât de veche: o scoatere eșuată
    -- trebuie să rămână la vedere până e reîncercată.
    'scoateri', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'action', b.action, 'member_id', b.member_id, 'status', b.status,
        'reviewed_at', b.reviewed_at, 'result', b.result, 'created_at', b.created_at, 'processed_at', b.processed_at
      ) order by b.created_at desc)
      from (
        select distinct on (k.member_id) k.*
          from public.bot_actions k
         where k.action = 'kick_member' and k.member_id is not null
         order by k.member_id, k.created_at desc
      ) b
    ), '[]'::jsonb)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_donations(p_token uuid, p_month date, p_change jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return runlift.donations(p_month,p_change);
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid, p_message text DEFAULT NULL::text, p_expected_telegram_user_id bigint DEFAULT NULL::bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_marcheaza_verificat(p_token uuid, p_comanda uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_status text; v_reviewed timestamptz;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select status, reviewed_at into v_status, v_reviewed from public.bot_actions where id = p_comanda for update;
  if not found then raise exception 'comanda_inexistenta'; end if;
  if v_status <> 'failed' then raise exception 'comanda_neesuata'; end if;
  if v_reviewed is not null then return; end if;
  update public.bot_actions set reviewed_at = now() where id = p_comanda;
  perform runlift.sala_jurnal(p_token, 'sala_comanda_verificata', jsonb_build_object('comanda', p_comanda));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_membru_din_cont(p_token uuid, p_telegram_id bigint, p_nume text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_n public.telegram_unmatched;
  v_nume text;
  v_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select * into v_n from public.telegram_unmatched where telegram_user_id = p_telegram_id;
  if v_n.telegram_user_id is null then raise exception 'cont_inexistent'; end if;
  if exists (select 1 from public.members where telegram_user_id = p_telegram_id) then
    raise exception 'telegram_deja_legat';
  end if;

  v_nume := left(btrim(regexp_replace(coalesce(p_nume, ''), '\s+', ' ', 'g')), 80);
  if char_length(v_nume) < 2 then
    v_nume := coalesce('@' || v_n.username, 'Membru nou');
  end if;

  insert into public.members (full_name, status, telegram_user_id, telegram_username, bot_dm_enabled)
  values (v_nume, 'active', v_n.telegram_user_id, v_n.username, false)
  returning id into v_id;
  delete from public.telegram_unmatched where telegram_user_id = p_telegram_id;

  perform sala_jurnal(p_token, 'sala_membru_nou', jsonb_build_object('membru', v_id, 'nume', v_nume));
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_porneste_bot(p_token uuid, p_pornit boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_pornit is null then raise exception 'config_invalid'; end if;
  -- Fără rând de setări, un `update` n-ar schimba nimic, iar ecranul ar spune
  -- totuși „Botul e oprit". Rândul nou primește valorile implicite ale
  -- coloanelor — aceleași pe care botul le folosește când nu găsește rândul.
  insert into public.bot_config (id, enabled, updated_at) values (1, p_pornit, now())
  on conflict (id) do update set enabled = excluded.enabled, updated_at = excluded.updated_at;
  perform sala_jurnal(p_token, 'sala_pornire', jsonb_build_object('pornit', p_pornit));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_read_birthday(p_token uuid, p_membru uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_telegram_id bigint;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select telegram_user_id into v_telegram_id from public.members where id = p_membru;
  if not found then raise exception 'membru_inexistent'; end if;
  if v_telegram_id is null then raise exception 'fara_telegram'; end if;
  return public.telegram_birthday_preference(v_telegram_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_rezumat(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_urm public.training_sessions;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select * into v_urm from public.training_sessions t
   where t.session_date >= sala_azi()
   order by t.session_date limit 1;

  return jsonb_build_object(
    'azi', sala_azi(),
    'pornit', (select c.enabled from public.bot_config c where c.id = 1),
    'poll_days', (select c.poll_days from public.bot_config c where c.id = 1),
    'poll_time', (select c.poll_time from public.bot_config c where c.id = 1),
    'urmatorul', case when v_urm.id is null then null else jsonb_build_object(
      'session_date', v_urm.session_date,
      'starts_at', to_char(v_urm.starts_at, 'HH24:MI'),
      'location', v_urm.location,
      'status', v_urm.status,
      'poll_sent', v_urm.poll_message_id is not null,
      'vin', (select count(*) from public.attendance a where a.session_id = v_urm.id and a.response = 'yes'),
      'nu_vin', (select count(*) from public.attendance a where a.session_id = v_urm.id and a.response = 'no')
    ) end
  );
end;
$function$
;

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

CREATE OR REPLACE FUNCTION runlift.admin_sala_salveaza_membru(p_token uuid, p_membru uuid, p_nume text, p_telegram_id bigint, p_telegram_user text, p_status text, p_admin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_nume text := btrim(regexp_replace(coalesce(p_nume, ''), '\s+', ' ', 'g'));
  v_user text := nullif(regexp_replace(btrim(coalesce(p_telegram_user, '')), '^@', ''), '');
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if not exists (select 1 from public.members where id = p_membru) then raise exception 'membru_inexistent'; end if;
  if char_length(v_nume) < 2 or char_length(v_nume) > 80 then raise exception 'nume_invalid'; end if;
  if p_telegram_id is not null and (p_telegram_id < 100 or p_telegram_id > 999999999999999) then
    raise exception 'telegram_invalid';
  end if;
  if v_user is not null and v_user !~ '^[A-Za-z0-9_]{1,40}$' then raise exception 'utilizator_invalid'; end if;
  if p_status is null or p_status not in ('active', 'paused', 'cancelled') then raise exception 'status_invalid'; end if;
  if p_admin is null then raise exception 'status_invalid'; end if;
  if p_telegram_id is not null and exists (
    select 1 from public.members where telegram_user_id = p_telegram_id and id <> p_membru
  ) then
    raise exception 'telegram_deja_legat';
  end if;

  update public.members set
    full_name = v_nume,
    telegram_user_id = p_telegram_id,
    telegram_username = v_user,
    status = p_status,
    is_admin = p_admin
  where id = p_membru;

  perform sala_jurnal(p_token, 'sala_membru', jsonb_build_object('membru', p_membru, 'nume', v_nume));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_scoate_din_grup(p_token uuid, p_membru uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  v_id := public.queue_telegram_kick(p_membru, null, null, null, null);
  perform runlift.sala_jurnal(p_token, 'sala_scoatere', jsonb_build_object('membru', p_membru, 'comanda', v_id));
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_set_birthday(p_token uuid, p_membru uuid, p_telegram_id bigint, p_day integer, p_month integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_telegram_id bigint;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select telegram_user_id into v_telegram_id from public.members where id = p_membru for update;
  if not found then raise exception 'membru_inexistent'; end if;
  if v_telegram_id is null then raise exception 'fara_telegram'; end if;
  if v_telegram_id is distinct from p_telegram_id then raise exception 'cont_telegram_schimbat'; end if;
  if not public.telegram_birthday_date_valid(p_day, p_month) then raise exception 'birthday_invalid'; end if;

  insert into public.telegram_birthday_preferences (telegram_user_id, day, month, source, import_blocked)
  values (v_telegram_id, p_day, p_month, case when p_day is not null then 'manual' end, p_day is null)
  on conflict (telegram_user_id) do update set
    day = excluded.day, month = excluded.month, source = excluded.source, import_blocked = excluded.import_blocked,
    revision = telegram_birthday_preferences.revision + 1;
  if p_day is null then
    update public.telegram_member_profiles set birth_day = null, birth_month = null, birthday_greeting = false
    where telegram_user_id = v_telegram_id;
  end if;
  return public.telegram_birthday_preference(v_telegram_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_set_prezenta(p_token uuid, p_sesiune uuid, p_membru uuid, p_raspuns text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_primul boolean := false;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_raspuns is null or p_raspuns not in ('yes', 'no', 'clear') then
    raise exception 'raspuns_invalid';
  end if;
  if not exists (select 1 from public.training_sessions where id = p_sesiune) then
    raise exception 'antrenament_inexistent';
  end if;
  if not exists (select 1 from public.members where id = p_membru) then
    raise exception 'membru_inexistent';
  end if;

  if p_raspuns = 'clear' then
    delete from public.attendance where session_id = p_sesiune and member_id = p_membru;
  else
    if p_raspuns = 'yes' then
      v_primul := not exists (
        select 1 from public.attendance
         where member_id = p_membru and response = 'yes' and session_id <> p_sesiune
      );
    end if;
    insert into public.attendance (session_id, member_id, response, is_first_training, responded_at)
    values (p_sesiune, p_membru, p_raspuns, v_primul, now())
    on conflict (session_id, member_id) do update
      set response = excluded.response,
          is_first_training = excluded.is_first_training,
          responded_at = excluded.responded_at;
  end if;

  insert into public.attendance_log (session_id, member_id, response, source)
  values (p_sesiune, p_membru, p_raspuns, 'manual');

  perform sala_jurnal(p_token, 'sala_prezenta',
    jsonb_build_object('sesiune', p_sesiune, 'membru', p_membru, 'raspuns', p_raspuns));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_seteaza_antrenament(p_token uuid, p_data date, p_anulat boolean, p_motiv text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_alb constant text := E' \t\r\n';
  v_motiv text := nullif(btrim(coalesce(p_motiv, ''), v_alb), '');
  v_stare text;
  v_sondaj bigint;
  v_schimbat boolean;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_data is null or p_anulat is null then raise exception 'data_invalida'; end if;
  if char_length(v_motiv) > 200 then raise exception 'motiv_prea_lung'; end if;

  select t.status, t.poll_message_id into v_stare, v_sondaj
    from public.training_sessions t where t.session_date = p_data;

  if p_anulat then
    -- Ora și locul vin din setările botului, ca la rândul pe care îl creează
    -- botul când trimite sondajul; fără setări, rămân valorile coloanelor.
    insert into public.training_sessions (session_date, status, starts_at, location)
    select p_data, 'cancelled',
           coalesce(c.training_time::time, '06:30'::time),
           coalesce(c.location, 'Parcul Dumitru Râșcanu')
      from (select 1) x
      left join public.bot_config c on c.id = 1
    on conflict (session_date) do update set status = 'cancelled';
    v_schimbat := v_stare is distinct from 'cancelled';
  else
    update public.training_sessions set status = 'scheduled'
     where session_date = p_data and status = 'cancelled';
    v_schimbat := v_stare = 'cancelled';
  end if;

  -- Anunțul îl dă botul, la următorul tic (KTD4). Numai când sondajul e în grup:
  -- altfel nimeni n-a votat și n-are pe cine pomeni.
  if v_schimbat and v_sondaj is not null then
    -- O anulare urmată de reactivare (sau invers) înainte ca botul să golească
    -- coada se anulează reciproc: grupul n-a aflat încă de prima, deci nu află
    -- de niciuna.
    delete from public.bot_actions
     where status = 'pending'
       and action = case when p_anulat then 'reactivate_session' else 'cancel_session' end
       and payload ->> 'data' = p_data::text;
    if not found then
      insert into public.bot_actions (action, payload)
      values (
        case when p_anulat then 'cancel_session' else 'reactivate_session' end,
        jsonb_strip_nulls(jsonb_build_object(
          'data', p_data,
          'motiv', v_motiv,
          'sursa', 'admin',
          'organizator', (
            select u.username from admin_sessions s join admin_users u on u.id = s.user_id
             where s.token = p_token
          )
        ))
      );
    end if;
  end if;

  perform sala_jurnal(p_token, case when p_anulat then 'sala_anulare' else 'sala_reactivare' end,
    jsonb_strip_nulls(jsonb_build_object('data', p_data, 'motiv', v_motiv)));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_nume text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_pastrat is null or p_eliminat is null or p_pastrat = p_eliminat then raise exception 'acelasi_membru'; end if;
  select full_name into v_nume from public.members where id = p_eliminat;
  if v_nume is null or not exists (select 1 from public.members where id = p_pastrat) then
    raise exception 'membru_inexistent';
  end if;

  perform public.merge_members(p_pastrat, p_eliminat);

  perform sala_jurnal(p_token, 'sala_unire',
    jsonb_build_object('pastrat', p_pastrat, 'eliminat', p_eliminat, 'nume_eliminat', v_nume));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_verifica_membri(p_token uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  update public.telegram_group_memberships set next_check_at = now();
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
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
      where l.session_id = p_sesiune and l.source = 'telegram'
        and not m.is_admin and l.response in ('yes', 'no')
    ), '[]'::jsonb)
  );
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_save_email_template(p_token uuid, p_cheie text, p_subiect text, p_text text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if char_length(trim(p_subiect)) = 0 then raise exception 'subiect_gol'; end if;
  if char_length(trim(p_text)) = 0 then raise exception 'text_gol'; end if;
  insert into email_templates (cheie, subiect, text_email, actualizat_la)
  values (p_cheie, p_subiect, p_text, now())
  on conflict (cheie) do update
    set subiect = excluded.subiect, text_email = excluded.text_email, actualizat_la = now();
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_save_event_config_draft(p_token uuid, p_editie integer, p_config jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  perform event_config_validate(p_config);

  insert into event_config (editie, config, status)
  values (p_editie::smallint, p_config, 'draft')
  on conflict (editie) where status = 'draft'
  do update set config = excluded.config, created_at = now()
  returning event_config.id into v_id;

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_save_training_reel(p_token uuid, p_id uuid, p_youtube text, p_caption text, p_url text, p_vizibil boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id uuid;
  v_numar int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  if p_id is null then
    select coalesce(max(r.numar), 0) + 1 into v_numar from training_reels r;
    insert into training_reels (numar, youtube_id, caption, url, vizibil)
    values (v_numar, p_youtube, p_caption, p_url, coalesce(p_vizibil, true))
    returning id into v_id;

    insert into admin_events (tip, detaliu)
    values ('reel_add', jsonb_build_object('id', v_id, 'numar', v_numar, 'youtube', p_youtube));

    return v_id;
  end if;

  update training_reels
  set youtube_id = p_youtube,
      caption = p_caption,
      url = p_url,
      vizibil = coalesce(p_vizibil, true)
  where id = p_id
  returning id, numar into v_id, v_numar;

  if v_id is null then raise exception 'not_found'; end if;

  insert into admin_events (tip, detaliu)
  values ('reel_edit', jsonb_build_object('id', v_id, 'numar', v_numar, 'youtube', p_youtube));

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_save_weekly_workout(p_token uuid, p_id uuid, p_titlu text, p_corp text, p_vizibil boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_numar int;
  v_titlu text;
  v_corp text;
  v_nou_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  if coalesce(p_vizibil, false)
     and char_length(btrim(coalesce(p_corp, ''), E' \t\r\n')) = 0
  then
    raise exception 'workout_empty';
  end if;

  if p_id is null then
    select coalesce(max(w.numar), 0) + 1 into v_numar from weekly_workout w;

    insert into weekly_workout (numar, status, titlu, corp, vizibil)
    values (v_numar, 'published', coalesce(p_titlu, ''), coalesce(p_corp, ''),
            coalesce(p_vizibil, false))
    returning id into v_nou_id;

    insert into admin_events (tip, detaliu)
    values ('workout_save', jsonb_build_object('id', v_nou_id, 'numar', v_numar,
                                               'vizibil', coalesce(p_vizibil, false)));
    return v_nou_id;
  end if;

  select w.numar, w.titlu, w.corp into v_numar, v_titlu, v_corp
  from weekly_workout w where w.id = p_id and w.status = 'published';
  if v_numar is null then raise exception 'not_found'; end if;

  if v_titlu is not distinct from coalesce(p_titlu, '')
     and v_corp is not distinct from coalesce(p_corp, '')
  then
    update weekly_workout set vizibil = coalesce(p_vizibil, false) where id = p_id;
    return p_id;
  end if;

  update weekly_workout set status = 'superseded' where id = p_id;

  insert into weekly_workout (numar, status, titlu, corp, vizibil)
  values (v_numar, 'published', coalesce(p_titlu, ''), coalesce(p_corp, ''),
          coalesce(p_vizibil, false))
  returning id into v_nou_id;

  insert into admin_events (tip, detaliu)
  values ('workout_save', jsonb_build_object('id', v_nou_id, 'numar', v_numar,
                                             'vizibil', coalesce(p_vizibil, false)));
  return v_nou_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_set_coming_soon(p_token uuid, p_show boolean, p_launch_at text, p_next_edition_at text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_vechi_id uuid;
  v_editie smallint;
  v_config jsonb;
  v_nou jsonb;
  v_nou_id uuid;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  select c.id, c.editie, c.config into v_vechi_id, v_editie, v_config
  from event_config c
  where c.status = 'published';

  if v_vechi_id is null then raise exception 'no_published'; end if;

  if p_launch_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$' then
    raise exception 'config_invalid: launchAt trebuie scris ca 2026-08-19T12:00:00, fără fus';
  end if;
  if p_next_edition_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$' then
    raise exception 'config_invalid: nextEditionAt trebuie scris ca 2026-08-29T07:00:00, fără fus';
  end if;

  v_nou := jsonb_set(v_config, '{showComingSoon}', to_jsonb(p_show));
  v_nou := jsonb_set(v_nou, '{launchAt}', to_jsonb(p_launch_at));
  v_nou := jsonb_set(v_nou, '{nextEditionAt}', to_jsonb(p_next_edition_at));

  perform event_config_validate(v_nou);

  update event_config set status = 'superseded' where id = v_vechi_id;

  insert into event_config (editie, config, status, published_at)
  values (v_editie, v_nou, 'published', now())
  returning id into v_nou_id;

  insert into admin_events (tip, detaliu)
  values ('coming_soon_set', jsonb_build_object(
    'id', v_nou_id,
    'editie', v_editie,
    'showComingSoon', p_show,
    'launchAt', p_launch_at,
    'nextEditionAt', p_next_edition_at));

  return v_nou_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text;
  v_limit integer;
  v_crop jsonb;
  v_href text;
  v_hidden_photos jsonb;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' or octet_length(p_settings::text) > 11000
    or not (p_settings ?& array['heading','intro','story','approach','visit','programUrl','schedule','crops'])
    or p_settings - array['heading','intro','story','approach','visit','programUrl','schedule','crops','hiddenPhotos'] <> '{}'::jsonb
    or jsonb_typeof(p_settings->'crops') is distinct from 'object'
    or btrim(p_settings->>'heading') = '' then raise exception 'group_settings_invalid'; end if;

  for v_key, v_limit in select * from (values
    ('heading', 100), ('intro', 560), ('story', 700), ('approach', 700),
    ('visit', 700), ('programUrl', 300), ('schedule', 120)
  ) as limits(key, lim) loop
    if jsonb_typeof(p_settings->v_key) is distinct from 'string' or char_length(p_settings->>v_key) > v_limit then
      raise exception 'group_settings_invalid';
    end if;
  end loop;

  v_href := p_settings->>'programUrl';
  if v_href <> '' and (v_href !~ $url$^/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$$url$
    and v_href !~ $url$^https://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$$url$
    or v_href ~* '^/[^/?#]*%2f' or v_href ~* '%(?:0[0-9a-f]|1[0-9a-f]|20|5c|7f)') then
    raise exception 'group_settings_invalid';
  end if;

  if (select count(*) from jsonb_object_keys(p_settings->'crops')) > 24 then raise exception 'group_settings_invalid'; end if;
  for v_key, v_crop in select * from jsonb_each(p_settings->'crops') loop
    if v_key !~ '^[a-z0-9][a-z0-9-]{0,63}$' or jsonb_typeof(v_crop) is distinct from 'object'
      or not (v_crop ?& array['x','y','zoom']) or v_crop - array['x','y','zoom'] <> '{}'::jsonb
      or exists (select 1 from jsonb_each(v_crop) where jsonb_typeof(value) <> 'number' or value::text !~ '^[0-9]{1,3}$') then
      raise exception 'group_settings_invalid';
    end if;
    if (v_crop->>'x')::integer not between 0 and 100 or (v_crop->>'y')::integer not between 0 and 100
      or (v_crop->>'zoom')::integer not between 100 and 200 then raise exception 'group_settings_invalid'; end if;
  end loop;

  v_hidden_photos := p_settings->'hiddenPhotos';
  if v_hidden_photos is not null then
    if jsonb_typeof(v_hidden_photos) <> 'array' then raise exception 'group_settings_invalid'; end if;
    if jsonb_array_length(v_hidden_photos) > 24
      or exists (select 1 from jsonb_array_elements(v_hidden_photos) as photo(id)
        where jsonb_typeof(id) <> 'string' or id #>> '{}' !~ '^[a-z0-9][a-z0-9-]{0,63}$')
      or (select count(distinct id) from jsonb_array_elements(v_hidden_photos) as photo(id)) <> jsonb_array_length(v_hidden_photos)
    then raise exception 'group_settings_invalid'; end if;
  end if;

  update runlift.group_home_settings
    set settings = p_settings || jsonb_build_object('hiddenPhotos', coalesce(v_hidden_photos, settings->'hiddenPhotos', '[]'::jsonb)),
      revision = revision + 1
    where id = 1 and revision = p_revision;
  if not found then raise exception 'group_settings_conflict'; end if;
  return runlift.public_group_home_settings();
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_set_homepage_giveaway(p_token uuid, p_visible boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_visible is null then raise exception 'config_invalid: vizibilitatea lipsește'; end if;

  insert into runlift.homepage_settings (id, giveaway_visible, updated_at)
  values (1, p_visible, now())
  on conflict (id) do update set giveaway_visible = excluded.giveaway_visible, updated_at = excluded.updated_at;

  insert into runlift.admin_events (tip, detaliu)
  values ('homepage_giveaway_set', jsonb_build_object('giveaway_visible', p_visible));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_set_homepage_mode(p_token uuid, p_mode text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_mode is null or p_mode not in ('community', 'race') then raise exception 'page_invalid'; end if;

  insert into runlift.homepage_settings (id, homepage_mode)
  values (1, p_mode)
  on conflict (id) do update set homepage_mode = excluded.homepage_mode;

  insert into runlift.admin_events (tip, detaliu)
  values ('homepage_mode_changed', jsonb_build_object('mode', p_mode));
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_set_homepage_order(p_token uuid, p_trial_first boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_trial_first is null then raise exception 'config_invalid: ordinea lipsește'; end if;

  insert into homepage_settings (id, trial_first, updated_at)
  values (1, p_trial_first, now())
  on conflict (id) do update set trial_first = excluded.trial_first, updated_at = excluded.updated_at;

  insert into admin_events (tip, detaliu)
  values ('homepage_order_set', jsonb_build_object('trial_first', p_trial_first));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean, p_version integer, p_correction boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; result jsonb;
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 select * into strict b from public.trial_bookings where id=p_booking for update;
 if p_version is null or b.version<>p_version or p_correction is distinct from (b.attendance_at is not null) then raise exception 'trial_stale_booking'; end if;
 result:=public.trial_set_attendance(p_booking,p_attended,'admin:'||(select user_id::text from runlift.admin_sessions where token=p_token),p_correction);
 perform runlift.sala_jurnal(p_token,'trial_attendance',jsonb_build_object('booking',p_booking,'attended',p_attended,'version',p_version,'correction',p_correction));
 return result;
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 raise exception 'trial_refresh_required';
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_config(p_token uuid, p_config jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.trial_config; old_c public.trial_config;
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 insert into public.trial_config(id) values(1) on conflict do nothing;
 select * into c from public.trial_config where id=1 for update;
 old_c:=c;
 select * into c from jsonb_populate_record(c,p_config - 'id' - 'permissions_verified_at' - 'updated_at');
 if c.message_texts is null or jsonb_typeof(c.message_texts)<>'object' then raise exception 'invalid_trial_messages'; end if;
 if exists(select 1 from jsonb_each(c.message_texts) e where e.key <> all(array['self_cancelled','booking_confirmed','reminder','session_changed','organizer_booking','attendance_request','cancelled','organizer_cancelled','continuation','rebook','invite','question','answer','name_prompt','choose_session','no_sessions','awaiting_attendance','question_prompt','question_received','booking_received','continuation_yes','continuation_no']) or jsonb_typeof(e.value)<>'string' or length(trim(e.value #>> '{}'))=0 or length(e.value #>> '{}')>1500) then raise exception 'invalid_trial_messages'; end if;
 if c.bot_username is distinct from old_c.bot_username or c.organizer_telegram_id is distinct from old_c.organizer_telegram_id then c.permissions_verified_at:=null; end if;
 if greatest(length(c.welcome_text),length(c.trial_conditions),length(c.trial_price),length(c.bring_text),length(c.continuation_conditions),length(c.contact_text))>1500 then raise exception 'trial_config_text_too_long'; end if;
 if c.bot_username<>'' and c.bot_username !~ '^[A-Za-z][A-Za-z0-9_]{4,31}$' then raise exception 'invalid_bot_username'; end if;
 if c.enabled and (length(trim(c.welcome_text))=0 or length(trim(c.trial_conditions))=0 or length(trim(c.trial_price))=0
 or length(trim(c.contact_text))=0 or length(trim(c.bring_text))=0 or length(trim(c.continuation_conditions))=0 or c.bot_username=''
 or c.duration_minutes not between 15 and 480 or c.permissions_verified_at is null
 or c.permissions_verified_at<now()-interval '24 hours'
 or not exists(select 1 from public.members where is_admin and telegram_user_id=c.organizer_telegram_id)) then raise exception 'trial_config_incomplete'; end if;
 update public.trial_config set message_texts=c.message_texts,enabled=c.enabled,bot_username=c.bot_username,welcome_text=c.welcome_text,
 trial_conditions=c.trial_conditions,trial_price=c.trial_price,bring_text=c.bring_text,continuation_conditions=c.continuation_conditions,
 duration_minutes=c.duration_minutes,organizer_telegram_id=c.organizer_telegram_id,contact_text=c.contact_text,permissions_verified_at=c.permissions_verified_at,updated_at=now() where id=1;
 perform runlift.sala_jurnal(p_token,'trial_config',jsonb_build_object('enabled',c.enabled));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_data(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 return jsonb_build_object(
 'config',(select to_jsonb(c) from public.trial_config c where id=1),
 'prospects',coalesce((select jsonb_agg(p order by p.created_at desc) from public.trial_prospects p),'[]'),
 'bookings',coalesce((select jsonb_agg(b order by b.created_at desc) from public.trial_bookings b),'[]'),
 'questions',coalesce((select jsonb_agg(q order by q.created_at desc) from public.trial_questions q),'[]'),
 'messages',coalesce((select jsonb_agg(m order by m.created_at desc) from public.trial_messages m),'[]'),
 'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'booking_id',i.booking_id,'expires_at',i.expires_at,'revoked_at',i.revoked_at)) from public.trial_invitations i),'[]'),
 'organizers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'telegram_user_id',telegram_user_id)) from public.members where is_admin and telegram_user_id is not null),'[]'),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'prospect_id',e.prospect_id,'kind',e.kind,'occurred_at',e.occurred_at,'detail',e.detail,'backfilled',e.backfilled) order by e.occurred_at, e.seq) from public.trial_events e),'[]'));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_reply(p_token uuid, p_question uuid, p_response text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 perform public.trial_queue_reply(p_question,p_response);
 perform runlift.sala_jurnal(p_token,'trial_reply',jsonb_build_object('question',p_question));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_trial_retry(p_token uuid, p_message uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
 update public.trial_messages set status='pending',attempts=0,lease_until=null,due_at=now(),result=null where id=p_message and status in ('failed','ambiguous');
 if not found then raise exception 'trial_message_not_retryable'; end if;
 perform runlift.sala_jurnal(p_token,'trial_retry',jsonb_build_object('message',p_message));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text; v_cap int; v_count int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie, nume, email into v_ed, v_nume, v_email
    from registrations where id = p_id and deleted_at is not null;
  if v_ed is null then return; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  if not p_force then
    select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
      into v_cap;
    select count(*) into v_count
      from registrations where editie = v_ed and deleted_at is null;
    if v_count >= v_cap then raise exception 'event_full'; end if;
  end if;

  if exists (
    select 1 from registrations
     where editie = v_ed and lower(email) = lower(v_email)
       and deleted_at is null and id <> p_id
  ) then
    raise exception 'duplicate_email';
  end if;

  update registrations set deleted_at = null where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_undelete', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed, 'fortat', p_force));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text; v_count int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie, nume, email into v_ed, v_nume, v_email
    from event_waitlist where id = p_id and deleted_at is not null;
  if v_ed is null then raise exception 'not_found'; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  if not p_force then
    select count(*) into v_count
      from event_waitlist where editie = v_ed and deleted_at is null;
    if v_count >= waitlist_cap() then raise exception 'waitlist_full'; end if;
  end if;

  if exists (
    select 1 from event_waitlist
     where editie = v_ed and lower(email) = lower(v_email)
       and deleted_at is null and id <> p_id
  ) then
    raise exception 'duplicate_email';
  end if;

  update event_waitlist set deleted_at = null where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_undelete_waitlist', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed, 'fortat', p_force));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_update_registration(p_token uuid, p_id uuid, p_nume text, p_telefon text, p_email text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie into v_ed from registrations where id = p_id and deleted_at is null;
  if v_ed is null then raise exception 'not_found'; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;
  update registrations
    set nume = trim(p_nume), telefon = trim(p_telefon), email = lower(trim(p_email))
    where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_edit', jsonb_build_object(
    'id', p_id, 'nume', trim(p_nume), 'email', lower(trim(p_email)), 'editie', v_ed));
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_write_online_program(p_token uuid, p_revision integer, p_program jsonb, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_publish boolean := p_action = 'publish';
  v_withdraw boolean := p_action = 'withdraw';
  v_revision integer;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_revision is null or p_revision < 0
    or p_action is null or p_action not in ('draft', 'publish', 'withdraw') then
    raise exception 'program_invalid';
  end if;
  if v_withdraw then
    if p_program is not null and p_program <> 'null'::jsonb then raise exception 'program_invalid'; end if;
  elsif runlift.online_program_valid(p_program, v_publish) is not true then
    raise exception 'program_invalid';
  end if;

  if p_revision = 0 and not v_withdraw then
    insert into runlift.online_program (id, revision, draft, published, published_at)
    values (1, 1, p_program, case when v_publish then p_program end, case when v_publish then now() end)
    on conflict (id) do nothing
    returning revision into v_revision;
  else
    update runlift.online_program
    set revision = revision + 1,
        draft = case when v_withdraw then draft else p_program end,
        published = case when v_withdraw then null when v_publish then p_program else published end,
        published_at = case when v_withdraw then null when v_publish then now() else published_at end
    where id = 1 and revision = p_revision
    returning revision into v_revision;
  end if;
  if not found then raise exception 'program_conflict'; end if;

  if p_action <> 'draft' then
    insert into runlift.admin_events (tip, detaliu)
    values (case when v_withdraw then 'online_program_withdrawn' else 'online_program_published' end,
      jsonb_build_object('revision', v_revision));
  end if;
  return runlift.admin_read_online_program(p_token);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.admin_write_site_page(p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean, p_modular boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_native constant text[] := case p_page
    when 'event' then array['format', 'venue', 'registration', 'participants', 'reels', 'training-card']
    when 'launch' then array['trial', 'training-card']
    when 'waiting' then array['training-card', 'trial']
    when 'group' then array['training-card', 'trial', 'group-links']
    when 'about' then array['about-story', 'about-values', 'about-session', 'reels', 'about-visit', 'about-schedule', 'about-news', 'training-card']
    when 'training' then array['workout', 'workout-program', 'trial', 'group-links']
    else '{}'::text[] end;
  v_common constant text[] := array['id', 'kind', 'visible'];
  v_fields constant text[] := array['eyebrow', 'title', 'body', 'label', 'href', 'image', 'variant', 'tone', 'motion'];
  v_whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  v_local_url constant text := $url$^/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$$url$;
  v_https_url constant text := $url$^https://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$$url$;
  v_ids text[] := '{}';
  v_sections text[] := '{}';
  v_block jsonb;
  v_id text;
  v_kind text;
  v_href text;
  v_key text;
  v_limit integer;
  v_saved runlift.site_pages%rowtype;
  v_legacy boolean := p_page in ('launch', 'waiting') and p_modular is not true;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting', 'group', 'about', 'training', 'online')
    or p_revision is null or p_revision < 0 or p_publish is null
    or jsonb_typeof(p_blocks) is distinct from 'array' then
    raise exception 'page_invalid';
  end if;
  if jsonb_array_length(p_blocks) > (case when v_legacy then 16 else 20 end) then raise exception 'page_invalid'; end if;

  for v_block in select value from jsonb_array_elements(p_blocks) loop
    if jsonb_typeof(v_block) is distinct from 'object'
      or jsonb_typeof(v_block->'id') is distinct from 'string'
      or jsonb_typeof(v_block->'kind') is distinct from 'string'
      or jsonb_typeof(v_block->'visible') is distinct from 'boolean' then
      raise exception 'page_invalid';
    end if;
    v_id := v_block->>'id';
    v_kind := v_block->>'kind';
    if v_id !~ '^[A-Za-z0-9_-]{1,64}$' or v_id = any(v_ids) then raise exception 'page_invalid'; end if;
    v_ids := array_append(v_ids, v_id);

    if v_kind = any(v_native) then
      if v_legacy or v_kind = any(v_sections) or (
        v_kind = 'about-story' and (
          v_block - (v_common || array['title','body']) <> '{}'::jsonb
          or (v_block ? 'title' and (jsonb_typeof(v_block->'title') <> 'string' or char_length(v_block->>'title') > 100))
          or (v_block ? 'body' and (jsonb_typeof(v_block->'body') <> 'string' or char_length(v_block->>'body') > 700))
        )
      ) or (v_kind <> 'about-story' and v_block - v_common <> '{}'::jsonb) then
        raise exception 'page_invalid';
      end if;
      v_sections := array_append(v_sections, v_kind);
      continue;
    end if;

    if (p_page = 'online' and v_kind <> 'cta')
      or v_kind not in ('banner', 'copy', 'story', 'cta')
      or not (v_block ?& v_fields)
      or v_block - (v_common || v_fields) <> '{}'::jsonb
      or coalesce(v_block->>'variant', '') not in ('strip', 'split', 'poster')
      or coalesce(v_block->>'tone', '') not in ('dark', 'light', 'accent')
      or coalesce(v_block->>'motion', '') not in ('none', 'reveal', 'slide')
      or (v_block->'image' <> 'null'::jsonb
        and coalesce(v_block->>'image', '') not in ('run', 'lift', 'community', 'hero')) then
      raise exception 'page_invalid';
    end if;

    for v_key, v_limit in
      select * from (values ('eyebrow', 60), ('title', 100), ('body', 700), ('label', 44), ('href', 300)) as limits(key, lim)
    loop
      if jsonb_typeof(v_block->v_key) is distinct from 'string'
        or char_length(v_block->>v_key) > v_limit then
        raise exception 'page_invalid';
      end if;
    end loop;

    v_href := v_block->>'href';
    if v_href <> '' and (
      (v_href !~ v_local_url and v_href !~ v_https_url)
      or v_href ~* '^/[^/?#]*%2f'
      or v_href ~* '%(?:0[0-9a-f]|1[0-9a-f]|20|5c|7f)'
    ) then
      raise exception 'page_invalid';
    end if;

    if p_publish and (v_block->>'visible')::boolean and (
      btrim(v_block->>'title', v_whitespace) = ''
      or (p_page = 'online' and (btrim(v_block->>'eyebrow', v_whitespace) = '' or v_href !~ v_https_url))
      or (p_page <> 'online' and ((btrim(v_block->>'label', v_whitespace) = '') <> (v_href = '')))
    ) then
      raise exception 'page_incomplete';
    end if;
  end loop;

  -- Pe o pagină fără revizie, numai prima inserare reușește. La o pagină
  -- existentă, UPDATE verifică revizia și după așteptarea unui rând blocat.
  if p_revision = 0 then
    insert into runlift.site_pages (page, revision, draft, published, published_at, legacy_draft, legacy_published)
    values (p_page, 1, p_blocks, case when p_publish then p_blocks end, case when p_publish then now() end,
      v_legacy, p_publish and v_legacy)
    on conflict (page) do nothing
    returning * into v_saved;
  else
    update runlift.site_pages
    set revision = revision + 1,
        draft = p_blocks,
        published = case when p_publish then p_blocks else published end,
        published_at = case when p_publish then now() else published_at end,
        legacy_draft = v_legacy, legacy_published = case when p_publish then v_legacy else legacy_published end
    where page = p_page and revision = p_revision and (not v_legacy or legacy_draft)
    returning * into v_saved;
  end if;
  if not found then raise exception 'page_conflict'; end if;

  if p_publish then
    insert into runlift.admin_events (tip, detaliu)
    values ('site_page_published', jsonb_build_object('page', p_page, 'revision', v_saved.revision));
  end if;
  return runlift.admin_read_site_page(p_token, p_page);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.anunt_recipients(p_exclude text[] DEFAULT '{}'::text[])
 RETURNS TABLE(email text, nume text, token_unsub uuid, ultima_editie smallint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with randuri as (
    select lower(btrim(r.email)) as cheie, r.email, r.nume, r.token_unsub, r.editie, r.created_at
      from runlift.registrations r
     where (r.deleted_at is null or r.renuntat_la is not null)
       and nullif(btrim(r.email), '') is not null
  ),
  exclusi as (
    select lower(btrim(x.email)) as cheie
      from runlift.registrations x where x.dezabonat_la is not null
    union
    select lower(btrim(l.email))
      from runlift.launch_notifications l where l.dezabonat_la is not null
    union
    select lower(btrim(c.email))
      from runlift.registrations c
     where c.editie = runlift.current_event_edition() and c.deleted_at is null
    union
    select lower(btrim(e)) from unnest(coalesce(p_exclude, '{}'::text[])) as e
  ),
  ultimele as (
    select distinct on (cheie) cheie, email, nume, token_unsub
      from randuri
     order by cheie, created_at desc
  )
  select u.email,
         u.nume,
         u.token_unsub,
         (select max(r2.editie) from randuri r2 where r2.cheie = u.cheie)::smallint
    from ultimele u
   where not exists (select 1 from exclusi x where x.cheie = u.cheie)
   order by u.nume;
$function$
;

CREATE OR REPLACE FUNCTION runlift.auto_promote_from_waitlist()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_cap int;
  v_w   runlift.event_waitlist;
  v_id  uuid;
begin
  if old.editie <> current_event_edition() then
    return new;
  end if;

  perform set_config('runlift.guard_bypass', '1', true);

  select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
    into v_cap;

  loop
    if (select count(*) from registrations
         where editie = old.editie and deleted_at is null) >= v_cap then
      exit;
    end if;

    select * into v_w
      from event_waitlist
     where editie = old.editie and deleted_at is null
     order by created_at asc
     for update skip locked
     limit 1;
    if v_w.id is null then
      exit;
    end if;

    insert into registrations (nume, telefon, email, data_nasterii, acord, editie)
    values (trim(v_w.nume), trim(v_w.telefon), lower(trim(v_w.email)),
            v_w.data_nasterii, true, v_w.editie)
    on conflict (lower(email), editie) where deleted_at is null do nothing
    returning id into v_id;

    delete from event_waitlist where id = v_w.id;

    if v_id is not null then
      insert into admin_events (tip, detaliu)
      values ('auto_promote', jsonb_build_object(
        'nume', v_w.nume, 'email', lower(trim(v_w.email)), 'editie', v_w.editie));
      begin
        perform net.http_post(
          url := 'https://whyndrjcezmtajbykeil.supabase.co/functions/v1/send-email',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'apikey', 'sb_publishable_SR4wCG4ZsSZYAqobBjUF_g_Xx4pRbHh'
          ),
          body := jsonb_build_object('mode', 'promoted', 'id', v_id::text)
        );
      exception when others then
        null;
      end;

      perform escaladeaza(
        'promovare',
        lower(trim(v_w.email)),
        'Promovare automată de pe lista de așteptare',
        v_w.nume || ' (' || lower(trim(v_w.email)) || ') a urcat de pe lista de așteptare pe '
          || 'lista de participanți, la ediția ' || v_w.editie || '. '
          || 'Emailul către persoană a plecat best-effort — verifică în /admin → Livrare că a ajuns.',
        v_w.editie
      );
      exit;
    end if;
  end loop;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.broadcast_once(p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_inserted int;
begin
  insert into app_config (key, value) values ('once_' || p_key, now()::text)
    on conflict (key) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted > 0;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.broadcast_secret()
 RETURNS text
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select value from runlift.app_config where key = 'broadcast_secret';
$function$
;

CREATE OR REPLACE FUNCTION runlift.claim_donation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  item record;
begin
  update runlift.donation_members set delivery='unknown'
    where delivery='sending' and claimed_at<now()-interval '5 minutes';
  for item in select month,recipient,due_at from runlift.donation_members
    where delivery='queued' and due_at<=now() order by due_at for update skip locked
  loop
    if item.month<>date_trunc('month',runlift.sala_azi())::date or item.due_at<now()-interval '2 hours'
       or not exists(select from runlift.donation_roster() r where r.recipient=item.recipient and r.dm)
    then
      update runlift.donation_members set delivery='failed' where month=item.month and recipient=item.recipient;
      continue;
    end if;
    update runlift.donation_members set delivery='sending',claimed_at=now()
      where month=item.month and recipient=item.recipient and donated_on is null and not excluded;
    if found then
      return jsonb_build_object('month',item.month,'id',item.recipient::text,
        'message',(select message from runlift.donation_months where month=item.month));
    end if;
  end loop;
  return null;
end $function$
;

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
end $function$
;

CREATE OR REPLACE FUNCTION runlift.confirm_lookup(p_id uuid)
 RETURNS TABLE(email text, nume text, token_renunt uuid)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select email, nume, token_renunt from runlift.registrations
  where id = p_id
    and editie = (select value::smallint from runlift.app_config where key = 'current_event_edition')
    and deleted_at is null
    and created_at > now() - interval '15 minutes';
$function$
;

CREATE OR REPLACE FUNCTION runlift.confirm_signup(p_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_confirmat timestamptz;
begin
  select confirmat_la into v_confirmat from launch_notifications where token_confirmare = p_token;
  if not found then return 'invalid'; end if;
  if v_confirmat is not null then return 'deja_confirmat'; end if;
  update launch_notifications set confirmat_la = now() where token_confirmare = p_token;
  return 'confirmat';
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.current_event_edition()
 RETURNS smallint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'runlift', 'pg_temp'
AS $function$
  select coalesce((select value::smallint from runlift.app_config where key='current_event_edition'), 2);
$function$
;

CREATE OR REPLACE FUNCTION runlift.current_launch_edition()
 RETURNS smallint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'runlift', 'pg_temp'
AS $function$
  select coalesce((select value::smallint from runlift.app_config where key = 'current_launch_edition'), 3);
$function$
;

CREATE OR REPLACE FUNCTION runlift.decline_spot(p_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id     uuid;
  v_ed     smallint;
  v_nume   text;
  v_email  text;
  v_sters  timestamptz;
  v_renunt timestamptz;
  v_start  timestamptz;
begin
  select id, editie, nume, email, deleted_at, renuntat_la
    into v_id, v_ed, v_nume, v_email, v_sters, v_renunt
    from registrations where token_renunt = p_token;

  if v_id is null then return 'invalid'; end if;

  if v_sters is not null or v_renunt is not null then
    return 'deja_renuntat';
  end if;

  if v_ed <> current_event_edition() then return 'prea_tarziu'; end if;

  select value::timestamptz into v_start from app_config where key = 'event_start';
  if v_start is not null and now() >= v_start then return 'prea_tarziu'; end if;

  update registrations
     set renuntat_la = now(), deleted_at = now()
   where id = v_id;

  insert into admin_events (tip, detaliu)
  values ('renuntare', jsonb_build_object(
    'id', v_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed));

  return 'renuntat';
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.donation_roster()
 RETURNS TABLE(recipient bigint, name text, dm boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.telegram_user_id, m.full_name, m.bot_dm_enabled
    from public.members m join public.telegram_group_memberships g using (telegram_user_id)
    where m.status='active' and not m.is_admin and m.telegram_user_id>0 and g.state='in_group'
$function$
;

CREATE OR REPLACE FUNCTION runlift.donations(p_month date, p_change jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  today date := runlift.sala_azi();
  current_month date := date_trunc('month',today)::date;
  period date := coalesce(p_month,greatest(date '2027-01-01',current_month));
  default_message text := 'Salut! Dacă dorești să contribui la Run + Lift luna aceasta, poți aduce donația la următorul antrenament. Mulțumim!';
  action text := coalesce(p_change->>'action','read');
  version integer;
  body text;
  received date;
  scheduled date;
  due timestamptz;
  people jsonb;
begin
  if period < date '2027-01-01' or period > current_month + interval '1 month'
     or extract(day from period)<>1 then raise exception 'invalid_month'; end if;

  if action <> 'read' then
    perform pg_advisory_xact_lock(hashtextextended('donations/' || period::text,0));
    select revision into version from runlift.donation_months where month=period for update;
    if coalesce(version,0) is distinct from (p_change->>'revision')::integer then
      raise exception 'stale_register';
    end if;
    if action='sync' and period>=current_month then
      insert into runlift.donation_months(month,message) values(period,default_message) on conflict do nothing;
      insert into runlift.donation_members(month,recipient,name)
        select period,r.recipient,r.name from runlift.donation_roster() r on conflict do nothing;
    elsif version is null then raise exception 'unopened_month';
    elsif action='member' then
      received := (p_change->>'date')::date;
      if received>today or jsonb_typeof(p_change->'excluded') is distinct from 'boolean'
        then raise exception 'invalid_record'; end if;
      update runlift.donation_members set donated_on=received, excluded=(p_change->>'excluded')::boolean,
        delivery=case when delivery='queued' then null else delivery end
        where month=period and recipient=(p_change->>'id')::bigint and delivery is distinct from 'sending';
      if not found then raise exception 'member_unavailable'; end if;
    elsif action='message' and period>=current_month then
      if exists(select from runlift.donation_members where month=period and delivery='queued')
        then raise exception 'cancel_first'; end if;
      update runlift.donation_months set message=btrim(p_change->>'message') where month=period;
    elsif action='remind' and period>=current_month then
      scheduled := (p_change->>'date')::date;
      due := coalesce((scheduled + time '10:00') at time zone 'Europe/Chisinau',now());
      if due<now() or date_trunc('month',coalesce(scheduled,today))::date<>period then
        raise exception 'invalid_schedule'; end if;
      update runlift.donation_members d set due_at=due, delivery='queued', claimed_at=null
        from runlift.donation_roster() r
        where d.month=period and d.recipient=r.recipient and r.dm
          and not d.excluded and d.donated_on is null and (d.delivery is null or d.delivery='failed')
          and jsonb_typeof(p_change->'ids')='array' and (p_change->'ids') ? d.recipient::text;
      if not found then raise exception 'nobody_eligible'; end if;
    elsif action='cancel' then
      update runlift.donation_members set delivery=null,due_at=null where month=period and delivery='queued';
    else raise exception 'invalid_action'; end if;
    update runlift.donation_months set revision=revision+1 where month=period;
  end if;
  select revision,message into version,body from runlift.donation_months where month=period;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.recipient::text,'name',d.name,'date',d.donated_on,'excluded',d.excluded,
      'dm',coalesce(r.dm,false),'delivery',d.delivery,
      'due',case when d.delivery='queued' then to_char(d.due_at at time zone 'Europe/Chisinau','YYYY-MM-DD HH24:MI') end
    ) order by d.name,d.recipient),'[]') into people
    from runlift.donation_members d left join runlift.donation_roster() r on r.recipient=d.recipient
    where d.month=period;
  return jsonb_build_object('month',period,'today',today,'revision',coalesce(version,0),
    'message',coalesce(body,default_message),'members',people,
    'firstSchedule',greatest(period,today + case when (now() at time zone 'Europe/Chisinau')::time >= time '10:00' then 1 else 0 end),
    'newCount',(select count(*) from runlift.donation_roster() r where not exists
      (select from runlift.donation_members d where d.month=period and d.recipient=r.recipient)));
end $function$
;

CREATE OR REPLACE FUNCTION runlift.edition2_recipients()
 RETURNS TABLE(email text, nume text, token_unsub uuid, token_renunt uuid)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select email, nume, token_unsub, token_renunt
  from runlift.registrations
  where editie = (select value::smallint from runlift.app_config where key = 'current_event_edition')
    and dezabonat_la is null
    and deleted_at is null
  order by created_at;
$function$
;

CREATE OR REPLACE FUNCTION runlift.escaladeaza(p_tip text, p_cheie text, p_subiect text, p_detaliu text, p_editie smallint DEFAULT NULL::smallint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_ed     smallint;
  v_catre  text;
  v_secret text;
begin
  v_ed    := coalesce(p_editie, current_event_edition());
  v_catre := operator_email();
  if v_catre is null then return false; end if;

  select broadcast_secret() into v_secret;
  if v_secret is null then return false; end if;

  if not broadcast_once('alert_ed' || v_ed || '_' || p_tip || '_' || p_cheie) then
    return false;
  end if;

  insert into admin_events (tip, detaliu)
  values ('escaladare', jsonb_build_object(
    'tip', p_tip, 'cheie', p_cheie, 'subiect', p_subiect, 'editie', v_ed));

  perform net.http_post(
    url := 'https://whyndrjcezmtajbykeil.supabase.co/functions/v1/send-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'sb_publishable_SR4wCG4ZsSZYAqobBjUF_g_Xx4pRbHh',
      'x-broadcast-secret', v_secret
    ),
    body := jsonb_build_object(
      'mode', 'alert', 'subject', p_subiect, 'text', p_detaliu, 'editie', v_ed
    )
  );

  return true;
exception when others then
  -- Orice a eșuat aici — config, gardă, jurnal, HTTP — rămâne aici.
  return false;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.event_config_validate(p_config jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_cheie text;
  v_start timestamptz;
  v_deadline timestamptz;
  v_next timestamptz;
  v_tz text;
  v_sectiune jsonb;
  v_chei text[] := array[]::text[];
  v_chei_permise text[] := array['format', 'venue', 'registration', 'participants', 'reels'];
  v_clip jsonb;
  v_coduri text[] := array[]::text[];
  v_cod text;
  v_rem jsonb;
  v_offset int;
  v_avansuri int[] := array[]::int[];
  v_sabloane text[] := array['bulk_participant_reminder', 'bulk_participant_reminder_final'];
begin
  foreach v_cheie in array array[
    'number', 'launchNumber', 'eventName', 'concept', 'tz', 'start',
    'durationHours', 'checkinFrom', 'registrationDeadline', 'launchAt',
    'showComingSoon', 'leaderboardLeadHours', 'nextEditionAt', 'venue',
    'slots', 'layout'
  ] loop
    if p_config -> v_cheie is null then
      raise exception 'config_invalid: lipsește câmpul %', v_cheie;
    end if;
  end loop;

  v_tz := p_config ->> 'tz';
  if v_tz !~ '^[+-][0-9]{2}:[0-9]{2}$' then
    raise exception 'config_invalid: tz trebuie să fie de forma +03:00';
  end if;

  if (p_config ->> 'checkinFrom') !~ '^[0-9]{2}:[0-9]{2}$' then
    raise exception 'config_invalid: checkinFrom trebuie să fie de forma 06:30';
  end if;

  v_start := ((p_config ->> 'start') || v_tz)::timestamptz;
  v_deadline := ((p_config ->> 'registrationDeadline') || v_tz)::timestamptz;
  v_next := ((p_config ->> 'nextEditionAt') || v_tz)::timestamptz;

  if v_deadline > v_start then
    raise exception 'config_invalid: deadline-ul de înscriere e după startul cursei';
  end if;

  if v_next <= v_start + ((p_config ->> 'durationHours')::numeric * interval '1 hour') then
    raise exception 'config_invalid: următorul antrenament e înainte de finalul cursei';
  end if;

  if (p_config -> 'slots' ->> 'total')::int <= 0 then
    raise exception 'config_invalid: capacitatea trebuie să fie pozitivă';
  end if;

  if (p_config -> 'venue' ->> 'mapQuery') !~ '^-?[0-9]+(\.[0-9]+)?,-?[0-9]+(\.[0-9]+)?$' then
    raise exception 'config_invalid: venue.mapQuery trebuie să fie „lat,lng"';
  end if;

  if pg_catalog.jsonb_typeof(p_config -> 'layout') <> 'array' then
    raise exception 'config_invalid: layout trebuie să fie o listă';
  end if;

  for v_sectiune in select * from pg_catalog.jsonb_array_elements(p_config -> 'layout') loop
    if not (v_sectiune ->> 'key' = any (v_chei_permise)) then
      raise exception 'config_invalid: secțiune necunoscută „%"', v_sectiune ->> 'key';
    end if;
    if pg_catalog.jsonb_typeof(v_sectiune -> 'visible') <> 'boolean' then
      raise exception 'config_invalid: secțiunea „%" nu are „visible" boolean', v_sectiune ->> 'key';
    end if;
    if (v_sectiune ->> 'key') = any (v_chei) then
      raise exception 'config_invalid: secțiunea „%" apare de două ori', v_sectiune ->> 'key';
    end if;
    v_chei := v_chei || (v_sectiune ->> 'key');
  end loop;

  if p_config -> 'reels' is not null then
    if pg_catalog.jsonb_typeof(p_config -> 'reels') <> 'object' then
      raise exception 'config_invalid: reels trebuie să fie un obiect';
    end if;

    if p_config -> 'reels' -> 'items' is not null then
      if pg_catalog.jsonb_typeof(p_config -> 'reels' -> 'items') <> 'array' then
        raise exception 'config_invalid: reels.items trebuie să fie o listă';
      end if;

      if pg_catalog.jsonb_array_length(p_config -> 'reels' -> 'items') > 12 then
        raise exception 'config_invalid: cel mult 12 clipuri în banda Instagram';
      end if;

      for v_clip in
        select * from pg_catalog.jsonb_array_elements(p_config -> 'reels' -> 'items')
      loop
        v_cod := v_clip ->> 'code';

        if v_cod is null or v_cod !~ '^[A-Za-z0-9_-]{5,32}$' then
          raise exception 'config_invalid: cod de clip invalid „%"', coalesce(v_cod, '(lipsă)');
        end if;

        if not ((v_clip ->> 'kind') in ('reel', 'p')) then
          raise exception 'config_invalid: kind-ul clipului „%" trebuie să fie reel sau p', v_cod;
        end if;

        if v_cod = any (v_coduri) then
          raise exception 'config_invalid: clipul „%" apare de două ori', v_cod;
        end if;
        v_coduri := v_coduri || v_cod;
      end loop;
    end if;
  end if;

  -- Orarul reminderelor. Cheia e optionala (documentele vechi n-o au); daca
  -- exista, fiecare rand trebuie sa descrie un email care chiar poate pleca.
  if p_config -> 'reminders' is not null then
    if pg_catalog.jsonb_typeof(p_config -> 'reminders') <> 'array' then
      raise exception 'config_invalid: reminders trebuie să fie o listă';
    end if;

    if pg_catalog.jsonb_array_length(p_config -> 'reminders') > 5 then
      raise exception 'config_invalid: cel mult 5 remindere per ediție';
    end if;

    for v_rem in select * from pg_catalog.jsonb_array_elements(p_config -> 'reminders') loop
      if pg_catalog.jsonb_typeof(v_rem -> 'offsetHours') <> 'number' then
        raise exception 'config_invalid: reminderul n-are avansul în ore';
      end if;
      v_offset := (v_rem ->> 'offsetHours')::numeric::int;
      if (v_rem ->> 'offsetHours')::numeric <> v_offset or v_offset <= 0 or v_offset > 720 then
        raise exception 'config_invalid: avansul reminderului („%") trebuie să fie un întreg între 1 și 720',
          v_rem ->> 'offsetHours';
      end if;

      if pg_catalog.jsonb_typeof(v_rem -> 'enabled') <> 'boolean' then
        raise exception 'config_invalid: reminderul de % ore n-are „enabled" boolean', v_offset;
      end if;

      if not ((v_rem ->> 'template') = any (v_sabloane)) then
        raise exception 'config_invalid: șablon de reminder necunoscut „%"', v_rem ->> 'template';
      end if;

      if v_offset = any (v_avansuri) then
        raise exception 'config_invalid: două remindere la % ore înainte', v_offset;
      end if;
      v_avansuri := v_avansuri || v_offset;
    end loop;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.event_waitlist_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if (select count(*) from event_waitlist
       where editie = new.editie and deleted_at is null) >= waitlist_cap() then
    raise exception 'waitlist_full';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.finish_donation(p_month date, p_id bigint, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_status in ('sent','failed','unknown') then
    update runlift.donation_members set delivery=p_status
      where month=p_month and recipient=p_id and delivery='sending';
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION runlift.finish_training_dm(p_session uuid, p_user bigint, p_kind text, p_outcome text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update runlift.training_dm_log set outcome=p_outcome
    where session_id=p_session and recipient=p_user and kind=p_kind and outcome='unknown'
$function$
;

CREATE OR REPLACE FUNCTION runlift.forteaza_editia_curenta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  -- Scriere din admin: editia e aleasa deliberat (promovare dintr-o editie
  -- arhivata), deci nu o atingem.
  if coalesce(current_setting('runlift.guard_bypass', true), '') = '1' then
    return new;
  end if;
  if runlift.public_config() is null then raise exception 'registration_closed'; end if;
  new.editie := current_event_edition();
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.giveaway_cheie_telefon(p_telefon text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when d ~ '^\+373\d{8}$' then d
    when d ~ '^373\d{8}$' then '+' || d
    when d ~ '^0\d{8}$' then '+373' || substr(d, 2)
    else d
  end
  from (select regexp_replace(coalesce(p_telefon, ''), '[\s().-]', '', 'g') as d) x;
$function$
;

CREATE OR REPLACE FUNCTION runlift.giveaway_curent()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select g.id from runlift.giveaways g
      where g.starts_at <= now() and g.ends_at > now() order by g.starts_at desc limit 1),
    (select g.id from runlift.giveaways g where g.starts_at > now() order by g.starts_at asc limit 1),
    (select g.id from runlift.giveaways g order by g.ends_at desc limit 1)
  );
$function$
;

CREATE OR REPLACE FUNCTION runlift.giveaway_entries_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_id    uuid;
  v_start timestamptz;
  v_end   timestamptz;
  v_acum  timestamptz;
begin
  v_id := giveaway_curent();
  if v_id is null then raise exception 'fara_giveaway'; end if;

  -- Înscrierile pot rula în paralel. Închiderea așteaptă cele acceptate,
  -- iar o înscriere care prinde închiderea vede termenul actualizat.
  select g.starts_at, g.ends_at into v_start, v_end
    from giveaways g where g.id = v_id for share;
  if not found then raise exception 'fara_giveaway'; end if;

  v_acum := clock_timestamp();
  if v_acum < v_start then raise exception 'giveaway_neinceput'; end if;
  if v_acum >= v_end then raise exception 'giveaway_inchis'; end if;

  new.giveaway_id := v_id;
  new.extrasa_la := null;
  new.inlocuita_la := null;
  new.created_at := v_acum;
  new.email := btrim(new.email);
  new.instagram := lower(regexp_replace(btrim(new.instagram), '^@', ''));
  new.telefon_cheie := giveaway_cheie_telefon(new.telefon);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.giveaway_stare(p_giveaway_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when g.incheiat_la is not null then 'incheiat'
    when now() < g.starts_at then 'programat'
    when now() < g.ends_at then 'deschis'
    when g.confirmat_la is not null then 'confirmat'
    when exists (
      select 1 from runlift.giveaway_entries e
       where e.giveaway_id = g.id and e.extrasa_la is not null and e.inlocuita_la is null
    ) then 'extras'
    else 'inchis'
  end
  from runlift.giveaways g
  where g.id = p_giveaway_id;
$function$
;

CREATE OR REPLACE FUNCTION runlift.google_exchange(p_kind text, p_nonce text, p_subject text, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  organizer bigint;
  member_id uuid;
  session_id uuid;
begin
  if nullif(p_subject,'') is null or nullif(p_email,'') is null or nullif(p_nonce,'') is null
    then return null; end if;
  delete from runlift.google_proofs where expires_at <= now();
  insert into runlift.google_proofs(nonce) values(p_nonce) on conflict do nothing;
  if not found then return null; end if;
  if p_kind='admin' then
    select user_id into organizer from runlift.organizer_google_access where subject=p_subject for share;
    if not found then return jsonb_build_object('error','restricted'); end if;
    perform 1 from runlift.google_admin_links where user_id=organizer and subject=p_subject for share;
    if not found then
      update runlift.google_proofs set ticket=gen_random_uuid(),subject=p_subject
        where nonce=p_nonce returning ticket into session_id;
      return jsonb_build_object('ticket',session_id,'email',p_email);
    end if;
    delete from runlift.admin_sessions where expires_at <= now();
    insert into runlift.admin_sessions(user_id) values(organizer) returning token into session_id;
    return jsonb_build_object('token',session_id);
  elsif p_kind='member' then
    -- The verified Google address can open an email-only account. Once bound,
    -- only that subject can use Google. A changed address retires the old password.
    perform pg_advisory_xact_lock(hashtextextended(lower(p_email),107));
    select user_id into member_id from runlift.member_accounts where google_subject=p_subject for update;
    if found then
      if exists(select from runlift.member_accounts where user_id=member_id and lower(member_email)<>lower(p_email)) then
        delete from runlift.member_passwords where user_id=member_id;
        delete from runlift.google_member_sessions where user_id=member_id;
        update runlift.member_accounts set member_email=lower(p_email) where user_id=member_id;
      end if;
    else
      update runlift.member_accounts set google_subject=p_subject
        where lower(member_email)=lower(p_email) and google_subject is null returning user_id into member_id;
      if not found then
        insert into runlift.member_accounts(user_id,google_subject,member_email)
          values(gen_random_uuid(),p_subject,lower(p_email)) returning user_id into member_id;
      end if;
    end if;
    delete from runlift.google_member_sessions where expires_at <= now();
    insert into runlift.google_member_sessions(user_id) values(member_id) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',member_id);
  end if;
  return null;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.google_manage(p_username text, p_password text, p_action text, p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  session_id uuid;
  organizer bigint;
  google_id text;
begin
  if p_action='link' then
    -- Lock in the same order as password login and unlink.
    select id into organizer from runlift.admin_users where username=p_username for update;
    select subject into google_id from runlift.google_proofs where ticket=p_ticket and expires_at>now() for update;
    if google_id is null then return jsonb_build_object('error','expired'); end if;
    perform 1 from runlift.organizer_google_access where user_id=organizer and subject=google_id for share;
    if not found then return jsonb_build_object('error','restricted'); end if;
  elsif p_action is distinct from 'unlink' then return null;
  end if;
  session_id := runlift.admin_login(p_username,p_password);
  if session_id is null then return jsonb_build_object('error','password'); end if;
  select user_id into organizer from runlift.admin_sessions where token=session_id;
  if p_action='unlink' then
    update runlift.google_proofs set ticket=null,subject=null where subject in
      (select subject from runlift.organizer_google_access where user_id=organizer);
    delete from runlift.google_admin_links where user_id=organizer;
    delete from runlift.admin_sessions where user_id=organizer and token<>session_id;
  else
    update runlift.google_proofs set ticket=null,subject=null where ticket=p_ticket;
    insert into runlift.google_admin_links(user_id,subject) values(organizer,google_id) on conflict do nothing;
    if not found then
      delete from runlift.admin_sessions where token=session_id;
      return jsonb_build_object('error','linked');
    end if;
  end if;
  return jsonb_build_object('token',session_id);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.google_member(p_token uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return runlift.account_portal(uid,mail,p_action,p_data);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.info_lookup(p_email text)
 RETURNS TABLE(email text, nume text, prenume text, token_confirmare uuid, email_trimis_la timestamp with time zone)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select email, nume, prenume, token_confirmare, email_trimis_la
  from runlift.launch_notifications
  where lower(email) = lower(p_email) and created_at > now() - interval '15 minutes'
  order by created_at desc limit 1;
$function$
;

CREATE OR REPLACE FUNCTION runlift.info_template()
 RETURNS TABLE(subiect text, text_email text)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select subiect, text_email from runlift.email_templates where cheie = 'info';
$function$
;

CREATE OR REPLACE FUNCTION runlift.log_emails(p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_n int;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then return 0; end if;

  with intrari as (
    select
      nullif(trim(x->>'email'), '')                    as email,
      coalesce(x->>'nume', '')                         as nume,
      coalesce(x->>'subiect', '')                      as subiect,
      coalesce(x->>'text_email', '')                   as text_email,
      coalesce(x->>'mod', 'admin')                     as mod,
      coalesce(x->>'audienta', '')                     as audienta,
      nullif(trim(x->>'sablon'), '')                   as sablon,
      case when (x->>'ok')::boolean then 'trimis' else 'esuat' end as status,
      (x->>'provider_status')::int                     as provider_status,
      left(nullif(x->>'eroare', ''), 500)              as eroare,
      coalesce((x->>'editie')::smallint, current_event_edition()) as editie
    from jsonb_array_elements(p_rows) as x
  )
  insert into email_log (email, nume, subiect, text_email, mod, audienta, sablon, status, provider_status, eroare, editie)
  select lower(email), nume, subiect, text_email, mod, audienta, sablon, status, provider_status, eroare, editie
  from intrari where email is not null;

  get diagnostics v_n = row_count;
  return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.mark_confirmation_sent(p_email text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update runlift.launch_notifications set email_trimis_la = now() where lower(email) = lower(p_email);
$function$
;

CREATE OR REPLACE FUNCTION runlift.maybe_send_reminder()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_start   timestamptz;
  v_ed      smallint := current_event_edition();
  v_secret  text;
  v_orar    jsonb;
  v_rem     jsonb;
  v_offset  int;
  v_sablon  text;
  v_scadent timestamptz;
begin
  select value::timestamptz into v_start from app_config where key = 'event_start';
  if v_start is null then return; end if;

  if now() > v_start then return; end if;

  -- Conversia stă în blocul ei: un text care nu e JSON nu trebuie să oprească
  -- reminderul, ci să cadă pe orarul implicit de mai jos.
  begin
    select value::jsonb into v_orar from app_config where key = 'reminder_schedule';
  exception when others then
    v_orar := null;
  end;

  if v_orar is null or jsonb_typeof(v_orar) <> 'array' then
    v_orar := jsonb_build_array(jsonb_build_object(
      'offsetHours', coalesce(
        (select value::int from app_config where key = 'reminder_offset_hours'), 24),
      'enabled', true,
      'template', 'bulk_participant_reminder'));
  end if;

  select broadcast_secret() into v_secret;

  for v_rem in select * from jsonb_array_elements(v_orar) loop
    continue when (v_rem ->> 'enabled') is distinct from 'true';

    continue when jsonb_typeof(v_rem -> 'offsetHours') <> 'number';
    v_offset := (v_rem ->> 'offsetHours')::numeric::int;
    continue when v_offset <= 0;

    v_sablon := coalesce(nullif(v_rem ->> 'template', ''), 'bulk_participant_reminder');
    v_scadent := v_start - make_interval(hours => v_offset);

    continue when now() < v_scadent or now() > v_scadent + interval '2 hours';

    continue when not broadcast_once('reminder_ed' || v_ed || '_h' || v_offset);

    perform net.http_post(
      url := 'https://whyndrjcezmtajbykeil.supabase.co/functions/v1/send-email',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object(
        'mode', 'broadcast',
        'audience', 'participanti',
        'template', v_sablon,
        'secret', v_secret)
    );
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.member_portal(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return runlift.account_portal(uid,mail,p_action,p_data);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.online_program_valid(p_program jsonb, p_publish boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
declare
  v_whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  v_program_keys constant text[] := array['version', 'title', 'source', 'sourceStart', 'weeks'];
  v_week_keys constant text[] := array['title', 'days'];
  v_day_keys constant text[] := array['status', 'title', 'blocks'];
  v_block_keys constant text[] := array['title', 'text', 'videos'];
  v_source_start text;
  v_week jsonb;
  v_day jsonb;
  v_status text;
  v_block jsonb;
begin
  if jsonb_typeof(p_program) is distinct from 'object' then return false; end if;
  if not (p_program ?& v_program_keys) or p_program - v_program_keys <> '{}'::jsonb
    or octet_length(p_program::text) > 1500000
    or p_program->'version' is distinct from '1'::jsonb
    or jsonb_typeof(p_program->'title') is distinct from 'string'
    or char_length(p_program->>'title') > 120 or btrim(p_program->>'title', v_whitespace) = ''
    or jsonb_typeof(p_program->'source') is distinct from 'string'
    or char_length(p_program->>'source') > 200
    or jsonb_typeof(p_program->'sourceStart') is distinct from 'string'
    or jsonb_typeof(p_program->'weeks') is distinct from 'array' then
    return false;
  end if;

  v_source_start := p_program->>'sourceStart';
  if v_source_start <> '' then
    if char_length(v_source_start) <> 10 or v_source_start !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or left(v_source_start, 4) = '0000' then return false; end if;
    perform make_date(left(v_source_start, 4)::integer, substr(v_source_start, 6, 2)::integer,
      right(v_source_start, 2)::integer);
  end if;

  if jsonb_array_length(p_program->'weeks') not between 1 and 24 then return false; end if;
  for v_week in select value from jsonb_array_elements(p_program->'weeks') loop
    if jsonb_typeof(v_week) is distinct from 'object' then return false; end if;
    if not (v_week ?& v_week_keys) or v_week - v_week_keys <> '{}'::jsonb
      or jsonb_typeof(v_week->'title') is distinct from 'string' or char_length(v_week->>'title') > 120
      or jsonb_typeof(v_week->'days') is distinct from 'array' then return false; end if;
    if jsonb_array_length(v_week->'days') <> 7 then return false; end if;

    for v_day in select value from jsonb_array_elements(v_week->'days') loop
      if jsonb_typeof(v_day) is distinct from 'object' then return false; end if;
      if not (v_day ?& v_day_keys) or v_day - v_day_keys <> '{}'::jsonb
        or jsonb_typeof(v_day->'status') is distinct from 'string'
        or jsonb_typeof(v_day->'title') is distinct from 'string' or char_length(v_day->>'title') > 160
        or jsonb_typeof(v_day->'blocks') is distinct from 'array' then return false; end if;
      v_status := v_day->>'status';
      if v_status = 'training' then
        if btrim(v_day->>'title', v_whitespace) = '' or jsonb_array_length(v_day->'blocks') not between 1 and 30 then
          return false;
        end if;
      elsif v_status = 'rest' or (v_status = 'unverified' and not p_publish) then
        if jsonb_array_length(v_day->'blocks') <> 0 then return false; end if;
      else
        return false;
      end if;

      for v_block in select value from jsonb_array_elements(v_day->'blocks') loop
        if jsonb_typeof(v_block) is distinct from 'object' then return false; end if;
        if not (v_block ?& v_block_keys) or v_block - v_block_keys <> '{}'::jsonb
          or jsonb_typeof(v_block->'title') is distinct from 'string' or char_length(v_block->>'title') > 160
          or jsonb_typeof(v_block->'text') is distinct from 'string'
          or char_length(v_block->>'text') > 16000 or btrim(v_block->>'text', v_whitespace) = ''
          or jsonb_typeof(v_block->'videos') is distinct from 'array' then return false; end if;
        if jsonb_array_length(v_block->'videos') > 20 or exists (
          select 1 from jsonb_array_elements(v_block->'videos') as item(value)
          where jsonb_typeof(item.value) is distinct from 'string'
            or item.value #>> '{}' !~ '^[A-Za-z0-9_-]{11}$'
        ) then return false; end if;
      end loop;
    end loop;
  end loop;
  return true;
exception
  when datetime_field_overflow then return false;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.operator_email()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select nullif(trim(value), '') from runlift.app_config where key = 'operator_email';
$function$
;

CREATE OR REPLACE FUNCTION runlift.password_exchange(p_action text, p_email text, p_proof text, p_salt text, p_digest text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  challenge runlift.member_challenges;
  credential runlift.member_passwords;
  uid uuid;
  delegated bigint;
  session_id uuid;
  purpose text;
begin
  if p_email is null or p_email<>lower(trim(p_email)) or length(p_email) not between 3 and 254 then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_email, 107));
  delete from runlift.member_challenges where touched_at < now()-interval '1 day';
  insert into runlift.member_challenges(email) values(p_email)
    on conflict(email) do update set touched_at=now() returning * into challenge;
  -- Never combine different Google subjects, even if Google reassigns an address.
  if (select count(*) from runlift.member_accounts where lower(member_email)=p_email)>1 then return null; end if;
  select user_id into uid from runlift.member_accounts where lower(member_email)=p_email for update;
  select * into credential from runlift.member_passwords where user_id=uid;
  if p_action in ('register','recover') then
    if challenge.sent_at>now()-interval '60 seconds'
      or (challenge.sends_since>now()-interval '1 hour' and challenge.sends>=5) then
      return jsonb_build_object('error','limit');
    end if;
    if p_proof is null then return null; end if;
    update runlift.member_challenges set proof=p_proof,purpose=p_action,sent_at=now(),guesses=0,
      sends=case when sends_since>now()-interval '1 hour' then sends+1 else 1 end,
      sends_since=case when sends_since>now()-interval '1 hour' then sends_since else now() end
      where email=p_email;
    if p_action='register' and credential.user_id is not null then return jsonb_build_object('mail','existing'); end if;
    if p_action='recover' and uid is null then return jsonb_build_object('mail','none'); end if;
    return jsonb_build_object('mail',p_action);
  elsif p_action in ('salt','login','admin') then
    if challenge.failed_since>now()-interval '15 minutes' and challenge.failures>=8 then
      return jsonb_build_object('error','limit');
    end if;
    if p_action='salt' then return jsonb_build_object('salt',credential.salt); end if;
    if credential.digest is null or credential.salt is distinct from p_salt or credential.digest is distinct from p_digest then
      update runlift.member_challenges set
        failures=case when failed_since>now()-interval '15 minutes' then failures+1 else 1 end,
        failed_since=case when failed_since>now()-interval '15 minutes' then failed_since else now() end
        where email=p_email;
      return jsonb_build_object('error','credentials');
    end if;
  elsif p_action in ('confirm','reset') then
    purpose:=case when p_action='confirm' then 'register' else 'recover' end;
    if challenge.proof is null or challenge.purpose is distinct from purpose or challenge.guesses>=5
      or challenge.sent_at<=now()-interval '10 minutes' or challenge.proof is distinct from p_proof then
      update runlift.member_challenges set guesses=least(5,guesses+1) where email=p_email;
      return jsonb_build_object('error','code');
    end if;
    if (p_action='confirm' and credential.user_id is not null) or (p_action='reset' and uid is null)
      or p_digest is null or p_salt is null then return null; end if;
    if uid is null then
      insert into runlift.member_accounts(user_id,member_email) values(gen_random_uuid(),p_email) returning user_id into uid;
    end if;
    insert into runlift.member_passwords(user_id,salt,digest) values(uid,p_salt,p_digest)
      on conflict(user_id) do update set salt=excluded.salt,digest=excluded.digest;
    update runlift.member_challenges set proof=null where email=p_email;
    delete from runlift.google_member_sessions where user_id=uid;
  else return null;
  end if;
  update runlift.member_challenges set failures=0,failed_since=null where email=p_email;
  if p_action='admin' then
    select id into delegated from runlift.admin_users where member_id=uid for share;
    if not found then return jsonb_build_object('error','credentials'); end if;
    delete from runlift.admin_sessions where expires_at<=now();
    insert into runlift.admin_sessions(user_id) values(delegated) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',uid);
  end if;
  delete from runlift.google_member_sessions where expires_at<=now();
  insert into runlift.google_member_sessions(user_id) values(uid) returning token into session_id;
  return jsonb_build_object('token',session_id,'user_id',uid);
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_config()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.config
  from runlift.event_config c
  where c.status = 'published'
    and c.published_at <= now()
    and ((c.config->>'launchAt') || (c.config->>'tz'))::timestamptz <= now()
  limit 1;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_giveaway()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (
    select jsonb_build_object(
      'slug', g.slug,
      'starts_at', g.starts_at,
      'ends_at', g.ends_at,
      'stare', case
        when now() < g.starts_at then 'programat'
        when now() < g.ends_at then 'deschis'
        else 'inchis'
      end
    )
    from runlift.giveaways g
    where g.id = runlift.giveaway_curent()
  );
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_group_home_settings()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('revision', revision, 'settings', settings)
  from runlift.group_home_settings where id = 1;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_homepage()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with compositions as (
    select page, legacy_published,
      jsonb_path_query_array(published, '$[*] ? (@.visible == true)') as full_layout
    from runlift.site_pages where published is not null
  ), compatible as (
    select page, legacy_published, full_layout, case
      when page in ('launch', 'waiting', 'event') then coalesce((
        select jsonb_agg(item order by pos) from (
          select block as item, pos
          from jsonb_array_elements(full_layout) with ordinality as elements(block,pos)
          where block->>'kind' in ('banner', 'copy', 'story', 'cta')
             or (page = 'event' and block->>'kind' in ('format','venue','registration','participants','reels'))
          order by pos limit 16
        ) old_blocks
      ), '[]'::jsonb)
      else full_layout end as previous_layout
    from compositions
  ), published as (
    select jsonb_object_agg(page, previous_layout) as pages,
      jsonb_object_agg(page, full_layout) filter (where full_layout <> previous_layout) as pages_v2,
      jsonb_agg(page) filter (where page in ('launch','waiting') and legacy_published) as legacy_pages
    from compatible
  )
  select jsonb_build_object(
    'trial_first', coalesce(s.trial_first, false),
    'training_location', (select c.location from public.bot_config c where c.id = 1),
    'giveaway_visible', coalesce(s.giveaway_visible, true),
    'homepage_mode', coalesce(s.homepage_mode, 'community')
  ) || case when published.pages is not null then jsonb_build_object('pages', published.pages) else '{}'::jsonb end
    || case when published.pages_v2 is not null then jsonb_build_object('pages_v2', published.pages_v2) else '{}'::jsonb end
    || case when published.legacy_pages is not null then jsonb_build_object('legacy_pages', published.legacy_pages) else '{}'::jsonb end
    || case when exists (select 1 from runlift.online_program program where program.id = 1 and program.published is not null)
      then '{"online_program":true}'::jsonb else '{}'::jsonb end
  from published
  left join runlift.homepage_settings s on s.id = 1;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_online_program()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select published from runlift.online_program where id = 1;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_stats()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object(
    'count', count(*),
    'participants', coalesce(json_agg(json_build_object('nume', r.public_name, 'echipa', r.echipa) order by r.created_at), '[]'::json),
    'waitlist', (select count(*) from runlift.event_waitlist
                  where runlift.public_config() is not null and editie = runlift.current_event_edition() and deleted_at is null)
  )
  from (
    select created_at, echipa,
      case when array_length(regexp_split_to_array(trim(nume), '\s+'), 1) > 1
        then (regexp_split_to_array(trim(nume), '\s+'))[1] || ' ' ||
             upper(left((regexp_split_to_array(trim(nume), '\s+'))[array_length(regexp_split_to_array(trim(nume), '\s+'), 1)], 1)) || '.'
        else trim(nume) end as public_name
    from runlift.registrations
    where runlift.public_config() is not null and editie = runlift.current_event_edition()
      and deleted_at is null
  ) r;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_training_reels()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'youtube', r.youtube_id,
        'caption', r.caption,
        'url', r.url
      )
      order by r.numar
    ),
    '[]'::jsonb
  )
  from runlift.training_reels r
  where r.vizibil;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_trial_config()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with eligible as (
    select c.*, c.enabled and coalesce(c.permissions_verified_at > now() - interval '24 hours', false) as ready
    from public.trial_config c where c.id = 1
  ), days as (
    select (now() at time zone 'Europe/Chisinau')::date + n as day from generate_series(0, 13) n
  ), schedule as (
    select (d.day + coalesce(s.starts_at, b.training_time::time)) at time zone 'Europe/Chisinau' as starts_at,
           coalesce(s.location, b.location) as location
    from days d cross join public.bot_config b
    left join public.training_sessions s on s.session_date = d.day
    where b.id = 1 and (s.status = 'scheduled' or
      (s.id is null and ((extract(dow from d.day)::int + 6) % 7) = any(b.poll_days)))
  )
  select jsonb_build_object('enabled', ready, 'bot_username', bot_username, 'contact_text', contact_text)
    || case when ready then jsonb_build_object(
      'bring_text', bring_text, 'trial_price', trial_price,
      'next_session', (select jsonb_build_object('starts_at', starts_at, 'location', location)
        from schedule where starts_at > now() order by starts_at limit 1))
      else '{}'::jsonb end
  from eligible;
$function$
;

CREATE OR REPLACE FUNCTION runlift.public_weekly_workouts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('numar', w.numar, 'titlu', w.titlu, 'corp', w.corp)
      order by w.numar
    ),
    '[]'::jsonb
  )
  from runlift.weekly_workout w
  where w.status = 'published' and w.vizibil;
$function$
;

CREATE OR REPLACE FUNCTION runlift.registrations_backup_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  if tg_op = 'INSERT' then
    insert into registrations_backup (id, created_at, nume, telefon, email, echipa, acord, editie, data_nasterii)
    values (new.id, new.created_at, new.nume, new.telefon, new.email, new.echipa, new.acord, new.editie, new.data_nasterii)
    on conflict (id) do update
      set nume = excluded.nume, telefon = excluded.telefon, email = excluded.email,
          echipa = excluded.echipa, acord = excluded.acord, editie = excluded.editie,
          data_nasterii = excluded.data_nasterii, backed_up_at = now(), deleted_at = null;
    return new;
  elsif tg_op = 'UPDATE' then
    update registrations_backup
      set created_at = new.created_at, nume = new.nume, telefon = new.telefon,
          email = new.email, echipa = new.echipa, acord = new.acord, editie = new.editie,
          data_nasterii = new.data_nasterii, backed_up_at = now(),
          deleted_at = new.deleted_at
      where id = new.id;
    return new;
  elsif tg_op = 'DELETE' then
    update registrations_backup set deleted_at = now() where id = old.id;
    return old;
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.registrations_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_cap      int;
  v_deadline timestamptz;
  v_count    int;
begin
  if coalesce(current_setting('runlift.guard_bypass', true), '') = '1' then
    return new;
  end if;

  if new.editie <> current_event_edition() then
    return new;
  end if;

  select value::timestamptz into v_deadline
    from app_config where key = 'registration_deadline';
  if v_deadline is not null and now() > v_deadline then
    raise exception 'registration_closed';
  end if;

  select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
    into v_cap;
  select count(*) into v_count
    from registrations where editie = new.editie and deleted_at is null;
  if v_count >= v_cap then
    raise exception 'event_full';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.revoke_member_admin_sessions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from runlift.admin_sessions s using runlift.admin_users a
    where a.id=s.user_id and a.member_id=old.user_id;
  -- Never transfer delegated rights to a different mailbox.
  if tg_op='DELETE' then delete from runlift.admin_users where member_id=old.user_id; end if;
  return null;
end
$function$
;

CREATE OR REPLACE FUNCTION runlift.sala_azi()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select (pg_catalog.now() at time zone 'Europe/Chisinau')::date;
$function$
;

CREATE OR REPLACE FUNCTION runlift.sala_capture_poll()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.poll_recorded_at := clock_timestamp();
  new.poll_roster := array(
    select m.id from public.members m
    join public.telegram_group_memberships g using (telegram_user_id)
    where m.status = 'active' and not m.is_admin and g.state = 'in_group'
      and m.join_date <= new.session_date
  );
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION runlift.sala_jurnal(p_token uuid, p_tip text, p_detaliu jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
  insert into admin_events (tip, detaliu)
  values (
    p_tip,
    coalesce(p_detaliu, '{}'::jsonb) || jsonb_build_object(
      'admin',
      (select u.username from admin_sessions s join admin_users u on u.id = s.user_id
        where s.token = p_token)
    )
  );
$function$
;

CREATE OR REPLACE FUNCTION runlift.scrie_scalarele_editiei(p_config jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_tz text := p_config ->> 'tz';
begin
  insert into app_config (key, value) values ('current_event_edition', p_config ->> 'number')
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value) values ('current_launch_edition', p_config ->> 'launchNumber')
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value) values ('event_capacity', p_config -> 'slots' ->> 'total')
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value) values ('waitlist_capacity', p_config -> 'slots' ->> 'waitlist')
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value)
    values ('registration_deadline', (p_config ->> 'registrationDeadline') || v_tz)
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value) values ('event_start', (p_config ->> 'start') || v_tz)
    on conflict (key) do update set value = excluded.value;
  insert into app_config (key, value)
    values ('reminder_schedule', coalesce(
      p_config -> 'reminders',
      '[{"offsetHours":24,"enabled":true,"template":"bulk_participant_reminder"}]'::jsonb
    )::text)
    on conflict (key) do update set value = excluded.value;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.semnaleaza_locuri_epuizate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_cap int; v_count int;
begin
  if new.editie <> current_event_edition() then return new; end if;

  select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
    into v_cap;
  select count(*) into v_count
    from registrations where editie = new.editie and deleted_at is null;
  if v_count < v_cap then return new; end if;

  perform escaladeaza(
    'locuri_epuizate',
    'editie',
    'Locurile s-au epuizat',
    'Ediția ' || new.editie || ' și-a ocupat toate cele ' || v_cap || ' locuri. '
      || 'De aici încolo înscrierile intră pe lista de așteptare. '
      || 'Dacă vrei mai multe locuri, schimbă capacitatea în /admin → Eveniment și publică.',
    new.editie
  );
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.template_lookup(p_cheie text)
 RETURNS TABLE(subiect text, text_email text)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select subiect, text_email from runlift.email_templates where cheie = p_cheie;
$function$
;

CREATE OR REPLACE FUNCTION runlift.unsubscribe(p_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare
  v_email text;
  v_reg int;
  v_lans int;
begin
  select lower(btrim(email)) into v_email
    from registrations where token_unsub = p_token limit 1;
  if v_email is null then
    select lower(btrim(email)) into v_email
      from launch_notifications where token_unsub = p_token limit 1;
  end if;
  if v_email is null then return 'invalid'; end if;

  update registrations set dezabonat_la = now()
   where lower(btrim(email)) = v_email and dezabonat_la is null;
  get diagnostics v_reg = row_count;

  update launch_notifications set dezabonat_la = now()
   where lower(btrim(email)) = v_email and dezabonat_la is null;
  get diagnostics v_lans = row_count;

  if v_reg + v_lans > 0 then return 'dezabonat'; end if;
  return 'deja_dezabonat';
end;
$function$
;

CREATE OR REPLACE FUNCTION runlift.waitlist_cap()
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    (select value::int from runlift.app_config where key = 'waitlist_capacity'),
    10
  );
$function$
;

CREATE OR REPLACE FUNCTION runlift.waitlist_recipients()
 RETURNS TABLE(email text, nume text, token_unsub uuid)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select email, trim(coalesce(prenume,'') || ' ' || coalesce(nume,'')) as nume, token_unsub
  from runlift.launch_notifications
  where confirmat_la is not null
    and dezabonat_la is null
  order by created_at;
$function$
;

create table runlift.admin_events (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  tip text not null,
  detaliu jsonb default '{}'::jsonb not null
);

create table runlift.admin_login_attempts (
  username text not null,
  failed_count integer default 0 not null,
  locked_until timestamp with time zone,
  updated_at timestamp with time zone default now() not null
);

create table runlift.admin_sessions (
  token uuid default gen_random_uuid() not null,
  user_id bigint not null,
  created_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone default (now() + '02:00:00'::interval) not null
);

create table runlift.admin_users (
  id bigint generated always as identity not null,
  username text not null,
  password_hash text not null,
  created_at timestamp with time zone default now() not null,
  member_id uuid
);

create table runlift.app_config (
  key text not null,
  value text not null
);

create table runlift.donation_members (
  month date not null,
  recipient bigint not null,
  name text not null,
  donated_on date,
  excluded boolean default false not null,
  due_at timestamp with time zone,
  delivery text,
  claimed_at timestamp with time zone
);

create table runlift.donation_months (
  month date not null,
  message text not null,
  revision integer default 1 not null
);

create table runlift.email_log (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  email text not null,
  nume text default ''::text not null,
  subiect text default ''::text not null,
  text_email text default ''::text not null,
  mod text not null,
  audienta text default ''::text not null,
  status text not null,
  provider_status integer,
  eroare text,
  editie smallint default runlift.current_event_edition() not null,
  sablon text
);

create table runlift.email_templates (
  cheie text not null,
  subiect text not null,
  text_email text not null,
  actualizat_la timestamp with time zone default now() not null
);

create table runlift.event_config (
  id uuid default gen_random_uuid() not null,
  editie smallint not null,
  config jsonb not null,
  status text not null,
  created_at timestamp with time zone default now() not null,
  published_at timestamp with time zone
);

create table runlift.event_waitlist (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  nume text not null,
  telefon text not null,
  email text not null,
  data_nasterii date,
  acord boolean default true not null,
  editie smallint default runlift.current_event_edition() not null,
  deleted_at timestamp with time zone
);

create table runlift.giveaway_entries (
  id uuid default gen_random_uuid() not null,
  giveaway_id uuid not null,
  nume text not null,
  telefon text not null,
  telefon_cheie text not null,
  email text not null,
  instagram text not null,
  acord_regulament boolean not null,
  acord_contact boolean default false not null,
  extrasa_la timestamp with time zone,
  inlocuita_la timestamp with time zone,
  created_at timestamp with time zone default now() not null
);

create table runlift.giveaways (
  id uuid default gen_random_uuid() not null,
  slug text not null,
  titlu text not null,
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  castigator_nume text,
  castigator_instagram text,
  castigator_extras_la timestamp with time zone,
  confirmat_la timestamp with time zone,
  incheiat_la timestamp with time zone,
  total_participari integer,
  created_at timestamp with time zone default now() not null
);

create table runlift.google_admin_links (
  user_id bigint not null,
  subject text not null
);

create table runlift.google_member_sessions (
  token uuid default gen_random_uuid() not null,
  user_id uuid not null,
  expires_at timestamp with time zone default (now() + '7 days'::interval) not null,
  created_at timestamp with time zone default now() not null
);

create table runlift.google_proofs (
  nonce text not null,
  expires_at timestamp with time zone default (now() + '00:15:00'::interval) not null,
  ticket uuid,
  subject text
);

create table runlift.group_home_settings (
  id integer default 1 not null,
  revision integer default 0 not null,
  settings jsonb default '{}'::jsonb not null
);

create table runlift.homepage_settings (
  id smallint default 1 not null,
  trial_first boolean default false not null,
  updated_at timestamp with time zone default now() not null,
  giveaway_visible boolean default true not null,
  homepage_mode text default 'community'::text not null
);

create table runlift.launch_notifications (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  nume text not null,
  prenume text not null,
  email text not null,
  telefon text not null,
  editie smallint default runlift.current_launch_edition() not null,
  sursa text default 'lansare'::text not null,
  token_confirmare uuid default gen_random_uuid() not null,
  confirmat_la timestamp with time zone,
  email_trimis_la timestamp with time zone,
  dezabonat_la timestamp with time zone,
  token_unsub uuid default gen_random_uuid() not null
);

create table runlift.launch_notifications_backup_20260718 (
  id uuid,
  created_at timestamp with time zone,
  nume text,
  prenume text,
  email text,
  telefon text
);

create table runlift.member_accounts (
  user_id uuid not null,
  first_name text default ''::text not null,
  last_name text default ''::text not null,
  goal text default ''::text not null,
  group_status text default 'none'::text not null,
  online boolean default false not null,
  starts_on date default ((now() AT TIME ZONE 'Europe/Chisinau'::text))::date not null,
  created_at timestamp with time zone default now() not null,
  auth_id uuid,
  google_subject text,
  member_email text,
  schedule_access boolean default false not null
);

create table runlift.member_challenges (
  email text not null,
  purpose text,
  proof text,
  sent_at timestamp with time zone,
  guesses integer default 0 not null,
  sends integer default 0 not null,
  sends_since timestamp with time zone,
  failures integer default 0 not null,
  failed_since timestamp with time zone,
  touched_at timestamp with time zone default now() not null
);

create table runlift.member_passwords (
  user_id uuid not null,
  salt text not null,
  digest text not null
);

create table runlift.member_workouts (
  user_id uuid not null,
  program_key text not null,
  day_index integer not null,
  title text not null,
  done boolean not null,
  note text not null,
  effort text not null,
  logged_at timestamp with time zone default now() not null
);

create table runlift.online_program (
  id smallint not null,
  revision integer not null,
  draft jsonb not null,
  published jsonb,
  published_at timestamp with time zone
);

create table runlift.organizer_google_access (
  user_id bigint not null,
  subject text not null
);

create table runlift.registrations (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  nume text not null,
  telefon text not null,
  email text not null,
  echipa text default ''::text not null,
  acord boolean not null,
  editie smallint default runlift.current_event_edition() not null,
  data_nasterii date,
  dezabonat_la timestamp with time zone,
  token_unsub uuid default gen_random_uuid() not null,
  deleted_at timestamp with time zone,
  token_renunt uuid default gen_random_uuid() not null,
  renuntat_la timestamp with time zone
);

create table runlift.registrations_backup (
  id uuid not null,
  created_at timestamp with time zone,
  nume text,
  telefon text,
  email text,
  echipa text,
  acord boolean,
  backed_up_at timestamp with time zone default now() not null,
  deleted_at timestamp with time zone,
  editie smallint,
  data_nasterii date
);

create table runlift.site_pages (
  page text not null,
  revision integer not null,
  draft jsonb not null,
  published jsonb,
  published_at timestamp with time zone,
  legacy_draft boolean default false not null,
  legacy_published boolean default false not null
);

create table runlift.telegram_feedback_invites (
  id uuid not null,
  member_id uuid,
  telegram_user_id bigint,
  recipient text not null,
  status text default 'pending'::text not null,
  result text,
  created_at timestamp with time zone default now() not null,
  deadline_at timestamp with time zone default (now() + '00:30:00'::interval) not null,
  message text
);

create table runlift.training_dm_log (
  session_id uuid not null,
  recipient bigint not null,
  kind text not null,
  claimed_at timestamp with time zone default now() not null,
  outcome text default 'unknown'::text not null
);

create table runlift.training_reels (
  id uuid default gen_random_uuid() not null,
  numar integer not null,
  youtube_id text not null,
  caption text not null,
  url text not null,
  vizibil boolean default true not null,
  creat_la timestamp with time zone default now() not null
);

create table runlift.weekly_workout (
  id uuid default gen_random_uuid() not null,
  status text not null,
  titlu text not null,
  corp text not null,
  vizibil boolean default false not null,
  creat_la timestamp with time zone default now() not null,
  numar integer not null
);

alter table runlift.admin_events add constraint admin_events_pkey PRIMARY KEY (id);
alter table runlift.admin_login_attempts add constraint admin_login_attempts_pkey PRIMARY KEY (username);
alter table runlift.admin_sessions add constraint admin_sessions_pkey PRIMARY KEY (token);
alter table runlift.admin_users add constraint admin_users_member_id_key UNIQUE (member_id);
alter table runlift.admin_users add constraint admin_users_pkey PRIMARY KEY (id);
alter table runlift.admin_users add constraint admin_users_username_key UNIQUE (username);
alter table runlift.app_config add constraint app_config_pkey PRIMARY KEY (key);
alter table runlift.donation_members add constraint donation_members_pkey PRIMARY KEY (month, recipient);
alter table runlift.donation_months add constraint donation_months_pkey PRIMARY KEY (month);
alter table runlift.email_log add constraint email_log_pkey PRIMARY KEY (id);
alter table runlift.email_templates add constraint email_templates_pkey PRIMARY KEY (cheie);
alter table runlift.event_config add constraint event_config_pkey PRIMARY KEY (id);
alter table runlift.event_waitlist add constraint event_waitlist_pkey PRIMARY KEY (id);
alter table runlift.giveaway_entries add constraint giveaway_entries_pkey PRIMARY KEY (id);
alter table runlift.giveaways add constraint giveaways_pkey PRIMARY KEY (id);
alter table runlift.giveaways add constraint giveaways_slug_key UNIQUE (slug);
alter table runlift.google_admin_links add constraint google_admin_links_pkey PRIMARY KEY (user_id);
alter table runlift.google_admin_links add constraint google_admin_links_subject_key UNIQUE (subject);
alter table runlift.google_member_sessions add constraint google_member_sessions_pkey PRIMARY KEY (token);
alter table runlift.google_proofs add constraint google_proofs_pkey PRIMARY KEY (nonce);
alter table runlift.google_proofs add constraint google_proofs_ticket_key UNIQUE (ticket);
alter table runlift.group_home_settings add constraint group_home_settings_pkey PRIMARY KEY (id);
alter table runlift.homepage_settings add constraint homepage_settings_pkey PRIMARY KEY (id);
alter table runlift.launch_notifications add constraint launch_notifications_pkey PRIMARY KEY (id);
alter table runlift.member_accounts add constraint member_accounts_google_subject_key UNIQUE (google_subject);
alter table runlift.member_accounts add constraint member_accounts_pkey PRIMARY KEY (user_id);
alter table runlift.member_challenges add constraint member_challenges_pkey PRIMARY KEY (email);
alter table runlift.member_passwords add constraint member_passwords_pkey PRIMARY KEY (user_id);
alter table runlift.member_workouts add constraint member_workouts_pkey PRIMARY KEY (user_id, program_key, day_index);
alter table runlift.online_program add constraint online_program_pkey PRIMARY KEY (id);
alter table runlift.organizer_google_access add constraint organizer_google_access_pkey PRIMARY KEY (user_id);
alter table runlift.organizer_google_access add constraint organizer_google_access_subject_key UNIQUE (subject);
alter table runlift.registrations add constraint registrations_pkey PRIMARY KEY (id);
alter table runlift.registrations_backup add constraint registrations_backup_pkey PRIMARY KEY (id);
alter table runlift.site_pages add constraint site_pages_pkey PRIMARY KEY (page);
alter table runlift.telegram_feedback_invites add constraint telegram_feedback_invites_pkey PRIMARY KEY (id);
alter table runlift.training_dm_log add constraint training_dm_log_pkey PRIMARY KEY (session_id, recipient, kind);
alter table runlift.training_reels add constraint training_reels_pkey PRIMARY KEY (id);
alter table runlift.weekly_workout add constraint weekly_workout_pkey PRIMARY KEY (id);
alter table runlift.admin_sessions add constraint admin_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.admin_users(id);
alter table runlift.admin_users add constraint admin_users_member_id_fkey FOREIGN KEY (member_id) REFERENCES runlift.member_accounts(user_id);
alter table runlift.donation_members add constraint donation_members_check CHECK (((donated_on >= month) AND (donated_on < (month + '1 mon'::interval))));
alter table runlift.donation_members add constraint donation_members_check1 CHECK (((NOT excluded) OR (donated_on IS NULL)));
alter table runlift.donation_members add constraint donation_members_delivery_check CHECK ((delivery = ANY (ARRAY['queued'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'unknown'::text])));
alter table runlift.donation_members add constraint donation_members_month_fkey FOREIGN KEY (month) REFERENCES runlift.donation_months(month);
alter table runlift.donation_members add constraint donation_members_recipient_check CHECK ((recipient > 0));
alter table runlift.donation_months add constraint donation_months_message_check CHECK (((length(btrim(message)) >= 1) AND (length(btrim(message)) <= 600)));
alter table runlift.donation_months add constraint donation_months_month_check CHECK (((month >= '2027-01-01'::date) AND (EXTRACT(day FROM month) = (1)::numeric)));
alter table runlift.event_config add constraint event_config_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'superseded'::text])));
alter table runlift.giveaway_entries add constraint giveaway_entries_acord_regulament_check CHECK (acord_regulament);
alter table runlift.giveaway_entries add constraint giveaway_entries_email_check CHECK (((char_length(email) >= 5) AND (char_length(email) <= 254)));
alter table runlift.giveaway_entries add constraint giveaway_entries_giveaway_id_fkey FOREIGN KEY (giveaway_id) REFERENCES runlift.giveaways(id) ON DELETE CASCADE;
alter table runlift.giveaway_entries add constraint giveaway_entries_instagram_check CHECK ((instagram ~ '^[a-z0-9._]{1,30}$'::text));
alter table runlift.giveaway_entries add constraint giveaway_entries_nume_check CHECK (((char_length(nume) >= 3) AND (char_length(nume) <= 120)));
alter table runlift.giveaway_entries add constraint giveaway_entries_telefon_check CHECK (((char_length(telefon) >= 8) AND (char_length(telefon) <= 16)));
alter table runlift.giveaways add constraint giveaways_perioada CHECK ((ends_at > starts_at));
alter table runlift.giveaways add constraint giveaways_slug_check CHECK ((slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'::text));
alter table runlift.giveaways add constraint giveaways_titlu_check CHECK (((char_length(titlu) >= 1) AND (char_length(titlu) <= 120)));
alter table runlift.google_admin_links add constraint google_admin_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.admin_users(id) ON DELETE CASCADE;
alter table runlift.google_member_sessions add constraint google_member_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.member_accounts(user_id) ON DELETE CASCADE;
alter table runlift.group_home_settings add constraint group_home_settings_id_check CHECK ((id = 1));
alter table runlift.group_home_settings add constraint group_home_settings_revision_check CHECK ((revision >= 0));
alter table runlift.group_home_settings add constraint group_home_settings_settings_check CHECK ((jsonb_typeof(settings) = 'object'::text));
alter table runlift.homepage_settings add constraint homepage_settings_homepage_mode_check CHECK ((homepage_mode = ANY (ARRAY['community'::text, 'race'::text])));
alter table runlift.homepage_settings add constraint homepage_settings_id_check CHECK ((id = 1));
alter table runlift.launch_notifications add constraint launch_notifications_editie_check CHECK (((editie >= 1) AND (editie <= 100)));
alter table runlift.launch_notifications add constraint launch_notifications_sursa_check CHECK ((sursa = ANY (ARRAY['lansare'::text, 'despre-noi'::text])));
alter table runlift.member_accounts add constraint member_accounts_auth_id_fkey FOREIGN KEY (auth_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table runlift.member_accounts add constraint member_accounts_first_name_check CHECK ((length(first_name) <= 80));
alter table runlift.member_accounts add constraint member_accounts_goal_check CHECK ((length(goal) <= 400));
alter table runlift.member_accounts add constraint member_accounts_group_status_check CHECK ((group_status = ANY (ARRAY['none'::text, 'pending'::text, 'approved'::text, 'declined'::text])));
alter table runlift.member_accounts add constraint member_accounts_last_name_check CHECK ((length(last_name) <= 80));
alter table runlift.member_accounts add constraint member_identity CHECK ((((auth_id IS NOT NULL) AND (user_id = auth_id) AND (google_subject IS NULL) AND (member_email IS NULL)) OR ((auth_id IS NULL) AND (member_email IS NOT NULL))));
alter table runlift.member_passwords add constraint member_passwords_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.member_accounts(user_id) ON DELETE CASCADE;
alter table runlift.member_workouts add constraint member_workouts_day_index_check CHECK (((day_index >= 0) AND (day_index <= 167)));
alter table runlift.member_workouts add constraint member_workouts_effort_check CHECK ((effort ~ '^[1-5]?$'::text));
alter table runlift.member_workouts add constraint member_workouts_note_check CHECK ((length(note) <= 1000));
alter table runlift.member_workouts add constraint member_workouts_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.member_accounts(user_id) ON DELETE CASCADE;
alter table runlift.online_program add constraint online_program_check CHECK (((published IS NULL) = (published_at IS NULL)));
alter table runlift.online_program add constraint online_program_draft_check CHECK ((jsonb_typeof(draft) = 'object'::text));
alter table runlift.online_program add constraint online_program_id_check CHECK ((id = 1));
alter table runlift.online_program add constraint online_program_published_check CHECK ((jsonb_typeof(published) = 'object'::text));
alter table runlift.online_program add constraint online_program_revision_check CHECK ((revision > 0));
alter table runlift.organizer_google_access add constraint organizer_google_access_subject_check CHECK ((length(subject) > 0));
alter table runlift.organizer_google_access add constraint organizer_google_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES runlift.admin_users(id) ON DELETE CASCADE;
alter table runlift.registrations add constraint registrations_acord_check CHECK (acord);
alter table runlift.registrations add constraint registrations_echipa_check CHECK ((char_length(echipa) <= 100));
alter table runlift.registrations add constraint registrations_email_check CHECK (((email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text) AND (char_length(email) <= 254)));
alter table runlift.registrations add constraint registrations_nume_check CHECK (((char_length(TRIM(BOTH FROM nume)) >= 3) AND (char_length(TRIM(BOTH FROM nume)) <= 100)));
alter table runlift.registrations add constraint registrations_telefon_check CHECK ((telefon ~ '^\+?\d{8,15}$'::text));
alter table runlift.site_pages add constraint site_pages_check CHECK (((published IS NULL) = (published_at IS NULL)));
alter table runlift.site_pages add constraint site_pages_draft_check CHECK ((jsonb_typeof(draft) = 'array'::text));
alter table runlift.site_pages add constraint site_pages_page_check CHECK ((page = ANY (ARRAY['event'::text, 'launch'::text, 'waiting'::text, 'group'::text, 'about'::text, 'training'::text, 'online'::text])));
alter table runlift.site_pages add constraint site_pages_published_check CHECK ((jsonb_typeof(published) = 'array'::text));
alter table runlift.site_pages add constraint site_pages_revision_check CHECK ((revision > 0));
alter table runlift.telegram_feedback_invites add constraint telegram_feedback_invites_check CHECK (((member_id IS NULL) = (telegram_user_id IS NULL)));
alter table runlift.telegram_feedback_invites add constraint telegram_feedback_invites_check1 CHECK (((message IS NULL) OR ((member_id IS NOT NULL) AND ((char_length(message) >= 1) AND (char_length(message) <= 600)))));
alter table runlift.telegram_feedback_invites add constraint telegram_feedback_invites_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'unconfirmed'::text])));
alter table runlift.training_dm_log add constraint training_dm_log_kind_check CHECK ((kind = ANY (ARRAY['confirmation'::text, 'reminder'::text])));
alter table runlift.training_dm_log add constraint training_dm_log_outcome_check CHECK ((outcome = ANY (ARRAY['unknown'::text, 'sent'::text, 'failed'::text])));
alter table runlift.training_dm_log add constraint training_dm_log_recipient_check CHECK ((recipient > 0));
alter table runlift.training_reels add constraint training_reels_caption_ok CHECK ((length(btrim(caption)) > 0));
alter table runlift.training_reels add constraint training_reels_url_ok CHECK ((url ~ '^https://www\.instagram\.com/(reel|p)/[A-Za-z0-9_-]{5,32}/$'::text));
alter table runlift.training_reels add constraint training_reels_youtube_ok CHECK ((youtube_id ~ '^[A-Za-z0-9_-]{11}$'::text));
alter table runlift.weekly_workout add constraint weekly_workout_status_check CHECK ((status = ANY (ARRAY['published'::text, 'superseded'::text])));

CREATE INDEX admin_sessions_user_id_idx ON runlift.admin_sessions USING btree (user_id);
CREATE INDEX donation_due ON runlift.donation_members USING btree (due_at) WHERE (delivery = 'queued'::text);
CREATE INDEX email_log_editie_idx ON runlift.email_log USING btree (editie, created_at DESC);
CREATE INDEX email_log_email_idx ON runlift.email_log USING btree (lower(email));
CREATE INDEX email_log_status_idx ON runlift.email_log USING btree (status);
CREATE INDEX event_config_editie_istoric ON runlift.event_config USING btree (editie, published_at DESC);
CREATE UNIQUE INDEX event_config_o_ciorna ON runlift.event_config USING btree (editie) WHERE (status = 'draft'::text);
CREATE UNIQUE INDEX event_config_un_singur_publicat ON runlift.event_config USING btree (status) WHERE (status = 'published'::text);
CREATE INDEX event_waitlist_editie_activi ON runlift.event_waitlist USING btree (editie) WHERE (deleted_at IS NULL);
CREATE UNIQUE INDEX event_waitlist_email_editie_key ON runlift.event_waitlist USING btree (lower(email), editie) WHERE (deleted_at IS NULL);
CREATE UNIQUE INDEX giveaway_entries_email_uniq ON runlift.giveaway_entries USING btree (giveaway_id, lower(email));
CREATE UNIQUE INDEX giveaway_entries_instagram_uniq ON runlift.giveaway_entries USING btree (giveaway_id, instagram);
CREATE UNIQUE INDEX giveaway_entries_telefon_uniq ON runlift.giveaway_entries USING btree (giveaway_id, telefon_cheie);
CREATE INDEX launch_notifications_editie_created_idx ON runlift.launch_notifications USING btree (editie, created_at DESC);
CREATE UNIQUE INDEX launch_notifications_email_editie_idx ON runlift.launch_notifications USING btree (lower(email), editie);
CREATE INDEX launch_notifications_sursa_idx ON runlift.launch_notifications USING btree (sursa, editie, created_at DESC);
CREATE UNIQUE INDEX launch_notifications_token_idx ON runlift.launch_notifications USING btree (token_confirmare);
CREATE INDEX member_email_lookup ON runlift.member_accounts USING btree (lower(member_email));
CREATE INDEX registrations_editie_activi ON runlift.registrations USING btree (editie) WHERE (deleted_at IS NULL);
CREATE UNIQUE INDEX registrations_email_editie_key ON runlift.registrations USING btree (lower(email), editie) WHERE (deleted_at IS NULL);
CREATE UNIQUE INDEX registrations_token_renunt_idx ON runlift.registrations USING btree (token_renunt);
CREATE INDEX telegram_feedback_invites_created_idx ON runlift.telegram_feedback_invites USING btree (created_at, id);
CREATE INDEX telegram_feedback_invites_open_idx ON runlift.telegram_feedback_invites USING btree (created_at, id) WHERE (status = ANY (ARRAY['pending'::text, 'sending'::text]));
CREATE UNIQUE INDEX training_reels_un_numar ON runlift.training_reels USING btree (numar);
CREATE UNIQUE INDEX training_reels_un_youtube ON runlift.training_reels USING btree (youtube_id);
CREATE INDEX weekly_workout_istoric ON runlift.weekly_workout USING btree (creat_la DESC);
CREATE INDEX weekly_workout_program ON runlift.weekly_workout USING btree (numar);
CREATE UNIQUE INDEX weekly_workout_un_publicat_pe_numar ON runlift.weekly_workout USING btree (numar) WHERE (status = 'published'::text);

CREATE TRIGGER event_waitlist_cap_trg BEFORE INSERT ON runlift.event_waitlist FOR EACH ROW EXECUTE FUNCTION runlift.event_waitlist_cap();
CREATE TRIGGER giveaway_entries_guard_trg BEFORE INSERT ON runlift.giveaway_entries FOR EACH ROW EXECUTE FUNCTION runlift.giveaway_entries_guard();
CREATE TRIGGER member_admin_password AFTER DELETE OR UPDATE ON runlift.member_passwords FOR EACH ROW EXECUTE FUNCTION runlift.revoke_member_admin_sessions();
CREATE TRIGGER registrations_autopromote_trg AFTER UPDATE OF deleted_at ON runlift.registrations FOR EACH ROW WHEN (((old.deleted_at IS NULL) AND (new.deleted_at IS NOT NULL))) EXECUTE FUNCTION runlift.auto_promote_from_waitlist();
CREATE TRIGGER registrations_backup_trigger AFTER INSERT OR DELETE OR UPDATE ON runlift.registrations FOR EACH ROW EXECUTE FUNCTION runlift.registrations_backup_sync();
CREATE TRIGGER registrations_forteaza_editia BEFORE INSERT ON runlift.registrations FOR EACH ROW EXECUTE FUNCTION runlift.forteaza_editia_curenta();
CREATE TRIGGER registrations_guard_trg BEFORE INSERT ON runlift.registrations FOR EACH ROW EXECUTE FUNCTION runlift.registrations_guard();
CREATE TRIGGER registrations_locuri_epuizate_trg AFTER INSERT ON runlift.registrations FOR EACH ROW EXECUTE FUNCTION runlift.semnaleaza_locuri_epuizate();
CREATE TRIGGER waitlist_forteaza_editia BEFORE INSERT ON runlift.event_waitlist FOR EACH ROW EXECUTE FUNCTION runlift.forteaza_editia_curenta();

revoke all on function runlift.account_events(p_email text) from public, anon, authenticated, service_role;
revoke all on function runlift.account_portal(uid uuid, mail text, p_action text, p_data jsonb) from public, anon, authenticated, service_role;
revoke all on function runlift.admin_accounts(p_token uuid, p_user uuid, p_action text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_accounts(p_token uuid, p_user uuid, p_action text) to anon;
revoke all on function runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean) to anon;
grant execute on function runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean) to authenticated;
grant execute on function runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean) to service_role;
revoke all on function runlift.admin_check_token(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_check_token(p_token uuid) to anon;
grant execute on function runlift.admin_check_token(p_token uuid) to authenticated;
grant execute on function runlift.admin_check_token(p_token uuid) to service_role;
revoke all on function runlift.admin_create_edition(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_create_edition(p_token uuid) to anon;
grant execute on function runlift.admin_create_edition(p_token uuid) to authenticated;
grant execute on function runlift.admin_create_edition(p_token uuid) to service_role;
revoke all on function runlift.admin_delete_registration(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_delete_registration(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_delete_registration(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_delete_registration(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_delete_training_reel(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_delete_training_reel(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_delete_training_reel(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_delete_training_reel(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_delete_waitlist(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_delete_waitlist(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_delete_waitlist(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_delete_waitlist(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_delete_weekly_workout(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_delete_weekly_workout(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_delete_weekly_workout(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_delete_weekly_workout(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_get_event_config(p_token uuid, p_editie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_get_event_config(p_token uuid, p_editie integer) to anon;
grant execute on function runlift.admin_get_event_config(p_token uuid, p_editie integer) to authenticated;
grant execute on function runlift.admin_get_event_config(p_token uuid, p_editie integer) to service_role;
revoke all on function runlift.admin_giveaway_confirma(p_token uuid, p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_confirma(p_token uuid, p_giveaway_id uuid) to anon;
grant execute on function runlift.admin_giveaway_confirma(p_token uuid, p_giveaway_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_confirma(p_token uuid, p_giveaway_id uuid) to service_role;
revoke all on function runlift.admin_giveaway_date(p_token uuid, p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_date(p_token uuid, p_giveaway_id uuid) to anon;
grant execute on function runlift.admin_giveaway_date(p_token uuid, p_giveaway_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_date(p_token uuid, p_giveaway_id uuid) to service_role;
revoke all on function runlift.admin_giveaway_extrage(p_token uuid, p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_extrage(p_token uuid, p_giveaway_id uuid) to anon;
grant execute on function runlift.admin_giveaway_extrage(p_token uuid, p_giveaway_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_extrage(p_token uuid, p_giveaway_id uuid) to service_role;
revoke all on function runlift.admin_giveaway_extrage_verificat(p_token uuid, p_giveaway_id uuid, p_extras_id uuid, p_confirmat boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_extrage_verificat(p_token uuid, p_giveaway_id uuid, p_extras_id uuid, p_confirmat boolean) to anon;
grant execute on function runlift.admin_giveaway_extrage_verificat(p_token uuid, p_giveaway_id uuid, p_extras_id uuid, p_confirmat boolean) to authenticated;
grant execute on function runlift.admin_giveaway_extrage_verificat(p_token uuid, p_giveaway_id uuid, p_extras_id uuid, p_confirmat boolean) to service_role;
revoke all on function runlift.admin_giveaway_incheie(p_token uuid, p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_incheie(p_token uuid, p_giveaway_id uuid) to anon;
grant execute on function runlift.admin_giveaway_incheie(p_token uuid, p_giveaway_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_incheie(p_token uuid, p_giveaway_id uuid) to service_role;
revoke all on function runlift.admin_giveaway_opreste_inscrierile(p_token uuid, p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_opreste_inscrierile(p_token uuid, p_giveaway_id uuid) to anon;
grant execute on function runlift.admin_giveaway_opreste_inscrierile(p_token uuid, p_giveaway_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_opreste_inscrierile(p_token uuid, p_giveaway_id uuid) to service_role;
revoke all on function runlift.admin_giveaway_sterge(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_sterge(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_giveaway_sterge(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_giveaway_sterge(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_list_editions(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_editions(p_token uuid) to anon;
grant execute on function runlift.admin_list_editions(p_token uuid) to authenticated;
grant execute on function runlift.admin_list_editions(p_token uuid) to service_role;
revoke all on function runlift.admin_list_email_log(p_token uuid, p_editie integer, p_limit integer, p_cu_text boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_email_log(p_token uuid, p_editie integer, p_limit integer, p_cu_text boolean) to anon;
grant execute on function runlift.admin_list_email_log(p_token uuid, p_editie integer, p_limit integer, p_cu_text boolean) to authenticated;
grant execute on function runlift.admin_list_email_log(p_token uuid, p_editie integer, p_limit integer, p_cu_text boolean) to service_role;
revoke all on function runlift.admin_list_email_templates(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_email_templates(p_token uuid) to anon;
grant execute on function runlift.admin_list_email_templates(p_token uuid) to authenticated;
grant execute on function runlift.admin_list_email_templates(p_token uuid) to service_role;
revoke all on function runlift.admin_list_events(p_token uuid, p_limit integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_events(p_token uuid, p_limit integer) to anon;
grant execute on function runlift.admin_list_events(p_token uuid, p_limit integer) to authenticated;
grant execute on function runlift.admin_list_events(p_token uuid, p_limit integer) to service_role;
revoke all on function runlift.admin_list_launch_notifications(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_launch_notifications(p_token uuid) to anon;
grant execute on function runlift.admin_list_launch_notifications(p_token uuid) to authenticated;
grant execute on function runlift.admin_list_launch_notifications(p_token uuid) to service_role;
revoke all on function runlift.admin_list_registrations(p_token uuid, p_editie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_registrations(p_token uuid, p_editie integer) to anon;
grant execute on function runlift.admin_list_registrations(p_token uuid, p_editie integer) to authenticated;
grant execute on function runlift.admin_list_registrations(p_token uuid, p_editie integer) to service_role;
revoke all on function runlift.admin_list_training_reels(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_training_reels(p_token uuid) to anon;
grant execute on function runlift.admin_list_training_reels(p_token uuid) to authenticated;
grant execute on function runlift.admin_list_training_reels(p_token uuid) to service_role;
revoke all on function runlift.admin_list_waitlist(p_token uuid, p_editie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_waitlist(p_token uuid, p_editie integer) to anon;
grant execute on function runlift.admin_list_waitlist(p_token uuid, p_editie integer) to authenticated;
grant execute on function runlift.admin_list_waitlist(p_token uuid, p_editie integer) to service_role;
revoke all on function runlift.admin_list_weekly_workout(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_list_weekly_workout(p_token uuid) to anon;
grant execute on function runlift.admin_list_weekly_workout(p_token uuid) to authenticated;
grant execute on function runlift.admin_list_weekly_workout(p_token uuid) to service_role;
revoke all on function runlift.admin_login(p_username text, p_password text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_login(p_username text, p_password text) to anon;
grant execute on function runlift.admin_login(p_username text, p_password text) to authenticated;
grant execute on function runlift.admin_login(p_username text, p_password text) to service_role;
revoke all on function runlift.admin_logout(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_logout(p_token uuid) to anon;
grant execute on function runlift.admin_logout(p_token uuid) to authenticated;
grant execute on function runlift.admin_logout(p_token uuid) to service_role;
revoke all on function runlift.admin_move_training_reel(p_token uuid, p_id uuid, p_directie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_move_training_reel(p_token uuid, p_id uuid, p_directie integer) to anon;
grant execute on function runlift.admin_move_training_reel(p_token uuid, p_id uuid, p_directie integer) to authenticated;
grant execute on function runlift.admin_move_training_reel(p_token uuid, p_id uuid, p_directie integer) to service_role;
revoke all on function runlift.admin_move_weekly_workout(p_token uuid, p_id uuid, p_directie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_move_weekly_workout(p_token uuid, p_id uuid, p_directie integer) to anon;
grant execute on function runlift.admin_move_weekly_workout(p_token uuid, p_id uuid, p_directie integer) to authenticated;
grant execute on function runlift.admin_move_weekly_workout(p_token uuid, p_id uuid, p_directie integer) to service_role;
revoke all on function runlift.admin_organizer(p_token uuid, p_user uuid, p_action text, p_password text, p_email text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_organizer(p_token uuid, p_user uuid, p_action text, p_password text, p_email text) to anon;
revoke all on function runlift.admin_promote_waitlist(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_promote_waitlist(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_promote_waitlist(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_promote_waitlist(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_publish_event_config(p_token uuid, p_editie integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_publish_event_config(p_token uuid, p_editie integer) to anon;
grant execute on function runlift.admin_publish_event_config(p_token uuid, p_editie integer) to authenticated;
grant execute on function runlift.admin_publish_event_config(p_token uuid, p_editie integer) to service_role;
revoke all on function runlift.admin_read_online_program(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_read_online_program(p_token uuid) to anon;
grant execute on function runlift.admin_read_online_program(p_token uuid) to authenticated;
grant execute on function runlift.admin_read_online_program(p_token uuid) to service_role;
revoke all on function runlift.admin_read_site_page(p_token uuid, p_page text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_read_site_page(p_token uuid, p_page text) to anon;
grant execute on function runlift.admin_read_site_page(p_token uuid, p_page text) to authenticated;
grant execute on function runlift.admin_read_site_page(p_token uuid, p_page text) to service_role;
revoke all on function runlift.admin_replay_anunt_lookup(p_token uuid, p_log_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_replay_anunt_lookup(p_token uuid, p_log_id uuid) to service_role;
revoke all on function runlift.admin_replay_lookup(p_token uuid, p_log_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_replay_lookup(p_token uuid, p_log_id uuid) to anon;
grant execute on function runlift.admin_replay_lookup(p_token uuid, p_log_id uuid) to authenticated;
grant execute on function runlift.admin_replay_lookup(p_token uuid, p_log_id uuid) to service_role;
revoke all on function runlift.admin_restore_event_config(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_restore_event_config(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_restore_event_config(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_restore_event_config(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_restore_weekly_workout(p_token uuid, p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_restore_weekly_workout(p_token uuid, p_id uuid) to anon;
grant execute on function runlift.admin_restore_weekly_workout(p_token uuid, p_id uuid) to authenticated;
grant execute on function runlift.admin_restore_weekly_workout(p_token uuid, p_id uuid) to service_role;
revoke all on function runlift.admin_sala_birthdays_status(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_birthdays_status(p_token uuid) to anon;
grant execute on function runlift.admin_sala_birthdays_status(p_token uuid) to authenticated;
grant execute on function runlift.admin_sala_birthdays_status(p_token uuid) to service_role;
revoke all on function runlift.admin_sala_comanda(p_token uuid, p_actiune text, p_html text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_comanda(p_token uuid, p_actiune text, p_html text) to anon;
grant execute on function runlift.admin_sala_comanda(p_token uuid, p_actiune text, p_html text) to authenticated;
grant execute on function runlift.admin_sala_comanda(p_token uuid, p_actiune text, p_html text) to service_role;
revoke all on function runlift.admin_sala_date(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_date(p_token uuid) to anon;
grant execute on function runlift.admin_sala_date(p_token uuid) to authenticated;
grant execute on function runlift.admin_sala_date(p_token uuid) to service_role;
revoke all on function runlift.admin_sala_donations(p_token uuid, p_month date, p_change jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_donations(p_token uuid, p_month date, p_change jsonb) to anon;
revoke all on function runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer) to anon;
grant execute on function runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer) to authenticated;
grant execute on function runlift.admin_sala_feedback_dashboard(p_token uuid, p_days integer) to service_role;
revoke all on function runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid, p_message text, p_expected_telegram_user_id bigint) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid, p_message text, p_expected_telegram_user_id bigint) to anon;
grant execute on function runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid, p_message text, p_expected_telegram_user_id bigint) to authenticated;
grant execute on function runlift.admin_sala_feedback_invite(p_token uuid, p_request uuid, p_member_id uuid, p_message text, p_expected_telegram_user_id bigint) to service_role;
revoke all on function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid) to anon;
grant execute on function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid) to authenticated;
grant execute on function runlift.admin_sala_feedback_profile(p_token uuid, p_member_id uuid) to service_role;
revoke all on function runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid) to anon;
grant execute on function runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid) to authenticated;
grant execute on function runlift.admin_sala_leaga_cont(p_token uuid, p_telegram_id bigint, p_membru uuid) to service_role;
revoke all on function runlift.admin_sala_marcheaza_verificat(p_token uuid, p_comanda uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_marcheaza_verificat(p_token uuid, p_comanda uuid) to anon;
grant execute on function runlift.admin_sala_marcheaza_verificat(p_token uuid, p_comanda uuid) to authenticated;
grant execute on function runlift.admin_sala_marcheaza_verificat(p_token uuid, p_comanda uuid) to service_role;
revoke all on function runlift.admin_sala_membru_din_cont(p_token uuid, p_telegram_id bigint, p_nume text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_membru_din_cont(p_token uuid, p_telegram_id bigint, p_nume text) to anon;
grant execute on function runlift.admin_sala_membru_din_cont(p_token uuid, p_telegram_id bigint, p_nume text) to authenticated;
grant execute on function runlift.admin_sala_membru_din_cont(p_token uuid, p_telegram_id bigint, p_nume text) to service_role;
revoke all on function runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint) to anon;
grant execute on function runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint) to authenticated;
grant execute on function runlift.admin_sala_onboarding_profile(p_token uuid, p_telegram_id bigint) to service_role;
revoke all on function runlift.admin_sala_porneste_bot(p_token uuid, p_pornit boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_porneste_bot(p_token uuid, p_pornit boolean) to anon;
grant execute on function runlift.admin_sala_porneste_bot(p_token uuid, p_pornit boolean) to authenticated;
grant execute on function runlift.admin_sala_porneste_bot(p_token uuid, p_pornit boolean) to service_role;
revoke all on function runlift.admin_sala_read_birthday(p_token uuid, p_membru uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_read_birthday(p_token uuid, p_membru uuid) to anon;
grant execute on function runlift.admin_sala_read_birthday(p_token uuid, p_membru uuid) to authenticated;
grant execute on function runlift.admin_sala_read_birthday(p_token uuid, p_membru uuid) to service_role;
revoke all on function runlift.admin_sala_rezumat(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_rezumat(p_token uuid) to anon;
grant execute on function runlift.admin_sala_rezumat(p_token uuid) to authenticated;
grant execute on function runlift.admin_sala_rezumat(p_token uuid) to service_role;
revoke all on function runlift.admin_sala_salveaza_config(p_token uuid, p_config jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_salveaza_config(p_token uuid, p_config jsonb) to anon;
grant execute on function runlift.admin_sala_salveaza_config(p_token uuid, p_config jsonb) to authenticated;
grant execute on function runlift.admin_sala_salveaza_config(p_token uuid, p_config jsonb) to service_role;
revoke all on function runlift.admin_sala_salveaza_membru(p_token uuid, p_membru uuid, p_nume text, p_telegram_id bigint, p_telegram_user text, p_status text, p_admin boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_salveaza_membru(p_token uuid, p_membru uuid, p_nume text, p_telegram_id bigint, p_telegram_user text, p_status text, p_admin boolean) to anon;
grant execute on function runlift.admin_sala_salveaza_membru(p_token uuid, p_membru uuid, p_nume text, p_telegram_id bigint, p_telegram_user text, p_status text, p_admin boolean) to authenticated;
grant execute on function runlift.admin_sala_salveaza_membru(p_token uuid, p_membru uuid, p_nume text, p_telegram_id bigint, p_telegram_user text, p_status text, p_admin boolean) to service_role;
revoke all on function runlift.admin_sala_scoate_din_grup(p_token uuid, p_membru uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_scoate_din_grup(p_token uuid, p_membru uuid) to anon;
grant execute on function runlift.admin_sala_scoate_din_grup(p_token uuid, p_membru uuid) to authenticated;
grant execute on function runlift.admin_sala_scoate_din_grup(p_token uuid, p_membru uuid) to service_role;
revoke all on function runlift.admin_sala_set_birthday(p_token uuid, p_membru uuid, p_telegram_id bigint, p_day integer, p_month integer) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_set_birthday(p_token uuid, p_membru uuid, p_telegram_id bigint, p_day integer, p_month integer) to anon;
grant execute on function runlift.admin_sala_set_birthday(p_token uuid, p_membru uuid, p_telegram_id bigint, p_day integer, p_month integer) to authenticated;
grant execute on function runlift.admin_sala_set_birthday(p_token uuid, p_membru uuid, p_telegram_id bigint, p_day integer, p_month integer) to service_role;
revoke all on function runlift.admin_sala_set_prezenta(p_token uuid, p_sesiune uuid, p_membru uuid, p_raspuns text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_set_prezenta(p_token uuid, p_sesiune uuid, p_membru uuid, p_raspuns text) to anon;
grant execute on function runlift.admin_sala_set_prezenta(p_token uuid, p_sesiune uuid, p_membru uuid, p_raspuns text) to authenticated;
grant execute on function runlift.admin_sala_set_prezenta(p_token uuid, p_sesiune uuid, p_membru uuid, p_raspuns text) to service_role;
revoke all on function runlift.admin_sala_seteaza_antrenament(p_token uuid, p_data date, p_anulat boolean, p_motiv text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_seteaza_antrenament(p_token uuid, p_data date, p_anulat boolean, p_motiv text) to anon;
grant execute on function runlift.admin_sala_seteaza_antrenament(p_token uuid, p_data date, p_anulat boolean, p_motiv text) to authenticated;
grant execute on function runlift.admin_sala_seteaza_antrenament(p_token uuid, p_data date, p_anulat boolean, p_motiv text) to service_role;
revoke all on function runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid) to anon;
grant execute on function runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid) to authenticated;
grant execute on function runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid) to service_role;
revoke all on function runlift.admin_sala_verifica_membri(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_verifica_membri(p_token uuid) to anon;
grant execute on function runlift.admin_sala_verifica_membri(p_token uuid) to authenticated;
grant execute on function runlift.admin_sala_verifica_membri(p_token uuid) to service_role;
revoke all on function runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid) to anon;
grant execute on function runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid) to authenticated;
grant execute on function runlift.admin_sala_voturi(p_token uuid, p_sesiune uuid) to service_role;
revoke all on function runlift.admin_save_email_template(p_token uuid, p_cheie text, p_subiect text, p_text text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_save_email_template(p_token uuid, p_cheie text, p_subiect text, p_text text) to anon;
grant execute on function runlift.admin_save_email_template(p_token uuid, p_cheie text, p_subiect text, p_text text) to authenticated;
grant execute on function runlift.admin_save_email_template(p_token uuid, p_cheie text, p_subiect text, p_text text) to service_role;
revoke all on function runlift.admin_save_event_config_draft(p_token uuid, p_editie integer, p_config jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_save_event_config_draft(p_token uuid, p_editie integer, p_config jsonb) to anon;
grant execute on function runlift.admin_save_event_config_draft(p_token uuid, p_editie integer, p_config jsonb) to authenticated;
grant execute on function runlift.admin_save_event_config_draft(p_token uuid, p_editie integer, p_config jsonb) to service_role;
revoke all on function runlift.admin_save_training_reel(p_token uuid, p_id uuid, p_youtube text, p_caption text, p_url text, p_vizibil boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_save_training_reel(p_token uuid, p_id uuid, p_youtube text, p_caption text, p_url text, p_vizibil boolean) to anon;
grant execute on function runlift.admin_save_training_reel(p_token uuid, p_id uuid, p_youtube text, p_caption text, p_url text, p_vizibil boolean) to authenticated;
grant execute on function runlift.admin_save_training_reel(p_token uuid, p_id uuid, p_youtube text, p_caption text, p_url text, p_vizibil boolean) to service_role;
revoke all on function runlift.admin_save_weekly_workout(p_token uuid, p_id uuid, p_titlu text, p_corp text, p_vizibil boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_save_weekly_workout(p_token uuid, p_id uuid, p_titlu text, p_corp text, p_vizibil boolean) to anon;
grant execute on function runlift.admin_save_weekly_workout(p_token uuid, p_id uuid, p_titlu text, p_corp text, p_vizibil boolean) to authenticated;
grant execute on function runlift.admin_save_weekly_workout(p_token uuid, p_id uuid, p_titlu text, p_corp text, p_vizibil boolean) to service_role;
revoke all on function runlift.admin_set_coming_soon(p_token uuid, p_show boolean, p_launch_at text, p_next_edition_at text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_set_coming_soon(p_token uuid, p_show boolean, p_launch_at text, p_next_edition_at text) to anon;
grant execute on function runlift.admin_set_coming_soon(p_token uuid, p_show boolean, p_launch_at text, p_next_edition_at text) to authenticated;
grant execute on function runlift.admin_set_coming_soon(p_token uuid, p_show boolean, p_launch_at text, p_next_edition_at text) to service_role;
revoke all on function runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb) to anon;
grant execute on function runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb) to authenticated;
revoke all on function runlift.admin_set_homepage_giveaway(p_token uuid, p_visible boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_set_homepage_giveaway(p_token uuid, p_visible boolean) to anon;
grant execute on function runlift.admin_set_homepage_giveaway(p_token uuid, p_visible boolean) to authenticated;
grant execute on function runlift.admin_set_homepage_giveaway(p_token uuid, p_visible boolean) to service_role;
revoke all on function runlift.admin_set_homepage_mode(p_token uuid, p_mode text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_set_homepage_mode(p_token uuid, p_mode text) to anon;
grant execute on function runlift.admin_set_homepage_mode(p_token uuid, p_mode text) to authenticated;
grant execute on function runlift.admin_set_homepage_mode(p_token uuid, p_mode text) to service_role;
revoke all on function runlift.admin_set_homepage_order(p_token uuid, p_trial_first boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_set_homepage_order(p_token uuid, p_trial_first boolean) to anon;
grant execute on function runlift.admin_set_homepage_order(p_token uuid, p_trial_first boolean) to authenticated;
grant execute on function runlift.admin_set_homepage_order(p_token uuid, p_trial_first boolean) to service_role;
revoke all on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean, p_version integer, p_correction boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean, p_version integer, p_correction boolean) to anon;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean, p_version integer, p_correction boolean) to authenticated;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean, p_version integer, p_correction boolean) to service_role;
revoke all on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean) to anon;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean) to authenticated;
grant execute on function runlift.admin_trial_attendance(p_token uuid, p_booking uuid, p_attended boolean) to service_role;
revoke all on function runlift.admin_trial_config(p_token uuid, p_config jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_config(p_token uuid, p_config jsonb) to anon;
grant execute on function runlift.admin_trial_config(p_token uuid, p_config jsonb) to authenticated;
grant execute on function runlift.admin_trial_config(p_token uuid, p_config jsonb) to service_role;
revoke all on function runlift.admin_trial_data(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_data(p_token uuid) to anon;
grant execute on function runlift.admin_trial_data(p_token uuid) to authenticated;
grant execute on function runlift.admin_trial_data(p_token uuid) to service_role;
revoke all on function runlift.admin_trial_reply(p_token uuid, p_question uuid, p_response text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_reply(p_token uuid, p_question uuid, p_response text) to anon;
grant execute on function runlift.admin_trial_reply(p_token uuid, p_question uuid, p_response text) to authenticated;
grant execute on function runlift.admin_trial_reply(p_token uuid, p_question uuid, p_response text) to service_role;
revoke all on function runlift.admin_trial_retry(p_token uuid, p_message uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_trial_retry(p_token uuid, p_message uuid) to anon;
grant execute on function runlift.admin_trial_retry(p_token uuid, p_message uuid) to authenticated;
grant execute on function runlift.admin_trial_retry(p_token uuid, p_message uuid) to service_role;
revoke all on function runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean) to anon;
grant execute on function runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean) to authenticated;
grant execute on function runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean) to service_role;
revoke all on function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean) to anon;
grant execute on function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean) to authenticated;
grant execute on function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean) to service_role;
revoke all on function runlift.admin_update_registration(p_token uuid, p_id uuid, p_nume text, p_telefon text, p_email text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_update_registration(p_token uuid, p_id uuid, p_nume text, p_telefon text, p_email text) to anon;
grant execute on function runlift.admin_update_registration(p_token uuid, p_id uuid, p_nume text, p_telefon text, p_email text) to authenticated;
grant execute on function runlift.admin_update_registration(p_token uuid, p_id uuid, p_nume text, p_telefon text, p_email text) to service_role;
revoke all on function runlift.admin_write_online_program(p_token uuid, p_revision integer, p_program jsonb, p_action text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_write_online_program(p_token uuid, p_revision integer, p_program jsonb, p_action text) to anon;
grant execute on function runlift.admin_write_online_program(p_token uuid, p_revision integer, p_program jsonb, p_action text) to authenticated;
grant execute on function runlift.admin_write_online_program(p_token uuid, p_revision integer, p_program jsonb, p_action text) to service_role;
revoke all on function runlift.admin_write_site_page(p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean, p_modular boolean) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_write_site_page(p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean, p_modular boolean) to anon;
grant execute on function runlift.admin_write_site_page(p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean, p_modular boolean) to authenticated;
grant execute on function runlift.admin_write_site_page(p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean, p_modular boolean) to service_role;
revoke all on function runlift.anunt_recipients(p_exclude text[]) from public, anon, authenticated, service_role;
grant execute on function runlift.anunt_recipients(p_exclude text[]) to service_role;
revoke all on function runlift.auto_promote_from_waitlist() from public, anon, authenticated, service_role;
grant execute on function runlift.auto_promote_from_waitlist() to anon;
grant execute on function runlift.auto_promote_from_waitlist() to authenticated;
grant execute on function runlift.auto_promote_from_waitlist() to service_role;
revoke all on function runlift.broadcast_once(p_key text) from public, anon, authenticated, service_role;
grant execute on function runlift.broadcast_once(p_key text) to service_role;
revoke all on function runlift.broadcast_secret() from public, anon, authenticated, service_role;
grant execute on function runlift.broadcast_secret() to anon;
grant execute on function runlift.broadcast_secret() to authenticated;
grant execute on function runlift.broadcast_secret() to service_role;
revoke all on function runlift.claim_donation() from public, anon, authenticated, service_role;
grant execute on function runlift.claim_donation() to service_role;
revoke all on function runlift.claim_training_dm(p_group text, p_user bigint, p_session uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.claim_training_dm(p_group text, p_user bigint, p_session uuid) to service_role;
revoke all on function runlift.confirm_lookup(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.confirm_lookup(p_id uuid) to anon;
grant execute on function runlift.confirm_lookup(p_id uuid) to authenticated;
grant execute on function runlift.confirm_lookup(p_id uuid) to service_role;
revoke all on function runlift.confirm_signup(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.confirm_signup(p_token uuid) to anon;
grant execute on function runlift.confirm_signup(p_token uuid) to authenticated;
grant execute on function runlift.confirm_signup(p_token uuid) to service_role;
revoke all on function runlift.current_event_edition() from public, anon, authenticated, service_role;
grant execute on function runlift.current_event_edition() to anon;
grant execute on function runlift.current_event_edition() to authenticated;
grant execute on function runlift.current_event_edition() to service_role;
revoke all on function runlift.current_launch_edition() from public, anon, authenticated, service_role;
grant execute on function runlift.current_launch_edition() to anon;
grant execute on function runlift.current_launch_edition() to authenticated;
grant execute on function runlift.current_launch_edition() to service_role;
revoke all on function runlift.decline_spot(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.decline_spot(p_token uuid) to anon;
grant execute on function runlift.decline_spot(p_token uuid) to authenticated;
grant execute on function runlift.decline_spot(p_token uuid) to service_role;
revoke all on function runlift.donation_roster() from public, anon, authenticated, service_role;
revoke all on function runlift.donations(p_month date, p_change jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.donations(p_month date, p_change jsonb) to service_role;
revoke all on function runlift.edition2_recipients() from public, anon, authenticated, service_role;
grant execute on function runlift.edition2_recipients() to anon;
grant execute on function runlift.edition2_recipients() to authenticated;
grant execute on function runlift.edition2_recipients() to service_role;
revoke all on function runlift.escaladeaza(p_tip text, p_cheie text, p_subiect text, p_detaliu text, p_editie smallint) from public, anon, authenticated, service_role;
grant execute on function runlift.escaladeaza(p_tip text, p_cheie text, p_subiect text, p_detaliu text, p_editie smallint) to service_role;
revoke all on function runlift.event_config_validate(p_config jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.event_config_validate(p_config jsonb) to anon;
grant execute on function runlift.event_config_validate(p_config jsonb) to authenticated;
grant execute on function runlift.event_config_validate(p_config jsonb) to service_role;
revoke all on function runlift.event_waitlist_cap() from public, anon, authenticated, service_role;
grant execute on function runlift.event_waitlist_cap() to anon;
grant execute on function runlift.event_waitlist_cap() to authenticated;
grant execute on function runlift.event_waitlist_cap() to service_role;
revoke all on function runlift.finish_donation(p_month date, p_id bigint, p_status text) from public, anon, authenticated, service_role;
grant execute on function runlift.finish_donation(p_month date, p_id bigint, p_status text) to service_role;
revoke all on function runlift.finish_training_dm(p_session uuid, p_user bigint, p_kind text, p_outcome text) from public, anon, authenticated, service_role;
grant execute on function runlift.finish_training_dm(p_session uuid, p_user bigint, p_kind text, p_outcome text) to service_role;
revoke all on function runlift.forteaza_editia_curenta() from public, anon, authenticated, service_role;
grant execute on function runlift.forteaza_editia_curenta() to service_role;
revoke all on function runlift.giveaway_cheie_telefon(p_telefon text) from public, anon, authenticated, service_role;
grant execute on function runlift.giveaway_cheie_telefon(p_telefon text) to service_role;
revoke all on function runlift.giveaway_curent() from public, anon, authenticated, service_role;
grant execute on function runlift.giveaway_curent() to service_role;
revoke all on function runlift.giveaway_entries_guard() from public, anon, authenticated, service_role;
grant execute on function runlift.giveaway_entries_guard() to service_role;
revoke all on function runlift.giveaway_stare(p_giveaway_id uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.giveaway_stare(p_giveaway_id uuid) to service_role;
revoke all on function runlift.google_exchange(p_kind text, p_nonce text, p_subject text, p_email text) from public, anon, authenticated, service_role;
grant execute on function runlift.google_exchange(p_kind text, p_nonce text, p_subject text, p_email text) to service_role;
revoke all on function runlift.google_manage(p_username text, p_password text, p_action text, p_ticket uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.google_manage(p_username text, p_password text, p_action text, p_ticket uuid) to anon;
revoke all on function runlift.google_member(p_token uuid, p_action text, p_data jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.google_member(p_token uuid, p_action text, p_data jsonb) to anon;
revoke all on function runlift.info_lookup(p_email text) from public, anon, authenticated, service_role;
grant execute on function runlift.info_lookup(p_email text) to anon;
grant execute on function runlift.info_lookup(p_email text) to authenticated;
grant execute on function runlift.info_lookup(p_email text) to service_role;
revoke all on function runlift.info_template() from public, anon, authenticated, service_role;
grant execute on function runlift.info_template() to anon;
grant execute on function runlift.info_template() to authenticated;
grant execute on function runlift.info_template() to service_role;
revoke all on function runlift.log_emails(p_rows jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.log_emails(p_rows jsonb) to service_role;
revoke all on function runlift.mark_confirmation_sent(p_email text) from public, anon, authenticated, service_role;
grant execute on function runlift.mark_confirmation_sent(p_email text) to anon;
grant execute on function runlift.mark_confirmation_sent(p_email text) to authenticated;
grant execute on function runlift.mark_confirmation_sent(p_email text) to service_role;
revoke all on function runlift.maybe_send_reminder() from public, anon, authenticated, service_role;
grant execute on function runlift.maybe_send_reminder() to service_role;
revoke all on function runlift.member_portal(p_action text, p_data jsonb) from public, anon, authenticated, service_role;
revoke all on function runlift.online_program_valid(p_program jsonb, p_publish boolean) from public, anon, authenticated, service_role;
revoke all on function runlift.operator_email() from public, anon, authenticated, service_role;
grant execute on function runlift.operator_email() to service_role;
revoke all on function runlift.password_exchange(p_action text, p_email text, p_proof text, p_salt text, p_digest text) from public, anon, authenticated, service_role;
grant execute on function runlift.password_exchange(p_action text, p_email text, p_proof text, p_salt text, p_digest text) to service_role;
revoke all on function runlift.public_config() from public, anon, authenticated, service_role;
grant execute on function runlift.public_config() to anon;
grant execute on function runlift.public_config() to authenticated;
grant execute on function runlift.public_config() to service_role;
revoke all on function runlift.public_giveaway() from public, anon, authenticated, service_role;
grant execute on function runlift.public_giveaway() to anon;
grant execute on function runlift.public_giveaway() to authenticated;
grant execute on function runlift.public_giveaway() to service_role;
revoke all on function runlift.public_group_home_settings() from public, anon, authenticated, service_role;
grant execute on function runlift.public_group_home_settings() to anon;
grant execute on function runlift.public_group_home_settings() to authenticated;
revoke all on function runlift.public_homepage() from public, anon, authenticated, service_role;
grant execute on function runlift.public_homepage() to anon;
grant execute on function runlift.public_homepage() to authenticated;
grant execute on function runlift.public_homepage() to service_role;
revoke all on function runlift.public_online_program() from public, anon, authenticated, service_role;
grant execute on function runlift.public_online_program() to service_role;
revoke all on function runlift.public_stats() from public, anon, authenticated, service_role;
grant execute on function runlift.public_stats() to anon;
grant execute on function runlift.public_stats() to authenticated;
grant execute on function runlift.public_stats() to service_role;
revoke all on function runlift.public_training_reels() from public, anon, authenticated, service_role;
grant execute on function runlift.public_training_reels() to anon;
grant execute on function runlift.public_training_reels() to authenticated;
grant execute on function runlift.public_training_reels() to service_role;
revoke all on function runlift.public_trial_config() from public, anon, authenticated, service_role;
grant execute on function runlift.public_trial_config() to anon;
grant execute on function runlift.public_trial_config() to authenticated;
grant execute on function runlift.public_trial_config() to service_role;
revoke all on function runlift.public_weekly_workouts() from public, anon, authenticated, service_role;
grant execute on function runlift.public_weekly_workouts() to anon;
grant execute on function runlift.public_weekly_workouts() to authenticated;
grant execute on function runlift.public_weekly_workouts() to service_role;
revoke all on function runlift.registrations_backup_sync() from public, anon, authenticated, service_role;
grant execute on function runlift.registrations_backup_sync() to anon;
grant execute on function runlift.registrations_backup_sync() to authenticated;
grant execute on function runlift.registrations_backup_sync() to service_role;
revoke all on function runlift.registrations_guard() from public, anon, authenticated, service_role;
grant execute on function runlift.registrations_guard() to anon;
grant execute on function runlift.registrations_guard() to authenticated;
grant execute on function runlift.registrations_guard() to service_role;
revoke all on function runlift.revoke_member_admin_sessions() from public, anon, authenticated, service_role;
revoke all on function runlift.sala_azi() from public, anon, authenticated, service_role;
revoke all on function runlift.sala_capture_poll() from public, anon, authenticated, service_role;
grant execute on function runlift.sala_capture_poll() to service_role;
revoke all on function runlift.sala_jurnal(p_token uuid, p_tip text, p_detaliu jsonb) from public, anon, authenticated, service_role;
revoke all on function runlift.scrie_scalarele_editiei(p_config jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.scrie_scalarele_editiei(p_config jsonb) to service_role;
revoke all on function runlift.semnaleaza_locuri_epuizate() from public, anon, authenticated, service_role;
grant execute on function runlift.semnaleaza_locuri_epuizate() to anon;
grant execute on function runlift.semnaleaza_locuri_epuizate() to authenticated;
grant execute on function runlift.semnaleaza_locuri_epuizate() to service_role;
revoke all on function runlift.template_lookup(p_cheie text) from public, anon, authenticated, service_role;
grant execute on function runlift.template_lookup(p_cheie text) to anon;
grant execute on function runlift.template_lookup(p_cheie text) to authenticated;
grant execute on function runlift.template_lookup(p_cheie text) to service_role;
revoke all on function runlift.unsubscribe(p_token uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.unsubscribe(p_token uuid) to anon;
grant execute on function runlift.unsubscribe(p_token uuid) to authenticated;
grant execute on function runlift.unsubscribe(p_token uuid) to service_role;
revoke all on function runlift.waitlist_cap() from public, anon, authenticated, service_role;
grant execute on function runlift.waitlist_cap() to anon;
grant execute on function runlift.waitlist_cap() to authenticated;
grant execute on function runlift.waitlist_cap() to service_role;
revoke all on function runlift.waitlist_recipients() from public, anon, authenticated, service_role;
grant execute on function runlift.waitlist_recipients() to anon;
grant execute on function runlift.waitlist_recipients() to authenticated;
grant execute on function runlift.waitlist_recipients() to service_role;

revoke all on table runlift.admin_events from public, anon, authenticated, service_role;
grant select on table runlift.admin_events to service_role;
grant insert on table runlift.admin_events to service_role;
grant update on table runlift.admin_events to service_role;
grant delete on table runlift.admin_events to service_role;
alter table runlift.admin_events enable row level security;
revoke all on table runlift.admin_login_attempts from public, anon, authenticated, service_role;
grant select on table runlift.admin_login_attempts to service_role;
grant insert on table runlift.admin_login_attempts to service_role;
grant update on table runlift.admin_login_attempts to service_role;
grant delete on table runlift.admin_login_attempts to service_role;
alter table runlift.admin_login_attempts enable row level security;
revoke all on table runlift.admin_sessions from public, anon, authenticated, service_role;
grant select on table runlift.admin_sessions to service_role;
grant insert on table runlift.admin_sessions to service_role;
grant update on table runlift.admin_sessions to service_role;
grant delete on table runlift.admin_sessions to service_role;
alter table runlift.admin_sessions enable row level security;
revoke all on table runlift.admin_users from public, anon, authenticated, service_role;
grant select on table runlift.admin_users to service_role;
grant insert on table runlift.admin_users to service_role;
grant update on table runlift.admin_users to service_role;
grant delete on table runlift.admin_users to service_role;
alter table runlift.admin_users enable row level security;
revoke all on table runlift.app_config from public, anon, authenticated, service_role;
grant select on table runlift.app_config to anon;
grant insert on table runlift.app_config to anon;
grant update on table runlift.app_config to anon;
grant delete on table runlift.app_config to anon;
grant select on table runlift.app_config to authenticated;
grant insert on table runlift.app_config to authenticated;
grant update on table runlift.app_config to authenticated;
grant delete on table runlift.app_config to authenticated;
grant select on table runlift.app_config to service_role;
grant insert on table runlift.app_config to service_role;
grant update on table runlift.app_config to service_role;
grant delete on table runlift.app_config to service_role;
alter table runlift.app_config enable row level security;
revoke all on table runlift.donation_members from public, anon, authenticated, service_role;
alter table runlift.donation_members enable row level security;
revoke all on table runlift.donation_months from public, anon, authenticated, service_role;
alter table runlift.donation_months enable row level security;
revoke all on table runlift.email_log from public, anon, authenticated, service_role;
grant select on table runlift.email_log to anon;
grant insert on table runlift.email_log to anon;
grant update on table runlift.email_log to anon;
grant delete on table runlift.email_log to anon;
grant select on table runlift.email_log to authenticated;
grant insert on table runlift.email_log to authenticated;
grant update on table runlift.email_log to authenticated;
grant delete on table runlift.email_log to authenticated;
grant select on table runlift.email_log to service_role;
grant insert on table runlift.email_log to service_role;
grant update on table runlift.email_log to service_role;
grant delete on table runlift.email_log to service_role;
alter table runlift.email_log enable row level security;
revoke all on table runlift.email_templates from public, anon, authenticated, service_role;
grant select on table runlift.email_templates to anon;
grant insert on table runlift.email_templates to anon;
grant update on table runlift.email_templates to anon;
grant delete on table runlift.email_templates to anon;
grant select on table runlift.email_templates to authenticated;
grant insert on table runlift.email_templates to authenticated;
grant update on table runlift.email_templates to authenticated;
grant delete on table runlift.email_templates to authenticated;
grant select on table runlift.email_templates to service_role;
grant insert on table runlift.email_templates to service_role;
grant update on table runlift.email_templates to service_role;
grant delete on table runlift.email_templates to service_role;
alter table runlift.email_templates enable row level security;
revoke all on table runlift.event_config from public, anon, authenticated, service_role;
grant select on table runlift.event_config to anon;
grant insert on table runlift.event_config to anon;
grant update on table runlift.event_config to anon;
grant delete on table runlift.event_config to anon;
grant select on table runlift.event_config to authenticated;
grant insert on table runlift.event_config to authenticated;
grant update on table runlift.event_config to authenticated;
grant delete on table runlift.event_config to authenticated;
grant select on table runlift.event_config to service_role;
grant insert on table runlift.event_config to service_role;
grant update on table runlift.event_config to service_role;
grant delete on table runlift.event_config to service_role;
alter table runlift.event_config enable row level security;
revoke all on table runlift.event_waitlist from public, anon, authenticated, service_role;
grant select on table runlift.event_waitlist to anon;
grant update on table runlift.event_waitlist to anon;
grant delete on table runlift.event_waitlist to anon;
grant select on table runlift.event_waitlist to authenticated;
grant insert on table runlift.event_waitlist to authenticated;
grant update on table runlift.event_waitlist to authenticated;
grant delete on table runlift.event_waitlist to authenticated;
grant select on table runlift.event_waitlist to service_role;
grant insert on table runlift.event_waitlist to service_role;
grant update on table runlift.event_waitlist to service_role;
grant delete on table runlift.event_waitlist to service_role;
alter table runlift.event_waitlist enable row level security;
revoke all on table runlift.giveaway_entries from public, anon, authenticated, service_role;
grant select on table runlift.giveaway_entries to service_role;
grant insert on table runlift.giveaway_entries to service_role;
grant update on table runlift.giveaway_entries to service_role;
grant delete on table runlift.giveaway_entries to service_role;
alter table runlift.giveaway_entries enable row level security;
revoke all on table runlift.giveaways from public, anon, authenticated, service_role;
grant select on table runlift.giveaways to service_role;
grant insert on table runlift.giveaways to service_role;
grant update on table runlift.giveaways to service_role;
grant delete on table runlift.giveaways to service_role;
alter table runlift.giveaways enable row level security;
revoke all on table runlift.google_admin_links from public, anon, authenticated, service_role;
alter table runlift.google_admin_links enable row level security;
revoke all on table runlift.google_member_sessions from public, anon, authenticated, service_role;
alter table runlift.google_member_sessions enable row level security;
revoke all on table runlift.google_proofs from public, anon, authenticated, service_role;
alter table runlift.google_proofs enable row level security;
revoke all on table runlift.group_home_settings from public, anon, authenticated, service_role;
alter table runlift.group_home_settings enable row level security;
revoke all on table runlift.homepage_settings from public, anon, authenticated, service_role;
grant select on table runlift.homepage_settings to service_role;
grant insert on table runlift.homepage_settings to service_role;
grant update on table runlift.homepage_settings to service_role;
grant delete on table runlift.homepage_settings to service_role;
alter table runlift.homepage_settings enable row level security;
revoke all on table runlift.launch_notifications from public, anon, authenticated, service_role;
grant select on table runlift.launch_notifications to anon;
grant update on table runlift.launch_notifications to anon;
grant delete on table runlift.launch_notifications to anon;
grant select on table runlift.launch_notifications to authenticated;
grant insert on table runlift.launch_notifications to authenticated;
grant update on table runlift.launch_notifications to authenticated;
grant delete on table runlift.launch_notifications to authenticated;
grant select on table runlift.launch_notifications to service_role;
grant insert on table runlift.launch_notifications to service_role;
grant update on table runlift.launch_notifications to service_role;
grant delete on table runlift.launch_notifications to service_role;
alter table runlift.launch_notifications enable row level security;
revoke all on table runlift.launch_notifications_backup_20260718 from public, anon, authenticated, service_role;
grant select on table runlift.launch_notifications_backup_20260718 to anon;
grant insert on table runlift.launch_notifications_backup_20260718 to anon;
grant update on table runlift.launch_notifications_backup_20260718 to anon;
grant delete on table runlift.launch_notifications_backup_20260718 to anon;
grant select on table runlift.launch_notifications_backup_20260718 to authenticated;
grant insert on table runlift.launch_notifications_backup_20260718 to authenticated;
grant update on table runlift.launch_notifications_backup_20260718 to authenticated;
grant delete on table runlift.launch_notifications_backup_20260718 to authenticated;
grant select on table runlift.launch_notifications_backup_20260718 to service_role;
grant insert on table runlift.launch_notifications_backup_20260718 to service_role;
grant update on table runlift.launch_notifications_backup_20260718 to service_role;
grant delete on table runlift.launch_notifications_backup_20260718 to service_role;
alter table runlift.launch_notifications_backup_20260718 enable row level security;
revoke all on table runlift.member_accounts from public, anon, authenticated, service_role;
alter table runlift.member_accounts enable row level security;
revoke all on table runlift.member_challenges from public, anon, authenticated, service_role;
alter table runlift.member_challenges enable row level security;
revoke all on table runlift.member_passwords from public, anon, authenticated, service_role;
alter table runlift.member_passwords enable row level security;
revoke all on table runlift.member_workouts from public, anon, authenticated, service_role;
alter table runlift.member_workouts enable row level security;
revoke all on table runlift.online_program from public, anon, authenticated, service_role;
alter table runlift.online_program enable row level security;
revoke all on table runlift.organizer_google_access from public, anon, authenticated, service_role;
alter table runlift.organizer_google_access enable row level security;
revoke all on table runlift.registrations from public, anon, authenticated, service_role;
grant select on table runlift.registrations to anon;
grant update on table runlift.registrations to anon;
grant delete on table runlift.registrations to anon;
grant select on table runlift.registrations to authenticated;
grant insert on table runlift.registrations to authenticated;
grant update on table runlift.registrations to authenticated;
grant delete on table runlift.registrations to authenticated;
grant select on table runlift.registrations to service_role;
grant insert on table runlift.registrations to service_role;
grant update on table runlift.registrations to service_role;
grant delete on table runlift.registrations to service_role;
alter table runlift.registrations enable row level security;
revoke all on table runlift.registrations_backup from public, anon, authenticated, service_role;
grant select on table runlift.registrations_backup to anon;
grant insert on table runlift.registrations_backup to anon;
grant update on table runlift.registrations_backup to anon;
grant delete on table runlift.registrations_backup to anon;
grant select on table runlift.registrations_backup to authenticated;
grant insert on table runlift.registrations_backup to authenticated;
grant update on table runlift.registrations_backup to authenticated;
grant delete on table runlift.registrations_backup to authenticated;
grant select on table runlift.registrations_backup to service_role;
grant insert on table runlift.registrations_backup to service_role;
grant update on table runlift.registrations_backup to service_role;
grant delete on table runlift.registrations_backup to service_role;
alter table runlift.registrations_backup enable row level security;
revoke all on table runlift.site_pages from public, anon, authenticated, service_role;
alter table runlift.site_pages enable row level security;
revoke all on table runlift.telegram_feedback_invites from public, anon, authenticated, service_role;
alter table runlift.telegram_feedback_invites enable row level security;
revoke all on table runlift.training_dm_log from public, anon, authenticated, service_role;
alter table runlift.training_dm_log enable row level security;
revoke all on table runlift.training_reels from public, anon, authenticated, service_role;
alter table runlift.training_reels enable row level security;
revoke all on table runlift.weekly_workout from public, anon, authenticated, service_role;
alter table runlift.weekly_workout enable row level security;
