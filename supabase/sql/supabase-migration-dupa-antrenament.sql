-- După antrenament: cum a fost, o notă pentru antrenor și răspunsul lui.
--  • Botul pune o singură întrebare în grup la fiecare antrenament, la două ore de la start.
--  • Cine a apăsat ce văd numai organizatorii. Grupul vede întrebarea, nu și răspunsurile.
--  • `training_feedback` pornește oprit, deci migrarea singură nu trimite nimic.
-- Trei funcții existente primesc câte o schimbare punctuală, peste corpul din producție.
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;
-- Cheile străine blochează o clipă scrierile în `members` și `training_sessions`.
set local lock_timeout = '3s';

alter table public.bot_config add column if not exists training_feedback boolean not null default false;

-- Un rând înseamnă că întrebarea a plecat: nu se repetă, nici după o eroare.
create table if not exists runlift.training_questions (
  session_id uuid primary key references public.training_sessions(id) on delete cascade,
  asked_at timestamptz not null default now()
);

create table if not exists runlift.training_ratings (
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  -- 1 prea ușor, 2 potrivit, 3 greu, 4 prea greu.
  effort smallint not null check (effort between 1 and 4),
  rated_at timestamptz not null default now(),
  primary key (session_id, member_id)
);
create index if not exists training_ratings_member on runlift.training_ratings(member_id);

create table if not exists runlift.training_notes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  text text not null check (length(btrim(text)) between 1 and 600),
  created_at timestamptz not null default now(),
  organizers_told_at timestamptz,
  reply text check (length(btrim(reply)) between 1 and 600),
  reply_by text,
  replied_at timestamptz,
  member_told_at timestamptz,
  -- Telegram poate livra de două ori același mesaj.
  constraint training_notes_once unique (session_id, member_id, text)
);
create index if not exists training_notes_member on runlift.training_notes(member_id);

alter table runlift.training_questions enable row level security;
alter table runlift.training_ratings enable row level security;
alter table runlift.training_notes enable row level security;
revoke all on table runlift.training_questions, runlift.training_ratings, runlift.training_notes
  from public, anon, authenticated, service_role;

create or replace function runlift.training_start(p_date date, p_time time)
returns timestamptz language sql stable set search_path to '' as $$
  select (p_date+p_time) at time zone 'Europe/Chisinau'
$$;

-- La două ore de la start. Seara târziu grupul doarme: întrebarea așteaptă dimineața.
create or replace function runlift.training_question_due(p_date date, p_time time)
returns timestamptz language sql stable set search_path to '' as $$
  select case when t.due::date>p_date or t.due::time>=time '21:30' then p_date+1+time '08:30' else t.due end at time zone 'Europe/Chisinau'
    from (select p_date+p_time+interval '2 hours' as due) t
$$;

-- ── Răspunsul membrului, același din bot și din cont ──────────────────────────

-- Fără notă și fără notare, spune doar dacă se mai poate răspunde.
create or replace function runlift.save_training_answer(p_member uuid, p_session uuid, p_effort integer, p_note text)
returns text language plpgsql security definer set search_path to '' as $$
declare
  note text := nullif(btrim(p_note,E' \t\r\n'),'');
begin
  perform from public.training_sessions s where s.id=p_session and s.status<>'cancelled'
    and now() between runlift.training_start(s.session_date,s.starts_at) and runlift.training_start(s.session_date,s.starts_at)+interval '48 hours';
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

-- ── Botul ─────────────────────────────────────────────────────────────────────

-- Întrebarea scadentă, o singură dată. Botul oprit mai mult de două ore o sare.
create or replace function runlift.claim_training_question()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  asked record;
begin
  insert into runlift.training_questions(session_id)
    select s.id from public.training_sessions s
      join public.bot_config c on c.id=1 and c.enabled and c.training_feedback
      cross join lateral runlift.training_question_due(s.session_date,s.starts_at) due
      where s.status<>'cancelled' and s.session_date>=runlift.sala_azi()-1
        and now()>=due and now()<due+interval '2 hours'
        and exists(select from public.attendance a where a.session_id=s.id and a.response='yes')
        and not exists(select from runlift.training_questions x where x.session_id=s.id)
      order by s.session_date limit 1
    on conflict do nothing returning session_id into asked;
  if asked.session_id is null then return null; end if;
  return (select jsonb_build_object('session',s.id,'date',s.session_date) from public.training_sessions s where s.id=asked.session_id);
end $$;

create or replace function runlift.telegram_training_answer(p_telegram bigint, p_session uuid, p_effort integer, p_note text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  member uuid;
begin
  select m.id into member from public.members m where m.telegram_user_id=p_telegram
    and m.status in ('active','paused') and not runlift.left_group(m.id);
  if member is null then return jsonb_build_object('status','not_member'); end if;
  return jsonb_build_object('status',runlift.save_training_answer(member,p_session,p_effort,p_note),
    'date',(select session_date from public.training_sessions where id=p_session));
end $$;

-- Următorul mesaj de trimis: o notă nouă pentru organizatori sau răspunsul pentru membru.
-- Preluat o dată, nu se mai retrimite; nota și răspunsul rămân oricum în admin și în cont.
create or replace function runlift.claim_note_message()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  note runlift.training_notes;
  kind text := 'note';
begin
  update runlift.training_notes set organizers_told_at=now() where id=(select id from runlift.training_notes
    where organizers_told_at is null order by created_at for update skip locked limit 1) returning * into note;
  if note.id is null then
    kind := 'reply';
    update runlift.training_notes set member_told_at=now() where id=(select id from runlift.training_notes
      where reply is not null and member_told_at is null order by replied_at for update skip locked limit 1) returning * into note;
  end if;
  if note.id is null then return null; end if;
  return (select jsonb_build_object('kind',kind,'id',note.id,'name',m.full_name,'recipient',m.telegram_user_id::text,
      'date',s.session_date,'effort',r.effort,'text',note.text,'reply',note.reply,'reply_by',note.reply_by)
    from public.members m join public.training_sessions s on s.id=note.session_id
    left join runlift.training_ratings r on r.session_id=note.session_id and r.member_id=note.member_id
    where m.id=note.member_id);
end $$;

-- Din Telegram contează primul răspuns; o corectură se face din admin. Fără text, spune doar starea.
create or replace function runlift.telegram_note_reply(p_id uuid, p_author text, p_text text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  note runlift.training_notes;
  answer text := nullif(btrim(p_text,E' \t\r\n'),'');
begin
  select * into note from runlift.training_notes where id=p_id for update;
  if note.id is null then return jsonb_build_object('status','missing'); end if;
  if note.reply is null and answer is not null then
    update runlift.training_notes set reply=answer, reply_by=p_author, replied_at=now() where id=p_id;
  end if;
  return jsonb_build_object('status',case
    -- Telegram poate livra de două ori același răspuns.
    when note.reply=answer and note.reply_by=p_author then 'saved'
    when note.reply is not null then 'answered' when answer is null then 'open' else 'saved' end,
    'name',(select full_name from public.members where id=note.member_id),'reply_by',note.reply_by);
end $$;

-- ── În admin ──────────────────────────────────────────────────────────────────

-- Ultimele 60 de zile, plus orice antrenament cu o notă fără răspuns.
create or replace function runlift.admin_training_feedback(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'date',s.session_date,'starts_at',to_char(s.starts_at,'HH24:MI'),
      'came',(select count(*) from public.attendance a where a.session_id=s.id and a.response='yes'),
      'ratings',coalesce((select jsonb_agg(jsonb_build_object('member_id',m.id,'name',m.full_name,'effort',r.effort)
        order by r.effort desc,m.full_name) from runlift.training_ratings r join public.members m on m.id=r.member_id where r.session_id=s.id),'[]'),
      'notes',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'member_id',m.id,'name',m.full_name,'text',n.text,'created_at',n.created_at,
          'reply',n.reply,'reply_by',n.reply_by,'replied_at',n.replied_at) order by n.replied_at nulls first,n.created_at)
        from runlift.training_notes n join public.members m on m.id=n.member_id where n.session_id=s.id),'[]'))
      order by s.session_date desc)
    from public.training_sessions s
    where exists(select from runlift.training_notes n where n.session_id=s.id and (n.reply is null or s.session_date>runlift.sala_azi()-60))
      or (s.session_date>runlift.sala_azi()-60 and exists(select from runlift.training_ratings r where r.session_id=s.id))),'[]');
end $$;

-- `p_seen` e răspunsul de pe ecran: doi organizatori nu-și șterg unul altuia textul fără să vadă.
-- Fără text, răspunsul se șterge. O corectură nu mai trimite încă un mesaj.
create or replace function runlift.admin_note_reply(p_token uuid, p_id uuid, p_seen text, p_text text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  answer text := nullif(btrim(p_text,E' \t\r\n'),'');
  author text;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  -- Un nume de utilizator poate fi o adresă de email, iar membrul nu trebuie s-o vadă.
  select coalesce(nullif(btrim(a.first_name),''),case when u.username not like '%@%' then initcap(u.username) end,'Un organizator')
    into author from runlift.admin_sessions s join runlift.admin_users u on u.id=s.user_id
    left join runlift.member_accounts a on a.user_id=u.member_id where s.token=p_token;
  update runlift.training_notes set reply=answer, reply_by=case when answer is not null then author end,
      replied_at=case when answer is not null then now() end, member_told_at=case when answer is not null then member_told_at end
    where id=p_id and (reply is not distinct from p_seen or reply=answer);
  if not found then raise exception 'note_changed'; end if;
  return runlift.admin_training_feedback(p_token);
end $$;

-- ── În cont ───────────────────────────────────────────────────────────────────

-- `open` e ultimul antrenament cu „Vin”, cât se mai poate răspunde și cât întrebarea e pornită.
create or replace function runlift.account_training_feedback(p_member uuid, p_in_group boolean)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'open',(select jsonb_build_object('session',s.id,'date',s.session_date,'effort',r.effort)
      from public.training_sessions s join public.attendance a on a.session_id=s.id and a.member_id=p_member and a.response='yes'
      left join runlift.training_ratings r on r.session_id=s.id and r.member_id=p_member
      where p_in_group and exists(select from public.bot_config c where c.id=1 and c.training_feedback) and s.status<>'cancelled' and s.session_date>=runlift.sala_azi()-3
        and now() between runlift.training_start(s.session_date,s.starts_at) and runlift.training_start(s.session_date,s.starts_at)+interval '48 hours'
      order by s.session_date desc limit 1),
    'notes',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (
      select t.id, s.session_date as date, t.text, t.created_at, t.reply, t.reply_by, t.replied_at
      from runlift.training_notes t join public.training_sessions s on s.id=t.session_id
      where t.member_id=p_member order by t.created_at desc limit 20) n),'[]'))
$$;

do $$ declare f text; begin
  foreach f in array array['training_start(date,time)','training_question_due(date,time)','save_training_answer(uuid,uuid,integer,text)','claim_training_question()',
    'telegram_training_answer(bigint,uuid,integer,text)','claim_note_message()','telegram_note_reply(uuid,text,text)',
    'admin_training_feedback(uuid)','admin_note_reply(uuid,uuid,text,text)','account_training_feedback(uuid,boolean)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.claim_training_question(), runlift.telegram_training_answer(bigint,uuid,integer,text),
  runlift.claim_note_message(), runlift.telegram_note_reply(uuid,text,text) to service_role;
grant execute on function runlift.admin_training_feedback(uuid), runlift.admin_note_reply(uuid,uuid,text,text)
  to anon, authenticated, service_role;

-- ── Schimbările din funcțiile existente ───────────────────────────────────────

-- Locurile sunt altele decât la migrările dinainte, ca acelea să se poată rula din nou.
-- Fiecare loc trebuie să apară exact o dată; altfel migrarea se oprește fără să schimbe nimic.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('runlift.account_dashboard(uuid,text,jsonb)', 'elsif p_action=''dash_unlink'' then',
      'elsif p_action=''dash_training'' then
    -- `in_group` se calculează abia după acțiune.
    if runlift.group_access(uid) is not true or board.member_id is null then raise exception ''group_required''; end if;
    case runlift.save_training_answer(board.member_id,(p_data->>''session'')::uuid,(p_data->>''effort'')::integer,p_data->>''note'')
      when ''saved'' then null;
      when ''too_many'' then raise exception ''training_too_many'';
      else raise exception ''training_closed'';
    end case;
  elsif p_action=''dash_unlink'' then'),
    ('runlift.account_dashboard(uuid,text,jsonb)', '''event'',event,',
      '''feedback'',runlift.account_training_feedback(board.member_id,in_group),
    ''event'',event,'),
    -- Lipsa cheii păstrează setarea: un admin deschis dinainte nu trimite câmpul.
    ('runlift.admin_sala_salveaza_config(uuid,jsonb)', 'private_reminder_minutes=coalesce((p_config->>''private_reminder_minutes'')::integer,private_reminder_minutes)',
      'private_reminder_minutes=coalesce((p_config->>''private_reminder_minutes'')::integer,private_reminder_minutes),
    training_feedback=coalesce((p_config->>''training_feedback'')::boolean,training_feedback)'),
    -- La unirea a doi membri, notările și notele trec la cel păstrat. Unde au notat amândoi, rămâne notarea lui.
    ('runlift.admin_sala_uneste(uuid,uuid,uuid)', 'perform public.merge_members(p_pastrat, p_eliminat);',
      'insert into runlift.training_ratings(session_id,member_id,effort,rated_at)
    select session_id,p_pastrat,effort,rated_at from runlift.training_ratings where member_id=p_eliminat on conflict do nothing;
  update runlift.training_notes k set reply=n.reply, reply_by=n.reply_by, replied_at=n.replied_at, member_told_at=n.member_told_at
    from runlift.training_notes n where n.member_id=p_eliminat and n.reply is not null
      and k.member_id=p_pastrat and k.session_id=n.session_id and k.text=n.text and k.reply is null;
  update runlift.training_notes n set member_id=p_pastrat where member_id=p_eliminat
    and not exists(select from runlift.training_notes k where k.member_id=p_pastrat and k.session_id=n.session_id and k.text=n.text);
  perform public.merge_members(p_pastrat, p_eliminat);')
  ) as v(target, old, new) loop
    body := pg_get_functiondef(change.target::regprocedure);
    continue when position(change.new in body) > 0;
    if (length(body)-length(replace(body,change.old,'')))/length(change.old) <> 1 then
      raise exception 'corp neasteptat: %', change.target; end if;
    execute replace(body,change.old,change.new);
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
