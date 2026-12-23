-- Evenimentul în grupul Telegram și înscrierea legată de cont.
--  • Botul postează o singură dată fiecare ediție deschisă și ține mesajul la zi.
--  • „Vin” și „Nu pot” se salvează separat de înscriere: locul îl ocupă doar formularul.
--  • Înscrierea făcută dintr-un cont apare în el, chiar dacă nu are email sau are altul.
--  • Feedbackul din cont intră în același raport ca /feedback, fără nicio legătură cu omul.
-- Patru funcții existente primesc câte o schimbare punctuală, peste corpul din producție.
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;

create table if not exists runlift.event_group_posts (
  edition smallint primary key,
  chat_id text not null,
  message_id bigint,
  attempts integer not null default 1,
  claimed_at timestamptz not null default now(),
  outcome text check (outcome in ('sent','failed','unconfirmed'))
);
create table if not exists runlift.event_group_answers (
  edition smallint not null,
  telegram_user_id bigint not null,
  first_name text not null,
  response text not null check (response in ('yes','no')),
  answered_at timestamptz not null default now(),
  primary key (edition, telegram_user_id)
);
-- Adresa scrisă în formular nu e verificată, deci nu devine emailul contului: aici doar arată
-- care înscriere e a lui. Rămâne valabilă și după mutarea de pe lista de așteptare.
create table if not exists runlift.member_event_signups (
  user_id uuid not null references runlift.member_accounts(user_id) on delete cascade,
  edition smallint not null,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, edition, email)
);
do $$ declare t text; begin
  foreach t in array array['event_group_posts','event_group_answers','member_event_signups'] loop
    execute format('alter table runlift.%I enable row level security', t);
    execute format('revoke all on table runlift.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ── Înscrierile contului ──────────────────────────────────────────────────────

drop function if exists runlift.account_events(text);
create or replace function runlift.account_events(p_email text, p_user uuid default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with mine as (select s.edition, s.email from runlift.member_event_signups s where s.user_id=p_user)
  select coalesce(jsonb_agg(e order by e.edition desc), '[]') from (
    select r.editie as edition, case when r.renuntat_la is null then 'registered' else 'withdrawn' end as status
      from runlift.registrations r where r.deleted_at is null and (lower(trim(r.email))=lower(trim(p_email))
        or exists(select from mine where mine.edition=r.editie and mine.email=lower(trim(r.email))))
    union all
    select w.editie, 'waiting' from runlift.event_waitlist w where w.deleted_at is null and (lower(trim(w.email))=lower(trim(p_email))
        or exists(select from mine where mine.edition=w.editie and mine.email=lower(trim(w.email))))
  ) e
$$;
revoke all on function runlift.account_events(text,uuid) from public, anon, authenticated, service_role;

-- O cheamă doar `submit-form`, imediat după ce a scris chiar ea rândul.
create or replace function runlift.link_event_signup(p_token uuid, p_email text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare
  uid uuid;
  mail text := lower(trim(p_email));
  ed smallint := runlift.current_event_edition();
begin
  select s.user_id into uid from runlift.google_member_sessions s
    where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '30 days';
  if uid is null then return false; end if;
  if exists(select from runlift.member_event_signups s where s.user_id=uid and s.edition=ed and s.email=mail) then return true; end if;
  -- Cine are deja un loc înscrie acum pe altcineva; înscrierea aceea nu e a contului.
  if exists(select from runlift.member_accounts a cross join lateral jsonb_array_elements(runlift.account_events(a.member_email,uid)) e
      where a.user_id=uid and (e->>'edition')::smallint=ed and e->>'status'<>'withdrawn'
        and lower(trim(a.member_email)) is distinct from mail) then return false; end if;
  if not exists(select from runlift.registrations r where r.editie=ed and r.deleted_at is null
        and lower(trim(r.email))=mail and r.created_at>now()-interval '5 minutes')
    and not exists(select from runlift.event_waitlist w where w.editie=ed and w.deleted_at is null
        and lower(trim(w.email))=mail and w.created_at>now()-interval '5 minutes') then return false; end if;
  insert into runlift.member_event_signups(user_id,edition,email) values(uid,ed,mail) on conflict do nothing;
  return true;
end $$;
revoke all on function runlift.link_event_signup(uuid,text) from public, anon, authenticated;
grant execute on function runlift.link_event_signup(uuid,text) to service_role;

-- ── Mesajul din grup ──────────────────────────────────────────────────────────

-- Ce arată mesajul acum. Nimic când nu e publicată nicio ediție.
create or replace function runlift.event_group_state()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'edition', e.edition,
    'name', c.config->>'eventName',
    'starts_at', ((c.config->>'start')||(c.config->>'tz'))::timestamptz,
    'place', c.config->'venue'->>'name',
    'open', ((c.config->>'registrationDeadline')||(c.config->>'tz'))::timestamptz > now(),
    'taken', (select count(*) from runlift.registrations r where r.editie=e.edition and r.deleted_at is null),
    'total', (c.config->'slots'->>'total')::integer,
    'waitlist_open', (select count(*) from runlift.event_waitlist w where w.editie=e.edition and w.deleted_at is null) < runlift.waitlist_cap(),
    'going', coalesce((select jsonb_agg(coalesce(split_part(btrim(m.full_name),' ',1),a.first_name) order by a.answered_at)
      from runlift.event_group_answers a
      left join public.members m on m.telegram_user_id=a.telegram_user_id
      left join public.telegram_group_memberships g on g.telegram_user_id=a.telegram_user_id
      where a.edition=e.edition and a.response='yes' and g.state is distinct from 'left' and g.state is distinct from 'kicked'),'[]'),
    'chat_id', p.chat_id,
    'message_id', p.message_id)
  from (select runlift.public_config() as config) c
  cross join lateral (select (c.config->>'number')::smallint as edition) e
  left join runlift.event_group_posts p on p.edition=e.edition and p.outcome='sent'
  where e.edition is not null
$$;

-- Rezervă postarea ediției deschise. Una refuzată de Telegram se poate lua din nou după
-- 15 minute; una neconfirmată niciodată, fiindcă poate fi deja în grup.
create or replace function runlift.claim_event_post(p_chat text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  state jsonb := runlift.event_group_state();
  n integer;
begin
  if state is null or not (state->>'open')::boolean then return null; end if;
  insert into runlift.event_group_posts as p (edition,chat_id) values((state->>'edition')::smallint,p_chat)
    on conflict (edition) do update set attempts=p.attempts+1, claimed_at=now(), outcome=null, chat_id=excluded.chat_id
      where p.outcome='failed' and p.claimed_at<now()-interval '15 minutes'
    returning attempts into n;
  if n is null then return null; end if;
  return state || jsonb_build_object('attempts',n);
end $$;
create or replace function runlift.finish_event_post(p_edition integer, p_outcome text, p_message_id bigint)
returns void language sql volatile security definer set search_path to '' as $$
  update runlift.event_group_posts set outcome=p_outcome, message_id=p_message_id where edition=p_edition
$$;

-- `registered` spune botului că omul are deja locul, deci nu mai are ce formular să deschidă.
create or replace function runlift.event_group_answer(p_edition integer, p_telegram_id bigint, p_name text, p_response text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  state jsonb := runlift.event_group_state();
begin
  if state is null or (state->>'edition')::integer is distinct from p_edition or not (state->>'open')::boolean then
    return jsonb_build_object('status','closed'); end if;
  insert into runlift.event_group_answers(edition,telegram_user_id,first_name,response)
    values(p_edition,p_telegram_id,left(p_name,80),p_response)
    on conflict (edition,telegram_user_id) do update set response=excluded.response, first_name=excluded.first_name,
      answered_at=case when event_group_answers.response=excluded.response then event_group_answers.answered_at else now() end;
  return jsonb_build_object('status','saved','registered',exists(
    select from public.members m join runlift.member_dashboards d on d.member_id=m.id
      join runlift.member_accounts a on a.user_id=d.user_id
      cross join lateral jsonb_array_elements(runlift.account_events(a.member_email,a.user_id)) e
      where m.telegram_user_id=p_telegram_id and (e->>'edition')::integer=p_edition and e->>'status'<>'withdrawn'));
end $$;
do $$ declare f text; begin
  foreach f in array array['event_group_state()','claim_event_post(text)','finish_event_post(integer,text,bigint)',
    'event_group_answer(integer,bigint,text,text)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated', f);
    execute format('grant execute on function runlift.%s to service_role', f);
  end loop;
end $$;

-- ── Feedbackul din cont ───────────────────────────────────────────────────────

-- Rândul nu păstrează contul, iar formularul o promite. Id-ul vine din pagină, ca o retrimitere
-- după un răspuns pierdut să nu numere de două ori.
create or replace function runlift.save_site_feedback(uid uuid, p_data jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(runlift.group_access(uid),false) then raise exception 'group_required'; end if;
  insert into public.telegram_feedback(id,feeling,topics,comment) values((p_data->>'id')::uuid,(p_data->>'feeling')::integer,
    array(select jsonb_array_elements_text(p_data->'topics')),nullif(btrim(p_data->>'comment'),'')) on conflict (id) do nothing;
end $$;
revoke all on function runlift.save_site_feedback(uuid,jsonb) from public, anon, authenticated, service_role;

-- ── Schimbările din funcțiile existente ───────────────────────────────────────

-- Fiecare loc trebuie să apară exact o dată; altfel migrarea se oprește fără să schimbe nimic.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('runlift.account_portal(uuid,text,text,jsonb)', 'runlift.account_events(mail)', 'runlift.account_events(mail,uid)'),
    ('runlift.admin_accounts(uuid,uuid,text)', 'runlift.account_events(coalesce(m.member_email,u.email))',
      'runlift.account_events(coalesce(m.member_email,u.email),m.user_id)'),
    ('runlift.account_dashboard(uuid,text,jsonb)', 'elsif p_action=''dash_messages'' then',
      'elsif p_action=''dash_feedback'' then
    perform runlift.save_site_feedback(uid,p_data);
  elsif p_action=''dash_messages'' then'),
    -- La unirea a două conturi, înscrierile trec la cel care rămâne.
    ('runlift.member_email_exchange(text,uuid,text,text)', 'delete from runlift.member_accounts where user_id=uid;',
      'insert into runlift.member_event_signups(user_id,edition,email,created_at)
    select other,edition,email,created_at from runlift.member_event_signups where user_id=uid on conflict do nothing;
  delete from runlift.member_accounts where user_id=uid;'),
    -- Contul nou pornește cu obiectivul spus deja botului, în /profil.
    ('runlift.member_entry(text,boolean)', 'values(uid,person.id,now());',
      'values(uid,person.id,now());
    update runlift.member_accounts set goal=left(p.training_goal,400) from public.telegram_member_profiles p
      where user_id=uid and p.telegram_user_id=telegram and p.training_goal is not null;')
  ) as v(target, old, new) loop
    body := pg_get_functiondef(change.target::regprocedure);
    continue when position(change.new in body) > 0;
    if (length(body)-length(replace(body,change.old,'')))/length(change.old) <> 1 then
      raise exception 'corp neasteptat: %', change.target; end if;
    execute replace(body,change.old,change.new);
  end loop;
end $$;

commit;
