-- Întrebarea de după antrenament nu mai merge în grup. O primesc doar oamenii aleși, în privat și în cont.
--  • Automat, după fiecare antrenament: toți cei care au venit sau doar cei din lista organizatorilor.
--  • De mână, după un antrenament ales, oamenilor bifați.
-- `bot_config.training_feedback` înseamnă de acum „întreabă automat” și rămâne cum era, adică oprit.
-- Vine după `dupa-antrenament` și se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;
set local lock_timeout = '3s';

-- Întrebarea automată merge la toți cei care au venit sau, oprit, doar la cei din `training_ask_people`.
alter table public.bot_config add column if not exists training_feedback_all boolean not null default true;

-- Cine e întrebat la un antrenament. `told_at`: mesajul privat a plecat; până atunci întrebarea stă doar în cont.
create table if not exists runlift.training_asks (
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  asked_at timestamptz not null default now(),
  told_at timestamptz,
  primary key (session_id, member_id)
);
create index if not exists training_asks_member on runlift.training_asks(member_id);

create table if not exists runlift.training_ask_people (
  member_id uuid primary key references public.members(id) on delete cascade
);

alter table runlift.training_asks enable row level security;
alter table runlift.training_ask_people enable row level security;
revoke all on table runlift.training_asks, runlift.training_ask_people from public, anon, authenticated, service_role;

-- Ținea minte întrebarea din grup, care nu mai există.
drop function if exists runlift.claim_training_question();
drop table if exists runlift.training_questions;

create or replace function runlift.training_open(p_date date, p_time time)
returns boolean language sql stable set search_path to '' as $$
  select now() between runlift.training_start(p_date,p_time) and runlift.training_start(p_date,p_time)+interval '48 hours'
$$;

-- Cine a venit și mai e în grup.
create or replace function runlift.training_came(p_session uuid)
returns setof uuid language sql stable security definer set search_path to '' as $$
  select m.id from public.attendance a join public.members m on m.id=a.member_id
    where a.session_id=p_session and a.response='yes' and m.status in ('active','paused') and not runlift.left_group(m.id)
$$;

-- Fără notă și fără notare, spune doar dacă se mai poate răspunde. Răspunde numai cine a fost întrebat.
create or replace function runlift.save_training_answer(p_member uuid, p_session uuid, p_effort integer, p_note text)
returns text language plpgsql security definer set search_path to '' as $$
declare
  note text := nullif(btrim(p_note,E' \t\r\n'),'');
begin
  perform from public.training_sessions s join runlift.training_asks k on k.session_id=s.id and k.member_id=p_member
    where s.id=p_session and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at);
  if not found then return 'closed'; end if;
  if note is not null then
    perform pg_advisory_xact_lock(hashtextextended('training-note/'||p_session||p_member,0));
    if (select count(*) from runlift.training_notes where session_id=p_session and member_id=p_member and text<>note)>=5 then
      return 'too_many';
    end if;
    insert into runlift.training_notes(session_id,member_id,text) values(p_session,p_member,note) on conflict do nothing;
  end if;
  if p_effort is not null then
    insert into runlift.training_ratings(session_id,member_id,effort) values(p_session,p_member,p_effort)
      on conflict (session_id,member_id) do update set effort=excluded.effort, rated_at=now();
  end if;
  return 'saved';
end $$;

-- Următorul om de întrebat în privat, o singură dată. Întâi adaugă întrebările automate scadente;
-- un bot oprit mai mult de două ore le sare. Cine a notat deja din cont nu mai primește mesajul.
create or replace function runlift.claim_training_ask()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  ask runlift.training_asks;
begin
  if not exists(select from public.bot_config where id=1 and enabled) then return null; end if;
  insert into runlift.training_asks(session_id,member_id)
    select s.id, came from public.training_sessions s
      join public.bot_config c on c.id=1 and c.training_feedback
      cross join lateral runlift.training_question_due(s.session_date,s.starts_at) due
      cross join lateral runlift.training_came(s.id) came
      where s.status<>'cancelled' and s.session_date>=runlift.sala_azi()-1
        and now()>=due and now()<due+interval '2 hours'
        and (c.training_feedback_all or exists(select from runlift.training_ask_people p where p.member_id=came))
    on conflict do nothing;
  update runlift.training_asks set told_at=now() where (session_id,member_id)=(
    select k.session_id,k.member_id from runlift.training_asks k join public.training_sessions s on s.id=k.session_id
      join public.members m on m.id=k.member_id
      where k.told_at is null and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at)
        and m.bot_dm_enabled and m.telegram_user_id is not null and m.status in ('active','paused') and not runlift.left_group(m.id)
        and not exists(select from runlift.training_ratings r where r.session_id=k.session_id and r.member_id=k.member_id)
      order by k.asked_at for update of k skip locked limit 1) returning * into ask;
  if ask.session_id is null then return null; end if;
  return (select jsonb_build_object('session',s.id,'date',s.session_date,'telegram',m.telegram_user_id::text)
    from public.training_sessions s, public.members m where s.id=ask.session_id and m.id=ask.member_id);
end $$;

-- `open` e ultimul antrenament la care omul a fost întrebat, cât se mai poate răspunde. Întâi cele fără notare.
create or replace function runlift.account_training_feedback(p_member uuid, p_in_group boolean)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'open',(select jsonb_build_object('session',s.id,'date',s.session_date,'effort',r.effort)
      from runlift.training_asks k join public.training_sessions s on s.id=k.session_id
      left join runlift.training_ratings r on r.session_id=s.id and r.member_id=p_member
      where p_in_group and k.member_id=p_member and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at)
      order by (r.effort is null) desc, s.session_date desc limit 1),
    'notes',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (
      select t.id, s.session_date as date, t.text, t.created_at, t.reply, t.reply_by, t.replied_at
      from runlift.training_notes t join public.training_sessions s on s.id=t.session_id
      where t.member_id=p_member order by t.created_at desc limit 20) n),'[]'))
$$;

-- ── În admin ──────────────────────────────────────────────────────────────────

-- Setarea automată, oamenii cu felul în care pot fi întrebați și antrenamentele la care se mai poate răspunde.
create or replace function runlift.admin_training_asks(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return jsonb_build_object(
    'auto',coalesce((select training_feedback from public.bot_config where id=1),false),
    'everyone',coalesce((select training_feedback_all from public.bot_config where id=1),true),
    'bot_on',coalesce((select enabled from public.bot_config where id=1),false),
    'picked',coalesce((select jsonb_agg(member_id) from runlift.training_ask_people),'[]'),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,
        'telegram',m.bot_dm_enabled and m.telegram_user_id is not null,
        'account',exists(select from runlift.member_dashboards d where d.member_id=m.id and runlift.group_access(d.user_id))) order by m.full_name)
      from public.members m where m.status in ('active','paused') and not runlift.left_group(m.id)),'[]'),
    'trainings',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.session_date,'starts_at',to_char(s.starts_at,'HH24:MI'),
        'came',coalesce((select jsonb_agg(c) from runlift.training_came(s.id) c),'[]'),
        'asked',coalesce((select jsonb_agg(k.member_id) from runlift.training_asks k where k.session_id=s.id),'[]')) order by s.session_date desc)
      from public.training_sessions s where s.status<>'cancelled' and s.session_date>=runlift.sala_azi()-3
        and runlift.training_open(s.session_date,s.starts_at)),'[]'));
end $$;

-- Fără listă (`null`) înseamnă toți cei care au venit; lista aleasă înainte rămâne pentru altă dată.
create or replace function runlift.admin_training_auto(p_token uuid, p_on boolean, p_members uuid[])
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  update public.bot_config set training_feedback=coalesce(p_on,false), training_feedback_all=p_members is null where id=1;
  if not found then raise exception 'config_missing'; end if;
  if p_members is not null then
    delete from runlift.training_ask_people where member_id<>all(p_members);
    insert into runlift.training_ask_people(member_id) select id from public.members where id=any(p_members) on conflict do nothing;
  end if;
  perform runlift.sala_jurnal(p_token,'intrebare_automata',jsonb_build_object('pornita',coalesce(p_on,false),'oameni',cardinality(p_members)));
  return runlift.admin_training_asks(p_token);
end $$;

-- Întreabă acum. Cine a fost deja întrebat nu mai primește un mesaj.
create or replace function runlift.admin_ask_training(p_token uuid, p_session uuid, p_members uuid[])
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  perform from public.training_sessions s where s.id=p_session and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at);
  if not found then raise exception 'training_closed'; end if;
  insert into runlift.training_asks(session_id,member_id)
    select p_session,came from runlift.training_came(p_session) came where came=any(p_members) on conflict do nothing;
  perform runlift.sala_jurnal(p_token,'intrebare_antrenament',jsonb_build_object('antrenament',p_session,'oameni',coalesce(cardinality(p_members),0)));
  return runlift.admin_training_asks(p_token);
end $$;

do $$ declare f text; begin
  foreach f in array array['training_open(date,time)','training_came(uuid)','claim_training_ask()',
    'admin_training_asks(uuid)','admin_training_auto(uuid,boolean,uuid[])','admin_ask_training(uuid,uuid,uuid[])'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.claim_training_ask() to service_role;
grant execute on function runlift.admin_training_asks(uuid), runlift.admin_training_auto(uuid,boolean,uuid[]),
  runlift.admin_ask_training(uuid,uuid,uuid[]) to anon, authenticated, service_role;

-- ── Schimbările din funcțiile existente ───────────────────────────────────────
do $$
declare
  body text := pg_get_functiondef('runlift.admin_sala_uneste(uuid,uuid,uuid)'::regprocedure);
  loc constant text := 'insert into runlift.training_ratings(session_id,member_id,effort,rated_at)';
begin
  -- Setarea nu mai stă în formularul botului: un admin deschis dinainte ar scrie peste ea.
  execute replace(pg_get_functiondef('runlift.admin_sala_salveaza_config(uuid,jsonb)'::regprocedure), ',
    training_feedback=coalesce((p_config->>''training_feedback'')::boolean,training_feedback)', '');
  -- La unirea a doi membri, întrebările și locul din listă trec la cel păstrat.
  if position('runlift.training_asks' in body) = 0 then
    if (length(body)-length(replace(body,loc,'')))/length(loc) <> 1 then raise exception 'corp neasteptat: admin_sala_uneste'; end if;
    execute replace(body,loc,'insert into runlift.training_asks(session_id,member_id,asked_at,told_at)
    select session_id,p_pastrat,asked_at,told_at from runlift.training_asks where member_id=p_eliminat
    on conflict (session_id,member_id) do update set told_at=coalesce(training_asks.told_at,excluded.told_at);
  insert into runlift.training_ask_people(member_id) select p_pastrat from runlift.training_ask_people where member_id=p_eliminat on conflict do nothing;
  '||loc);
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
