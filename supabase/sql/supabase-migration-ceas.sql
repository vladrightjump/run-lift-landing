-- Datele de la ceas ale fiecărui membru (`/cont` → Sănătate). Prima marcă: COROS.
--  • Le citește numai contul lor, prin `member_watch`. Nicio funcție de admin nu le atinge.
--  • Totul atârnă de `watch_links`: deconectarea șterge un rând și, odată cu el, toate zilele.
--  • Tokenurile vin deja criptate de funcția Edge `watch-coros`; cheia nu ajunge în bază.
--  • Cine vede tabul: `app_config.watch_access`. Lipsă = nimeni, listă de id-uri = doar ele, `all` = toți.
-- `member_email_exchange` primește o schimbare punctuală, peste corpul din producție.
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;

create table if not exists runlift.watch_links (
  user_id uuid primary key references runlift.member_accounts(user_id) on delete cascade,
  provider text not null check (provider='coros'),
  -- Gol când marca a retras accesul: datele rămân, dar omul trebuie să se conecteze din nou.
  tokens text,
  -- Aplicația care a cerut tokenurile: numai ea le poate reînnoi, și după o mutare a site-ului pe alt domeniu.
  client jsonb not null,
  consent_at timestamptz not null,
  consent_version text not null,
  connected_at timestamptz not null default now(),
  synced_at timestamptz,
  -- O singură citire odată: tokenul de reîmprospătare merge o dată, iar două cereri l-ar strica.
  sync_lock uuid,
  sync_until timestamptz
);
create table if not exists runlift.watch_states (
  state text primary key,
  user_id uuid not null references runlift.member_accounts(user_id) on delete cascade,
  verifier text not null,
  consent_version text not null,
  created_at timestamptz not null default now()
);
-- Aplicația noastră, așa cum a înregistrat-o marca, câte una pentru fiecare adresă de întoarcere. Fără secrete.
create table if not exists runlift.watch_clients (
  callback text primary key,
  client jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists runlift.watch_days (
  user_id uuid not null references runlift.watch_links(user_id) on delete cascade on update cascade,
  day date not null,
  sleep jsonb,
  resting_hr smallint check (resting_hr between 20 and 250),
  hrv smallint check (hrv between 1 and 400),
  -- 144 de valori, media pe câte 10 minute; null unde ceasul nu a fost purtat.
  heart smallint[] check (cardinality(heart)=144),
  fetched_at timestamptz not null default now(),
  primary key (user_id, day)
);
create table if not exists runlift.watch_workouts (
  user_id uuid not null references runlift.watch_links(user_id) on delete cascade on update cascade,
  external_id text not null check (length(external_id) between 1 and 64),
  starts_at timestamptz not null,
  sport integer not null,
  seconds integer not null check (seconds between 0 and 604800),
  meters integer check (meters>=0),
  avg_hr smallint check (avg_hr between 20 and 250),
  -- Pulsul pe fiecare minut.
  heart smallint[] check (cardinality(heart)<=1440),
  primary key (user_id, external_id)
);
do $$ declare t text; begin
  foreach t in array array['watch_links','watch_states','watch_clients','watch_days','watch_workouts'] loop
    execute format('alter table runlift.%I enable row level security', t);
    execute format('revoke all on table runlift.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

create or replace function runlift.watch_today() returns date language sql stable set search_path to '' as $$
  select (now() at time zone 'Europe/Chisinau')::date $$;

create or replace function runlift.watch_access(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select btrim(c.value)='all' or p_user::text=any(regexp_split_to_array(btrim(c.value),'\s*,\s*'))
    from runlift.app_config c where c.key='watch_access'),false) $$;

create or replace function runlift.watch_user(p_token uuid) returns uuid
language sql stable security definer set search_path to '' as $$
  select s.user_id from runlift.google_member_sessions s
    where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '30 days' $$;

-- Zilele de citit: cele fără rând, cele citite înainte să se închidă (patru zile, cât să apuce
-- ceasul să se sincronizeze) și nu mai des de zece minute.
create or replace function runlift.watch_pending(p_user uuid) returns table(day date)
language sql stable security definer set search_path to '' as $$
  select d::date from generate_series(runlift.watch_today()-89, runlift.watch_today(), interval '1 day') d
  where not exists(select from runlift.watch_days w where w.user_id=p_user and w.day=d::date
    and w.fetched_at >= least((d::date+4)::timestamp at time zone 'Europe/Chisinau', now()-interval '10 minutes')) $$;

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
  if link.user_id is null then return jsonb_build_object('access',runlift.watch_access(uid),'link',null,'days','[]'::jsonb,'workouts','[]'::jsonb); end if;
  select d.member_id into person from runlift.member_dashboards d where d.user_id=uid;
  return jsonb_build_object('access',true,
    'link',jsonb_build_object('provider',link.provider,'synced_at',link.synced_at,'lost',link.tokens is null,
      'left',(select count(*) from runlift.watch_pending(uid))),
    'days',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'sleep',d.sleep,'resting',d.resting_hr,'hrv',d.hrv,'heart',d.heart) order by d.day)
      from runlift.watch_days d where d.user_id=uid and d.day>runlift.watch_today()-90),'[]'),
    'workouts',coalesce((select jsonb_agg(jsonb_build_object('id',w.external_id,'day',(w.starts_at at time zone 'Europe/Chisinau')::date,
        'start',extract(epoch from (w.starts_at at time zone 'Europe/Chisinau')::time)::integer/60,
        'sport',w.sport,'seconds',w.seconds,'meters',w.meters,'bpm',w.avg_hr,'heart',w.heart,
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
begin
  if uid is null then return jsonb_build_object('error','session'); end if;

  if p_action='disconnect' then
    delete from runlift.watch_states where user_id=uid;
    delete from runlift.watch_links where user_id=uid returning * into link;
    return jsonb_build_object('tokens',link.tokens,'client',link.client);
  end if;

  if p_action='client' then
    if p_data ? 'client' then
      insert into runlift.watch_clients(callback,client) values(p_data->>'callback',p_data->'client') on conflict(callback) do nothing;
    end if;
    return jsonb_build_object('client',(select c.client from runlift.watch_clients c where c.callback=p_data->>'callback'));
  end if;

  if p_action='start' then
    if not runlift.watch_access(uid) then return jsonb_build_object('error','closed'); end if;
    delete from runlift.watch_states where user_id=uid or created_at<=now()-interval '15 minutes';
    insert into runlift.watch_states(state,user_id,verifier,consent_version)
      values(p_data->>'state',uid,p_data->>'verifier',p_data->>'consent');
    return jsonb_build_object('ok',true);
  end if;

  if p_action='take' then
    -- Numai contul care a pornit cererea o poate termina.
    delete from runlift.watch_states where state=p_data->>'state' and user_id=uid and created_at>now()-interval '15 minutes' returning * into request;
    if request.state is null then return jsonb_build_object('error','state'); end if;
    return jsonb_build_object('verifier',request.verifier,'consent_version',request.consent_version,'consent_at',request.created_at);
  end if;

  if p_action='link' then
    -- Poate fi alt cont COROS decât cel dinainte, deci zilele vechi pleacă.
    delete from runlift.watch_links where user_id=uid;
    insert into runlift.watch_links(user_id,provider,tokens,client,consent_at,consent_version)
      values(uid,'coros',p_data->>'tokens',p_data->'client',(p_data->>'consent_at')::timestamptz,p_data->>'consent_version');
    return jsonb_build_object('ok',true);
  end if;

  select * into link from runlift.watch_links where user_id=uid for update;
  if link.user_id is null then return jsonb_build_object('error','unlinked'); end if;

  if p_action='claim' then
    if link.tokens is null then return jsonb_build_object('error','lost'); end if;
    if link.sync_until>now() then return jsonb_build_object('error','busy'); end if;
    select array_agg(p.day order by p.day desc) into days from runlift.watch_pending(uid) p;
    if days is null then return jsonb_build_object('days','[]'::jsonb); end if;
    update runlift.watch_links set sync_lock=gen_random_uuid(), sync_until=now()+interval '3 minutes' where user_id=uid returning * into link;
    return jsonb_build_object('lock',link.sync_lock,'tokens',link.tokens,
      'client',link.client,
      -- O bucată de cel mult două săptămâni, de la cea mai nouă zi lipsă.
      'days',(select jsonb_agg(d order by d) from unnest(days) d where d>days[1]-14));
  end if;

  if link.sync_lock is null or link.sync_lock is distinct from (p_data->>'lock')::uuid then return jsonb_build_object('error','busy'); end if;

  if p_action='tokens' then
    update runlift.watch_links set tokens=p_data->>'tokens' where user_id=uid;
  elsif p_action='lost' then
    update runlift.watch_links set tokens=null, sync_lock=null, sync_until=null where user_id=uid;
  elsif p_action='release' then
    update runlift.watch_links set sync_lock=null, sync_until=null where user_id=uid;
  elsif p_action='save' then
    select array_agg((d->>'day')::date) into days from jsonb_array_elements(p_data->'days') d;
    insert into runlift.watch_days as k (user_id,day,sleep,resting_hr,hrv,heart)
      select uid,x.day,x.sleep,x.resting,x.hrv,x.heart
        from jsonb_to_recordset(p_data->'days') x(day date, sleep jsonb, resting smallint, hrv smallint, heart smallint[])
      on conflict(user_id,day) do update set fetched_at=now(),
        -- O valoare care lipsește acum nu o șterge pe cea citită înainte.
        sleep=coalesce(excluded.sleep,k.sleep), resting_hr=coalesce(excluded.resting_hr,k.resting_hr),
        hrv=coalesce(excluded.hrv,k.hrv), heart=coalesce(excluded.heart,k.heart);
    delete from runlift.watch_workouts w where w.user_id=uid and (w.starts_at at time zone 'Europe/Chisinau')::date=any(days)
      and not exists(select from jsonb_array_elements(p_data->'workouts') n where n->>'id'=w.external_id);
    insert into runlift.watch_workouts as k (user_id,external_id,starts_at,sport,seconds,meters,avg_hr,heart)
      select uid,x.id,x.at,x.sport,x.seconds,x.meters,x.bpm,x.heart
        from jsonb_to_recordset(p_data->'workouts') x(id text, at timestamptz, sport integer, seconds integer, meters integer, bpm smallint, heart smallint[])
      on conflict(user_id,external_id) do update set starts_at=excluded.starts_at, sport=excluded.sport, seconds=excluded.seconds,
        meters=excluded.meters, avg_hr=excluded.avg_hr, heart=coalesce(excluded.heart,k.heart);
    -- Pagina arată 90 de zile; restul nu mai are un scop.
    delete from runlift.watch_days where user_id=uid and day<=runlift.watch_today()-90;
    delete from runlift.watch_workouts where user_id=uid and (starts_at at time zone 'Europe/Chisinau')::date<=runlift.watch_today()-90;
    update runlift.watch_links set synced_at=now(), sync_lock=null, sync_until=null where user_id=uid;
    return jsonb_build_object('left',(select count(*) from runlift.watch_pending(uid)));
  else raise exception 'unknown_action'; end if;
  return jsonb_build_object('ok',true);
end $$;

do $$ declare f text; begin
  foreach f in array array['watch_today()','watch_access(uuid)','watch_user(uuid)','watch_pending(uuid)','member_watch(uuid)','watch_exchange(uuid,text,jsonb)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.member_watch(uuid) to anon;
grant execute on function runlift.watch_exchange(uuid,text,jsonb) to service_role;

-- La unirea a două conturi, ceasul trece la cel păstrat, dacă acela nu are unul.
do $$
declare
  target regprocedure := 'runlift.member_email_exchange(text,uuid,text,text)'::regprocedure;
  body text := pg_get_functiondef(target);
  old text := 'update runlift.member_results set user_id=other where user_id=uid;';
  added text := 'update runlift.watch_links set user_id=other where user_id=uid and not exists(select from runlift.watch_links k where k.user_id=other);';
begin
  if position(added in body)>0 then return; end if;
  if (length(body)-length(replace(body,old,'')))/length(old)<>1 then raise exception 'corp neasteptat: %', target; end if;
  -- După rândul vechi: migrările dinainte își caută textul lângă el și rămân repetabile.
  execute replace(body,old,old||E'\n  '||added);
end $$;

commit;
