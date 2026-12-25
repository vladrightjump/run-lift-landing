-- Noutățile din admin: ce s-a întâmplat în ultimele 14 zile, într-o singură listă.
-- Doar citește. Ecranul o cere la 15 secunde și arată ca notificare fiecare rând pe care nu-l știa.
--
-- `id` e stabil cât timp faptul e același, deci dispozitivul ține minte ce a văzut.
-- `la` lipsește unde baza nu are momentul: părerile au numai ziua, ca să rămână anonime, iar o
-- cerere de acces stă în listă până primește răspuns.

begin;

create or replace function runlift.admin_noutati(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_de_la timestamptz := now() - interval '14 days';
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;

  return (
    with voturi as (
      select id, session_id, member_id, response, created_at,
        lag(response) over (partition by session_id, member_id order by created_at, id) as inainte
      from public.attendance_log
      where source='telegram' and session_id is not null and member_id is not null
    ), schimbari as (
      -- Același răspuns apăsat de două ori nu e o noutate. Rămâne ultima schimbare a omului.
      select distinct on (session_id, member_id) *
      from voturi where response is distinct from inainte
      order by session_id, member_id, created_at desc, id desc
    ), noutati as (
      select 'vot-'||v.id as id, case when v.response='yes' then 'vine' else 'nu_mai_vine' end as fel,
        m.full_name as nume, null::text as text, v.created_at as la, null::date as zi,
        s.session_date as antrenament, to_char(s.starts_at,'HH24:MI') as ora, null::smallint as editie,
        (select count(*) from public.attendance a where a.session_id=s.id and a.response='yes') as total
      from schimbari v
      join public.members m on m.id=v.member_id
      join public.training_sessions s on s.id=v.session_id
      where v.created_at>v_de_la and (v.response='yes' or v.inainte='yes')

      union all
      select 'proba-'||b.id, 'proba', coalesce(p.full_name,nullif(btrim(concat_ws(' ',p.telegram_first_name,p.telegram_last_name)),'')),
        null, b.created_at, null, (b.session_start at time zone 'Europe/Chisinau')::date,
        to_char(b.session_start at time zone 'Europe/Chisinau','HH24:MI'), null, null
      from public.trial_bookings b join public.trial_prospects p on p.id=b.prospect_id
      where b.created_at>v_de_la and b.status<>'cancelled'

      union all
      select 'intrebare-'||q.id, 'intrebare', coalesce(p.full_name,nullif(btrim(concat_ws(' ',p.telegram_first_name,p.telegram_last_name)),'')),
        left(q.body,160), q.created_at, null, null, null, null, null
      from public.trial_questions q join public.trial_prospects p on p.id=q.prospect_id
      where q.created_at>v_de_la

      union all
      select 'grup-'||a.edition||'-'||a.telegram_user_id||'-'||extract(epoch from a.answered_at)::bigint, 'vine_eveniment', a.first_name,
        null, a.answered_at, null, null, null, a.edition,
        (select count(*) from runlift.event_group_answers t where t.edition=a.edition and t.response='yes')
      from runlift.event_group_answers a where a.answered_at>v_de_la and a.response='yes'

      union all
      select 'inscriere-'||r.id, 'inscriere', r.nume, null, r.created_at, null, null, null, r.editie,
        (select count(*) from runlift.registrations t where t.editie=r.editie and t.deleted_at is null)
      from runlift.registrations r where r.created_at>v_de_la and r.deleted_at is null

      union all
      select 'renunt-'||r.id, 'renunt', r.nume, null, r.renuntat_la, null, null, null, r.editie,
        (select count(*) from runlift.registrations t where t.editie=r.editie and t.deleted_at is null)
      from runlift.registrations r where r.renuntat_la>v_de_la

      union all
      select 'asteptare-'||w.id, 'asteptare', w.nume, null, w.created_at, null, null, null, w.editie, null
      from runlift.event_waitlist w where w.created_at>v_de_la and w.deleted_at is null

      union all
      select 'anunt-'||l.id, 'anunt', btrim(concat_ws(' ',l.prenume,l.nume)), null, l.created_at, null, null, null, l.editie, null
      from runlift.launch_notifications l where l.created_at>v_de_la

      union all
      select 'giveaway-'||g.id, 'giveaway', g.nume, null, g.created_at, null, null, null, null, null
      from runlift.giveaway_entries g where g.created_at>v_de_la

      union all
      -- Fără id-ul părerii și fără oră: nici răspunsul către ecran nu ajută la aflat cine a scris.
      select 'parere-'||f.submitted_on||'-'||f.numar, 'parere', null, null, null, f.submitted_on, null, null, null, null
      from (select submitted_on, row_number() over (partition by submitted_on) as numar
        from public.telegram_feedback where submitted_on>v_de_la::date) f

      union all
      select 'obiectiv-'||g.id, 'obiectiv',
        coalesce(nullif(btrim(concat_ws(' ',a.first_name,a.last_name)),''),m.full_name,p.display_name),
        left(g.text,160), g.created_at, null, null, null, null, null
      from runlift.member_goals g
      left join runlift.member_accounts a on a.user_id=g.user_id
      left join public.members m on m.telegram_user_id=g.telegram_user_id
      left join public.telegram_member_profiles p on p.telegram_user_id=g.telegram_user_id
      where g.created_at>v_de_la

      union all
      select 'cont-'||a.user_id, 'cont', nullif(btrim(concat_ws(' ',a.first_name,a.last_name)),''), null, a.created_at, null, null, null, null, null
      from runlift.member_accounts a where a.created_at>v_de_la

      union all
      select 'cerere-'||c.fel||'-'||a.user_id, c.fel, nullif(btrim(concat_ws(' ',a.first_name,a.last_name)),''), null, null, null, null, null, null, null
      from runlift.member_accounts a
      cross join lateral (values ('cerere_grup',a.group_status),('cerere_online',a.online_request)) as c(fel,stare)
      where c.stare='pending'
    )
    select coalesce(jsonb_agg(to_jsonb(n) order by n.la desc nulls first, n.id),'[]')
    from (select id, fel, nume, text, la, coalesce(zi,(la at time zone 'Europe/Chisinau')::date) as zi, antrenament, ora, editie, total
      from noutati order by la desc nulls first, id limit 200) n
  );
end $$;

revoke all on function runlift.admin_noutati(uuid) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_noutati(uuid) to anon, authenticated, service_role;

commit;
