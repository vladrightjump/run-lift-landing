-- Mai multe mărci de ceas (`/cont` → Sănătate), peste supabase-migration-ceas-performanta.sql: COROS, Suunto și Garmin.
--  • `app_config.watch_brands` spune ce mărci se pot conecta. Lipsă = numai COROS, altfel o listă: `coros, garmin`.
--    Cine e deja conectat își vede datele și le poate șterge și după ce marca lui iese din listă.
--  • La COROS și Suunto citim noi zilele lipsă. Garmin le trimite singur, când ceasul se sincronizează:
--    `watch_push` le pune la omul cu acel id de Garmin, iar `watch_pending` nu mai cere nimic pentru el.
--  • Datele și acordul rămân sub aceleași reguli: 90 de zile, numai pentru contul lui, șterse la deconectare.
-- Pagina și funcția Edge de dinainte merg mai departe cu ea. Se poate rula de mai multe ori. După ea nu se mai
-- rulează supabase-migration-ceas.sql și supabase-migration-ceas-performanta.sql, care ar pune la loc funcțiile vechi.
begin;

alter table runlift.watch_links drop constraint if exists watch_links_provider_check;
alter table runlift.watch_links add constraint watch_links_provider_check check (provider in ('coros','suunto','garmin'));
-- Cum îl numește marca pe om. Numai la Garmin, ca să știm ale cui sunt datele primite.
alter table runlift.watch_links add column if not exists external_user text check (length(external_user) between 1 and 128);
create index if not exists watch_links_external_user on runlift.watch_links(external_user) where external_user is not null;
-- Când s-a reînnoit accesul. La Garmin el folosește numai la deconectare, dar se pierde după trei luni.
alter table runlift.watch_links add column if not exists renewed_at timestamptz not null default now();
alter table runlift.watch_states add column if not exists provider text not null default 'coros';
alter table runlift.watch_clients add column if not exists provider text not null default 'coros';
alter table runlift.watch_clients drop constraint if exists watch_clients_pkey;
alter table runlift.watch_clients add primary key (provider, callback);

create or replace function runlift.watch_brands() returns text[]
language sql stable security definer set search_path to '' as $$
  select coalesce((select regexp_split_to_array(btrim(c.value),'\s*,\s*') from runlift.app_config c where c.key='watch_brands'),array['coros']) $$;

-- Zilele de citit: cele fără rând, cele citite înainte să se închidă (patru zile, cât să apuce
-- ceasul să se sincronizeze) și nu mai des de zece minute. La Garmin nu e nimic de citit: ziua de azi apare
-- numai o dată pe lună, ca funcția Edge să reînnoiască accesul.
create or replace function runlift.watch_pending(p_user uuid) returns table(day date)
language sql stable security definer set search_path to '' as $$
  select d::date from generate_series(runlift.watch_today()-89, runlift.watch_today(), interval '1 day') d
  left join runlift.watch_links l on l.user_id=p_user and l.provider='garmin'
  where case when l.user_id is not null then d::date=runlift.watch_today() and l.renewed_at<=now()-interval '30 days'
    else not exists(select from runlift.watch_days w where w.user_id=p_user and w.day=d::date
      and w.fetched_at >= least((d::date+4)::timestamp at time zone 'Europe/Chisinau', now()-interval '10 minutes')) end $$;

-- Zilele și antrenamentele unui om, citite de noi sau trimise de marcă.
create or replace function runlift.watch_store(p_user uuid, p_days jsonb, p_workouts jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  insert into runlift.watch_days as k (user_id,day,sleep,resting_hr,hrv,heart,stats)
    select p_user,x.day,x.sleep,x.resting,x.hrv,x.heart,x.stats
      from jsonb_to_recordset(p_days) x(day date, sleep jsonb, resting smallint, hrv smallint, heart smallint[], stats jsonb)
    on conflict(user_id,day) do update set fetched_at=now(),
      -- O valoare care lipsește acum nu o șterge pe cea citită înainte.
      sleep=coalesce(excluded.sleep,k.sleep), resting_hr=coalesce(excluded.resting_hr,k.resting_hr),
      hrv=coalesce(excluded.hrv,k.hrv), heart=coalesce(excluded.heart,k.heart),
      stats=case when excluded.stats is null then k.stats else coalesce(k.stats,'{}')||excluded.stats end;
  insert into runlift.watch_workouts as k (user_id,external_id,starts_at,sport,seconds,meters,avg_hr,heart,details)
    select p_user,x.id,x.at,x.sport,x.seconds,x.meters,x.bpm,x.heart,x.details
      from jsonb_to_recordset(p_workouts) x(id text, at timestamptz, sport integer, seconds integer, meters integer, bpm smallint, heart smallint[], details jsonb)
    on conflict(user_id,external_id) do update set starts_at=excluded.starts_at, sport=excluded.sport, seconds=excluded.seconds,
      meters=excluded.meters, avg_hr=excluded.avg_hr, heart=coalesce(excluded.heart,k.heart),
      details=case when excluded.details is null then k.details else coalesce(k.details,'{}')||excluded.details end;
  -- Pagina arată 90 de zile; restul nu mai are un scop.
  delete from runlift.watch_days where user_id=p_user and day<=runlift.watch_today()-90;
  delete from runlift.watch_workouts where user_id=p_user and (starts_at at time zone 'Europe/Chisinau')::date<=runlift.watch_today()-90;
  update runlift.watch_links set synced_at=now() where user_id=p_user;
end $$;

-- Ce vede membrul: numai ale lui.
create or replace function runlift.member_watch(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := runlift.watch_user(p_token);
  link runlift.watch_links;
  person uuid;
begin
  if uid is null then raise exception 'invalid_token'; end if;
  select * into link from runlift.watch_links where user_id=uid;
  -- Cine e deja conectat își vede datele și le poate șterge chiar dacă accesul s-a închis.
  if link.user_id is null then return jsonb_build_object('access',runlift.watch_access(uid),'brands',runlift.watch_brands(),'link',null,'days','[]'::jsonb,'workouts','[]'::jsonb); end if;
  select d.member_id into person from runlift.member_dashboards d where d.user_id=uid;
  return jsonb_build_object('access',true,'brands',runlift.watch_brands(),
    'link',jsonb_build_object('provider',link.provider,'synced_at',link.synced_at,'lost',link.tokens is null,
      'agreed',link.consent_version collate "C">=runlift.watch_consent(),'fitness',link.fitness,
      'left',(select count(*) from runlift.watch_pending(uid))),
    'days',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'sleep',d.sleep,'resting',d.resting_hr,'hrv',d.hrv,'heart',d.heart,'stats',d.stats) order by d.day)
      from runlift.watch_days d where d.user_id=uid and d.day>runlift.watch_today()-90),'[]'),
    'workouts',coalesce((select jsonb_agg(jsonb_build_object('id',w.external_id,'day',(w.starts_at at time zone 'Europe/Chisinau')::date,
        'start',extract(epoch from (w.starts_at at time zone 'Europe/Chisinau')::time)::integer/60,
        'sport',w.sport,'seconds',w.seconds,'meters',w.meters,'bpm',w.avg_hr,'heart',w.heart,'details',w.details,
        -- Run + Lift: s-a suprapus cu un antrenament ținut, iar omul nu a răspuns „Nu”.
        'group',exists(select from public.training_sessions s where s.status<>'cancelled'
          and w.starts_at < (s.session_date+s.starts_at) at time zone 'Europe/Chisinau' + interval '60 minutes'
          and w.starts_at + make_interval(secs=>w.seconds) > (s.session_date+s.starts_at) at time zone 'Europe/Chisinau' + interval '10 minutes'
          and not exists(select from public.attendance a where a.session_id=s.id and a.member_id=person and a.response='no'))
      ) order by w.starts_at) from runlift.watch_workouts w where w.user_id=uid
        and (w.starts_at at time zone 'Europe/Chisinau')::date>runlift.watch_today()-90),'[]'));
end $$;

-- Ușa funcției Edge. Sesiunea membrului vine cu fiecare cerere, deci funcția nu poate alege un cont.
create or replace function runlift.watch_exchange(p_token uuid, p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := runlift.watch_user(p_token);
  link runlift.watch_links;
  request runlift.watch_states;
  days date[];
  -- Pagina și funcția Edge de dinaintea acestei migrări nu numesc marca: ele știu numai COROS.
  brand text := coalesce(p_data->>'provider','coros');
begin
  if uid is null then return jsonb_build_object('error','session'); end if;

  if p_action='disconnect' then
    delete from runlift.watch_states where user_id=uid;
    delete from runlift.watch_links where user_id=uid returning * into link;
    return jsonb_build_object('provider',link.provider,'tokens',link.tokens,'client',link.client);
  end if;

  if p_action='client' then
    if p_data ? 'client' then
      insert into runlift.watch_clients(provider,callback,client) values(brand,p_data->>'callback',p_data->'client') on conflict(provider,callback) do nothing;
    end if;
    return jsonb_build_object('client',(select c.client from runlift.watch_clients c where c.provider=brand and c.callback=p_data->>'callback'));
  end if;

  if p_action='start' then
    if not runlift.watch_access(uid) or brand<>all(runlift.watch_brands()) then return jsonb_build_object('error','closed'); end if;
    delete from runlift.watch_states where user_id=uid or created_at<=now()-interval '15 minutes';
    insert into runlift.watch_states(state,user_id,provider,verifier,consent_version)
      values(p_data->>'state',uid,brand,p_data->>'verifier',p_data->>'consent');
    return jsonb_build_object('ok',true);
  end if;

  if p_action='take' then
    -- Numai contul care a pornit cererea o poate termina.
    delete from runlift.watch_states where state=p_data->>'state' and user_id=uid and created_at>now()-interval '15 minutes' returning * into request;
    if request.state is null then return jsonb_build_object('error','state'); end if;
    return jsonb_build_object('provider',request.provider,'verifier',request.verifier,'consent_version',request.consent_version,'consent_at',request.created_at);
  end if;

  if p_action='link' then
    select * into link from runlift.watch_links where user_id=uid;
    -- Poate fi alt cont sau altă marcă decât cea dinainte, deci zilele vechi pleacă. Rămân numai când marca
    -- spune că e același om: Garmin nu le mai trimite o dată.
    delete from runlift.watch_links where user_id=uid and (external_user is null or provider<>brand or external_user is distinct from p_data->>'person');
    insert into runlift.watch_links(user_id,provider,external_user,tokens,client,consent_at,consent_version)
      values(uid,brand,p_data->>'person',p_data->>'tokens',p_data->'client',(p_data->>'consent_at')::timestamptz,p_data->>'consent_version')
      on conflict(user_id) do update set tokens=excluded.tokens, client=excluded.client, renewed_at=now(), sync_lock=null, sync_until=null,
        consent_at=excluded.consent_at, consent_version=excluded.consent_version;
    -- La trecerea pe altă marcă, funcția Edge retrage și accesul la cea dinainte.
    return jsonb_build_object('ok',true,'before',case when link.provider<>brand then jsonb_build_object('provider',link.provider,'tokens',link.tokens,'client',link.client) end);
  end if;

  select * into link from runlift.watch_links where user_id=uid for update;
  if link.user_id is null then return jsonb_build_object('error','unlinked'); end if;

  if p_action='consent' then
    -- Omul a citit textul nou. Zilele se aduc din nou, fiindcă abia acum avem voie să păstrăm și restul.
    update runlift.watch_links set consent_at=now(), consent_version=p_data->>'consent' where user_id=uid;
    update runlift.watch_days set fetched_at='epoch' where user_id=uid;
    return jsonb_build_object('ok',true);
  end if;

  if p_action='claim' then
    if link.tokens is null then return jsonb_build_object('error','lost'); end if;
    -- Citirea aduce tot ce scrie în acordul de acum, deci cine l-a dat pe cel vechi e întrebat întâi.
    if link.consent_version collate "C"<runlift.watch_consent() then return jsonb_build_object('error','consent'); end if;
    if link.sync_until>now() then return jsonb_build_object('error','busy'); end if;
    select array_agg(p.day order by p.day desc) into days from runlift.watch_pending(uid) p;
    if days is null then return jsonb_build_object('days','[]'::jsonb); end if;
    update runlift.watch_links set sync_lock=gen_random_uuid(), sync_until=now()+interval '3 minutes' where user_id=uid returning * into link;
    return jsonb_build_object('lock',link.sync_lock,'provider',link.provider,'tokens',link.tokens,'client',link.client,
      -- O bucată de cel mult două săptămâni, de la cea mai nouă zi lipsă.
      'days',(select jsonb_agg(d order by d) from unnest(days) d where d>days[1]-14));
  end if;

  if link.sync_lock is null or link.sync_lock is distinct from (p_data->>'lock')::uuid then return jsonb_build_object('error','busy'); end if;

  if p_action='tokens' then
    update runlift.watch_links set tokens=p_data->>'tokens', renewed_at=now() where user_id=uid;
  elsif p_action='lost' then
    update runlift.watch_links set tokens=null, sync_lock=null, sync_until=null where user_id=uid;
  elsif p_action='release' then
    update runlift.watch_links set sync_lock=null, sync_until=null where user_id=uid;
  elsif p_action='save' then
    select array_agg((d->>'day')::date) into days from jsonb_array_elements(p_data->'days') d;
    delete from runlift.watch_workouts w where w.user_id=uid and (w.starts_at at time zone 'Europe/Chisinau')::date=any(days)
      and not exists(select from jsonb_array_elements(p_data->'workouts') n where n->>'id'=w.external_id);
    perform runlift.watch_store(uid,p_data->'days',p_data->'workouts');
    update runlift.watch_links set fitness=coalesce(nullif(p_data->'fitness','null'),fitness), sync_lock=null, sync_until=null where user_id=uid;
    return jsonb_build_object('left',(select count(*) from runlift.watch_pending(uid)));
  else raise exception 'unknown_action'; end if;
  return jsonb_build_object('ok',true);
end $$;

-- Ce trimite Garmin singur. Aici nu e nicio sesiune: funcția Edge verifică întâi adresa secretă dată numai lui.
-- Un id necunoscut nu lasă nimic în urmă: omul s-a deconectat, iar marca încă nu știe.
create or replace function runlift.watch_push(p_person text, p_action text, p_data jsonb default '{}'::jsonb) returns integer
language plpgsql security definer set search_path to '' as $$
declare
  link runlift.watch_links;
  found_links integer := 0;
begin
  if p_action not in ('save','lost') then raise exception 'unknown_action'; end if;
  -- Același cont Garmin poate fi legat la două conturi de pe site.
  for link in select * from runlift.watch_links where provider='garmin' and external_user=p_person for update loop
    found_links := found_links+1;
    if p_action='lost' then
      update runlift.watch_links set tokens=null where user_id=link.user_id;
    elsif link.consent_version collate "C">=runlift.watch_consent() then
      perform runlift.watch_store(link.user_id,p_data->'days',p_data->'workouts');
    end if;
  end loop;
  return found_links;
end $$;

do $$ declare f text; begin
  foreach f in array array['watch_brands()','watch_pending(uuid)','watch_store(uuid,jsonb,jsonb)','member_watch(uuid)','watch_exchange(uuid,text,jsonb)','watch_push(text,text,jsonb)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.member_watch(uuid) to anon;
grant execute on function runlift.watch_exchange(uuid,text,jsonb), runlift.watch_push(text,text,jsonb) to service_role;

commit;
