-- Datele de performanță de la ceas (`/cont` → Sănătate), peste supabase-migration-ceas.sql.
--  • Pe zi, `watch_days.stats`: pașii, caloriile, stresul, încărcarea, recuperarea, VO2 max și pragul.
--  • Pe antrenament, `watch_workouts.details`: caloriile, încărcarea, ritmul, cadența, puterea și turele.
--  • Pe om, `watch_links.fitness`: forma de acum și timpii estimați la cursă.
--  • Acordul vechi nu le numea. Cine l-a dat își vede datele de până acum, iar citirea așteaptă acordul nou.
-- Accesul rămâne cel de dinainte: `member_watch` pentru contul lui, `watch_exchange` pentru funcția Edge.
-- Se poate rula de mai multe ori. După ea nu se mai rulează supabase-migration-ceas.sql, care ar pune la loc funcțiile vechi.
begin;

-- Le scrie numai funcția Edge, după ce a citit fiecare număr, și le arată întregi o singură pagină.
alter table runlift.watch_links add column if not exists fitness jsonb;
alter table runlift.watch_days add column if not exists stats jsonb;
alter table runlift.watch_workouts add column if not exists details jsonb;

-- Cel mai vechi acord care acoperă tot ce se citește acum. Textul lui e în Conectare.tsx, iar versiunea în `ACORD`.
create or replace function runlift.watch_consent() returns text language sql immutable set search_path to '' as $$ select '2026-12-25-2' $$;
revoke all on function runlift.watch_consent() from public, anon, authenticated, service_role;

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
    insert into runlift.watch_days as k (user_id,day,sleep,resting_hr,hrv,heart,stats)
      select uid,x.day,x.sleep,x.resting,x.hrv,x.heart,x.stats
        from jsonb_to_recordset(p_data->'days') x(day date, sleep jsonb, resting smallint, hrv smallint, heart smallint[], stats jsonb)
      on conflict(user_id,day) do update set fetched_at=now(),
        -- O valoare care lipsește acum nu o șterge pe cea citită înainte.
        sleep=coalesce(excluded.sleep,k.sleep), resting_hr=coalesce(excluded.resting_hr,k.resting_hr),
        hrv=coalesce(excluded.hrv,k.hrv), heart=coalesce(excluded.heart,k.heart),
        stats=case when excluded.stats is null then k.stats else coalesce(k.stats,'{}')||excluded.stats end;
    delete from runlift.watch_workouts w where w.user_id=uid and (w.starts_at at time zone 'Europe/Chisinau')::date=any(days)
      and not exists(select from jsonb_array_elements(p_data->'workouts') n where n->>'id'=w.external_id);
    insert into runlift.watch_workouts as k (user_id,external_id,starts_at,sport,seconds,meters,avg_hr,heart,details)
      select uid,x.id,x.at,x.sport,x.seconds,x.meters,x.bpm,x.heart,x.details
        from jsonb_to_recordset(p_data->'workouts') x(id text, at timestamptz, sport integer, seconds integer, meters integer, bpm smallint, heart smallint[], details jsonb)
      on conflict(user_id,external_id) do update set starts_at=excluded.starts_at, sport=excluded.sport, seconds=excluded.seconds,
        meters=excluded.meters, avg_hr=excluded.avg_hr, heart=coalesce(excluded.heart,k.heart),
        details=case when excluded.details is null then k.details else coalesce(k.details,'{}')||excluded.details end;
    -- Pagina arată 90 de zile; restul nu mai are un scop.
    delete from runlift.watch_days where user_id=uid and day<=runlift.watch_today()-90;
    delete from runlift.watch_workouts where user_id=uid and (starts_at at time zone 'Europe/Chisinau')::date<=runlift.watch_today()-90;
    update runlift.watch_links set synced_at=now(), fitness=coalesce(nullif(p_data->'fitness','null'),fitness), sync_lock=null, sync_until=null where user_id=uid;
    return jsonb_build_object('left',(select count(*) from runlift.watch_pending(uid)));
  else raise exception 'unknown_action'; end if;
  return jsonb_build_object('ok',true);
end $$;

do $$ declare f text; begin
  foreach f in array array['member_watch(uuid)','watch_exchange(uuid,text,jsonb)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.member_watch(uuid) to anon;
grant execute on function runlift.watch_exchange(uuid,text,jsonb) to service_role;

commit;
