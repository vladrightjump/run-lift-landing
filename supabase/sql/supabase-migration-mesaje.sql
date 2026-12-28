-- Mesaje între organizatori și membri: o singură conversație de om, aceeași în Telegram și în contul de pe site.
--  • Membrul scrie botului în privat sau din cont. Toți organizatorii văd conversația.
--  • Organizatorul scrie din admin sau răspunde din Telegram, unuia sau mai multor oameni; fiecare primește copia lui.
--  • Nota de după antrenament devine un mesaj legat de antrenamentul acela.
-- Singură, migrarea nu trimite nimic. Vine după `intreaba-in-privat` și se poate rula de mai multe ori.
-- Ordine și întoarcere: MIGRATIONS.md.
begin;
set local lock_timeout = '3s';

create table if not exists runlift.member_messages (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  -- Numele organizatorului; lipsește când a scris membrul.
  author text,
  text text not null check (length(btrim(text)) between 1 and 1000),
  -- Antrenamentul despre care e nota.
  session_id uuid references public.training_sessions(id) on delete set null,
  -- Aceeași trimitere, repetată după o eroare de rețea sau de Telegram, nu scrie mesajul încă o dată.
  request uuid not null,
  -- De la membru: a venit prin Telegram. De la organizator: pleacă și pe Telegram.
  telegram boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  -- Botul l-a preluat; un mesaj preluat nu se mai retrimite.
  told_at timestamptz,
  -- Telegram a primit mesajul organizatorului.
  delivered boolean,
  -- De la membru: un organizator a răspuns sau a spus că nu cere răspuns. De la organizator: membrul l-a văzut în cont.
  seen_at timestamptz,
  constraint member_messages_once unique (member_id, request)
);
create index if not exists member_messages_order on runlift.member_messages(member_id, created_at desc);
create index if not exists member_messages_session on runlift.member_messages(session_id);
alter table runlift.member_messages enable row level security;
revoke all on table runlift.member_messages from public, anon, authenticated, service_role;

-- Notele de până acum, cu răspunsurile lor, trec în conversație.
do $$ begin
  if to_regclass('runlift.training_notes') is null then return; end if;
  insert into runlift.member_messages(member_id,text,session_id,request,created_at,told_at,seen_at)
    select member_id,text,session_id,md5(session_id||text)::uuid,created_at,organizers_told_at,replied_at from runlift.training_notes
    on conflict do nothing;
  insert into runlift.member_messages(member_id,author,text,request,telegram,created_at,told_at,delivered,seen_at)
    select member_id,coalesce(reply_by,'Un organizator'),reply,id,true,replied_at,member_told_at,
        case when member_told_at is not null then true end,member_told_at from runlift.training_notes where reply is not null
    on conflict do nothing;
end $$;
drop function if exists runlift.claim_note_message();
drop function if exists runlift.telegram_note_reply(uuid,text,text);
drop function if exists runlift.admin_note_reply(uuid,uuid,text,text);
drop table if exists runlift.training_notes;

-- Pe unde îi ajunge un mesaj. `recent`: ne-a scris prin Telegram în ultima săptămână, deci îi putem răspunde acolo
-- și fără mesaje automate pornite.
create or replace function runlift.member_channels(p_member uuid)
returns table(telegram boolean, recent boolean, account boolean) language sql stable security definer set search_path to '' as $$
  select here and m.bot_dm_enabled,
      here and exists(select from runlift.member_messages x where x.member_id=m.id and x.author is null and x.telegram and x.created_at>now()-interval '7 days'),
      exists(select from runlift.member_dashboards d where d.member_id=m.id and runlift.group_access(d.user_id))
    from public.members m
    cross join lateral (select m.telegram_user_id is not null and m.status in ('active','paused') and not runlift.left_group(m.id) as here) h
    where m.id=p_member
$$;

-- `p_upto` e ultimul mesaj al membrului pe care îl vedea organizatorul: ce a venit după el încă așteaptă.
create or replace function runlift.add_member_message(p_member uuid, p_author text, p_session uuid, p_text text, p_request uuid, p_telegram boolean, p_upto uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare
  body text := nullif(btrim(p_text,E' \t\r\n'),'');
begin
  if body is null or length(body)>1000 or p_request is null then raise exception 'message_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('member-message/'||p_member,0));
  if p_author is null and (select count(*) from runlift.member_messages where member_id=p_member and author is null
      and request<>p_request and created_at>now()-interval '24 hours')>=20 then return 'too_many'; end if;
  insert into runlift.member_messages(member_id,author,text,session_id,request,telegram)
    values(p_member,p_author,body,p_session,p_request,p_telegram) on conflict do nothing;
  -- Alt text sub același id s-ar pierde, deși cel care l-a scris ar vedea „trimis”.
  if not found and not exists(select from runlift.member_messages where member_id=p_member and request=p_request and text=body) then
    raise exception 'message_conflict'; end if;
  if p_author is not null then
    update runlift.member_messages set seen_at=now() where member_id=p_member and author is null and seen_at is null
      and created_at<=(select u.created_at from runlift.member_messages u where u.id=p_upto and u.member_id=p_member);
  end if;
  return 'saved';
end $$;

-- Mesajul despre un antrenament poartă ziua lui numai dacă omul a fost întrebat atunci.
create or replace function runlift.asked_session(p_member uuid, p_session uuid)
returns uuid language sql stable security definer set search_path to '' as $$
  select k.session_id from runlift.training_asks k where k.member_id=p_member and k.session_id=p_session
$$;

-- `p_note` mai vine doar din paginile de cont deschise înainte de mesaje.
create or replace function runlift.save_training_answer(p_member uuid, p_session uuid, p_effort integer, p_note text)
returns text language plpgsql security definer set search_path to '' as $$
declare
  note text := nullif(btrim(p_note,E' \t\r\n'),'');
begin
  perform from public.training_sessions s join runlift.training_asks k on k.session_id=s.id and k.member_id=p_member
    where s.id=p_session and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at);
  if not found then return 'closed'; end if;
  if note is not null and runlift.add_member_message(p_member,null,p_session,note,md5(p_session||note)::uuid,false,null)<>'saved' then
    return 'too_many';
  end if;
  if p_effort is not null then
    insert into runlift.training_ratings(session_id,member_id,effort) values(p_session,p_member,p_effort)
      on conflict (session_id,member_id) do update set effort=excluded.effort, rated_at=now();
  end if;
  return 'saved';
end $$;

-- ── Botul ─────────────────────────────────────────────────────────────────────

-- Fără text, spune doar dacă omul poate scrie.
create or replace function runlift.telegram_message(p_telegram bigint, p_session uuid, p_text text, p_request uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  member uuid;
  asked uuid;
begin
  select m.id into member from public.members m where m.telegram_user_id=p_telegram
    and m.status in ('active','paused') and not runlift.left_group(m.id);
  if member is null then return jsonb_build_object('status','not_member'); end if;
  asked := runlift.asked_session(member,p_session);
  return jsonb_build_object(
    'status',case when p_text is null then 'open' else runlift.add_member_message(member,null,asked,p_text,p_request,true,null) end,
    'date',(select session_date from public.training_sessions where id=asked));
end $$;

-- Următorul mesaj de dus pe Telegram: al unui membru, pentru organizatori, sau al unui organizator, pentru membru.
-- Preluat o dată, nu se mai retrimite; rămâne oricum în admin și în cont.
create or replace function runlift.claim_member_message()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  msg runlift.member_messages;
begin
  -- Cine a oprit botul după ce s-a scris mesajul nu-l mai primește acolo.
  update runlift.member_messages x set told_at=now(), delivered=false where x.told_at is null and x.author is not null and x.telegram
    and not exists(select from runlift.member_channels(x.member_id) c where c.telegram or c.recent);
  update runlift.member_messages set told_at=now() where id=(select id from runlift.member_messages
    where told_at is null and (author is null or telegram) order by author is not null, created_at for update skip locked limit 1) returning * into msg;
  if msg.id is null then return null; end if;
  return (select jsonb_build_object('id',msg.id,'author',msg.author,'text',msg.text,'name',m.full_name,'recipient',m.telegram_user_id::text,
      'date',s.session_date,'effort',r.effort)
    from public.members m left join public.training_sessions s on s.id=msg.session_id
    left join runlift.training_ratings r on r.session_id=msg.session_id and r.member_id=msg.member_id
    where m.id=msg.member_id);
end $$;

create or replace function runlift.member_message_delivered(p_id uuid, p_ok boolean)
returns void language sql security definer set search_path to '' as $$
  update runlift.member_messages set delivered=p_ok where id=p_id and author is not null
$$;

-- Răspunsul unui organizator din Telegram. Fără text, arată ce s-a răspuns deja după mesajul acesta.
create or replace function runlift.telegram_message_reply(p_id uuid, p_author text, p_text text, p_request uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  msg runlift.member_messages;
  via runlift.member_messages.telegram%type;
begin
  select * into msg from runlift.member_messages where id=p_id and author is null;
  if msg.id is null then return jsonb_build_object('status','missing'); end if;
  select c.telegram or c.recent into via from runlift.member_channels(msg.member_id) c;
  if p_text is not null then
    if not via and not (select account from runlift.member_channels(msg.member_id)) then return jsonb_build_object('status','unreachable'); end if;
    perform runlift.add_member_message(msg.member_id,p_author,null,p_text,p_request,via,p_id);
  end if;
  return jsonb_build_object('status',case when p_text is null then 'open' else 'saved' end,'telegram',via,
    'name',(select full_name from public.members where id=msg.member_id),
    'answer',(select jsonb_build_object('author',a.author,'text',a.text) from runlift.member_messages a
      where a.member_id=msg.member_id and a.author is not null and a.created_at>msg.created_at and a.request is distinct from p_request
      order by a.created_at desc limit 1));
end $$;

-- ── În admin ──────────────────────────────────────────────────────────────────

-- Un nume de utilizator poate fi o adresă de email, iar membrul nu trebuie s-o vadă.
create or replace function runlift.organizer_name(p_token uuid)
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(btrim(a.first_name),''),case when u.username not like '%@%' then initcap(u.username) end,'Un organizator')
    from runlift.admin_sessions s join runlift.admin_users u on u.id=s.user_id
    left join runlift.member_accounts a on a.user_id=u.member_id where s.token=p_token
$$;

-- Membrii grupului și oricine are o conversație, cu ultimele 50 de mesaje ale fiecăruia.
create or replace function runlift.admin_messages(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'telegram',c.telegram,'recent',c.recent,'account',c.account,
      'messages',x.messages) order by m.full_name)
    from public.members m
    cross join lateral runlift.member_channels(m.id) c
    cross join lateral (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'author',t.author,'text',t.text,'created_at',t.created_at,
        'telegram',t.telegram,'delivered',t.delivered,
        'unsure',coalesce(t.author is not null and t.delivered is null and t.told_at<now()-interval '5 minutes',false),'seen',t.seen_at is not null,'date',s.session_date,'effort',r.effort) order by t.created_at),'[]') messages
      from (select * from runlift.member_messages where member_id=m.id order by created_at desc limit 50) t
      left join public.training_sessions s on s.id=t.session_id
      left join runlift.training_ratings r on r.session_id=t.session_id and r.member_id=t.member_id) x
    where x.messages<>'[]' or (m.status in ('active','paused') and not runlift.left_group(m.id))),'[]');
end $$;

-- `p_upto` vine numai la un răspuns într-o conversație. Un mesaj nou respectă /stop.
-- Dacă unul dintre oameni nu mai poate primi mesajul, nu pleacă la nimeni: organizatorul vede lista nouă și alege.
create or replace function runlift.admin_send_message(p_token uuid, p_members uuid[], p_text text, p_request uuid, p_upto uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  target record;
  sent integer := 0;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  for target in select m.id, c.telegram or (c.recent and exists(select from runlift.member_messages u
        where u.id=p_upto and u.member_id=m.id and u.author is null)) as via, c.account
      from public.members m cross join lateral runlift.member_channels(m.id) c where m.id=any(p_members) order by m.id loop
    if not target.via and not target.account then raise exception 'message_unreachable'; end if;
    perform runlift.add_member_message(target.id,runlift.organizer_name(p_token),null,p_text,p_request,target.via,p_upto);
    sent := sent+1;
  end loop;
  if sent=0 then raise exception 'message_unreachable'; end if;
  perform runlift.sala_jurnal(p_token,'mesaj_membri',jsonb_build_object('oameni',sent));
  return runlift.admin_messages(p_token);
end $$;

-- „Nu cere răspuns”: mesajele de până la acesta nu mai așteaptă.
create or replace function runlift.admin_message_done(p_token uuid, p_upto uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  update runlift.member_messages x set seen_at=now() from runlift.member_messages u
    where u.id=p_upto and x.member_id=u.member_id and x.author is null and x.seen_at is null and x.created_at<=u.created_at;
  return runlift.admin_messages(p_token);
end $$;

-- Notele stau acum în Mesaje. `notes` rămâne gol pentru paginile deschise înainte.
create or replace function runlift.admin_training_feedback(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'date',s.session_date,'starts_at',to_char(s.starts_at,'HH24:MI'),
      'came',(select count(*) from public.attendance a where a.session_id=s.id and a.response='yes'),
      'ratings',(select jsonb_agg(jsonb_build_object('member_id',m.id,'name',m.full_name,'effort',r.effort)
        order by r.effort desc,m.full_name) from runlift.training_ratings r join public.members m on m.id=r.member_id where r.session_id=s.id),
      'notes','[]'::jsonb) order by s.session_date desc)
    from public.training_sessions s
    where s.session_date>runlift.sala_azi()-60 and exists(select from runlift.training_ratings r where r.session_id=s.id)),'[]');
end $$;

-- ── În cont ───────────────────────────────────────────────────────────────────

create or replace function runlift.account_training_feedback(p_member uuid, p_in_group boolean)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'open',(select jsonb_build_object('session',s.id,'date',s.session_date,'effort',r.effort)
      from runlift.training_asks k join public.training_sessions s on s.id=k.session_id
      left join runlift.training_ratings r on r.session_id=s.id and r.member_id=p_member
      where p_in_group and k.member_id=p_member and s.status<>'cancelled' and runlift.training_open(s.session_date,s.starts_at)
      order by (r.effort is null) desc, s.session_date desc limit 1),
    'notes','[]'::jsonb)
$$;

create or replace function runlift.account_messages(p_member uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'author',t.author,'text',t.text,'created_at',t.created_at,
      'new',t.author is not null and t.seen_at is null,'date',s.session_date) order by t.created_at),'[]')
    from (select * from runlift.member_messages where member_id=p_member order by created_at desc limit 100) t
    left join public.training_sessions s on s.id=t.session_id
$$;

create or replace function runlift.account_message_action(p_member uuid, p_action text, p_data jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_action='dash_seen' then
    update runlift.member_messages x set seen_at=now() from runlift.member_messages u where u.id=(p_data->>'upto')::uuid
      and u.member_id=p_member and x.member_id=p_member and x.author is not null and x.seen_at is null and x.created_at<=u.created_at;
  elsif runlift.add_member_message(p_member,null,runlift.asked_session(p_member,(p_data->>'session')::uuid),
      p_data->>'text',(p_data->>'request')::uuid,false,null)<>'saved' then
    raise exception 'message_too_many';
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['member_channels(uuid)','add_member_message(uuid,text,uuid,text,uuid,boolean,uuid)','asked_session(uuid,uuid)',
    'telegram_message(bigint,uuid,text,uuid)','claim_member_message()','member_message_delivered(uuid,boolean)','telegram_message_reply(uuid,text,text,uuid)',
    'organizer_name(uuid)','admin_messages(uuid)','admin_send_message(uuid,uuid[],text,uuid,uuid)','admin_message_done(uuid,uuid)',
    'account_messages(uuid)','account_message_action(uuid,text,jsonb)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.telegram_message(bigint,uuid,text,uuid), runlift.claim_member_message(),
  runlift.member_message_delivered(uuid,boolean), runlift.telegram_message_reply(uuid,text,text,uuid) to service_role;
grant execute on function runlift.admin_messages(uuid), runlift.admin_send_message(uuid,uuid[],text,uuid,uuid),
  runlift.admin_message_done(uuid,uuid) to anon, authenticated, service_role;

-- ── Schimbările din funcțiile existente ───────────────────────────────────────

-- Fiecare loc trebuie să apară exact o dată; altfel migrarea se oprește fără să schimbe nimic.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('runlift.account_dashboard(uuid,text,jsonb)', 'elsif p_action=''dash_training'' then',
      'elsif p_action in (''dash_write'',''dash_seen'') then
    if runlift.group_access(uid) is not true or board.member_id is null then raise exception ''group_required''; end if;
    perform runlift.account_message_action(board.member_id,p_action,p_data);
  elsif p_action=''dash_training'' then'),
    ('runlift.account_dashboard(uuid,text,jsonb)', '''event'',event,',
      '''event'',event,
    ''conversation'',case when in_group and board.member_id is not null then runlift.account_messages(board.member_id) end,'),
    ('runlift.admin_noutati(uuid)', '      union all
      select ''cont-''||a.user_id,',
      '      union all
      select ''mesaj-''||t.id, ''mesaj'', m.full_name, left(t.text,160), t.created_at, null, null, null, null, null
      from runlift.member_messages t join public.members m on m.id=t.member_id
      where t.created_at>v_de_la and t.author is null

      union all
      select ''cont-''||a.user_id,')
  ) as v(target, old, new) loop
    body := pg_get_functiondef(change.target::regprocedure);
    continue when position(change.new in body) > 0;
    if (length(body)-length(replace(body,change.old,'')))/length(change.old) <> 1 then
      raise exception 'corp neasteptat: %', change.target; end if;
    execute replace(body,change.old,change.new);
  end loop;
end $$;

-- La unirea a doi membri, cele două conversații devin una. O nouă rulare a lui `dupa-antrenament` pune la loc
-- pasul vechi, cu note, deși conversațiile sunt deja aici; atunci se scoate.
do $$
declare
  body text := pg_get_functiondef('runlift.admin_sala_uneste(uuid,uuid,uuid)'::regprocedure);
  ratings constant text := 'insert into runlift.training_ratings(session_id,member_id,effort,rated_at)
    select session_id,p_pastrat,effort,rated_at from runlift.training_ratings where member_id=p_eliminat on conflict do nothing;
  ';
  notes constant text := 'update runlift.training_notes k set reply=n.reply, reply_by=n.reply_by, replied_at=n.replied_at, member_told_at=n.member_told_at
    from runlift.training_notes n where n.member_id=p_eliminat and n.reply is not null
      and k.member_id=p_pastrat and k.session_id=n.session_id and k.text=n.text and k.reply is null;
  update runlift.training_notes n set member_id=p_pastrat where member_id=p_eliminat
    and not exists(select from runlift.training_notes k where k.member_id=p_pastrat and k.session_id=n.session_id and k.text=n.text);
  ';
begin
  if position('runlift.member_messages' in body) > 0 then
    body := replace(body,ratings||notes,'');
  else
    body := replace(body,notes,'update runlift.member_messages n set member_id=p_pastrat where member_id=p_eliminat
    and not exists(select from runlift.member_messages k where k.member_id=p_pastrat and k.request=n.request);
  ');
  end if;
  if position('runlift.member_messages' in body) = 0 or position('training_notes' in body) > 0 then
    raise exception 'corp neasteptat: admin_sala_uneste'; end if;
  execute body;
end $$;

commit;
notify pgrst, 'reload schema';
