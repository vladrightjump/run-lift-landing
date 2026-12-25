-- Ștergerea la termenele din politica de confidențialitate.
--
--   • înscrierile, copia lor din `registrations_backup`, lista de așteptare și
--     înscrierile legate de conturi: 2 ani după eveniment;
--   • `email_log`: 1 an de la trimitere.
--
-- Recreează `anunt_recipients()`: înainte de aplicare, compară corpul live cu
-- instantaneul. Nimic nu se șterge până la armarea din
-- `supabase-cron-termene-ARM.sql`. Se poate rula de mai multe ori.
--
-- Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

-- Dezabonarea e a persoanei și stă pe înscrierile ei. Când pleacă înscrierea,
-- rămâne amprenta adresei, ca o înscriere nouă să nu-i pornească iar anunțurile.
-- Adresa nu se poate citi din ea, dar cine o știe deja o poate verifica.
create table if not exists runlift.dezabonari (
  amprenta text primary key,
  dezabonat_la timestamptz not null
);
alter table runlift.dezabonari enable row level security;
revoke all on table runlift.dezabonari from public, anon, authenticated, service_role;

-- Corpul din instantaneu, plus `runlift.dezabonari` printre excluși. Drepturile
-- rămân cele de azi: `create or replace` nu le schimbă.
create or replace function runlift.anunt_recipients(p_exclude text[] DEFAULT '{}'::text[])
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
    select u.cheie
      from (select lower(btrim(r3.email)) as cheie from runlift.registrations r3) u
      join runlift.dezabonari d on d.amprenta = encode(sha256(convert_to(u.cheie, 'UTF8')), 'hex')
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
$function$;

create or replace function runlift.sterge_la_termen() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_editii smallint[];
  v_inscrieri int; v_copii int; v_asteptare int; v_conturi int; v_emailuri int;
begin
  -- O ediție poate avea mai multe versiuni de configurare: contează data cea mai
  -- târzie. Primele ediții n-au nicio dată salvată; pentru ele evenimentul se
  -- socotește la cel mult 30 de zile după ultima înscriere.
  select coalesce(array_agg(e.editie), '{}') into v_editii from (
    select x.editie, coalesce(
        (select max(((c.config->>'start') || (c.config->>'tz'))::timestamptz)
           from runlift.event_config c where c.editie = x.editie),
        max(x.created_at) + interval '30 days') as eveniment
      from (
        select editie, created_at from runlift.registrations
        union all select editie, created_at from runlift.registrations_backup
        union all select editie, created_at from runlift.event_waitlist
        union all select edition, created_at from runlift.member_event_signups
      ) x
     group by x.editie
  ) e where e.eveniment + interval '2 years' <= now();

  insert into runlift.dezabonari (amprenta, dezabonat_la)
  select encode(sha256(convert_to(lower(btrim(email)), 'UTF8')), 'hex'), min(dezabonat_la)
    from runlift.registrations
   where editie = any(v_editii) and dezabonat_la is not null
   group by 1
  on conflict (amprenta) do nothing;

  -- Triggerul de copie atinge rândul din `registrations_backup` la ștergere, deci
  -- copia pleacă după înscriere.
  delete from runlift.registrations where editie = any(v_editii);
  get diagnostics v_inscrieri = row_count;
  delete from runlift.registrations_backup where editie = any(v_editii);
  get diagnostics v_copii = row_count;
  delete from runlift.event_waitlist where editie = any(v_editii);
  get diagnostics v_asteptare = row_count;
  delete from runlift.member_event_signups where edition = any(v_editii);
  get diagnostics v_conturi = row_count;

  -- Jurnalul adminului păstrează ce s-a făcut și când, nu și cu cine.
  -- Alertele țin adresa în `cheie` și în numele reperului din `app_config`.
  update runlift.admin_events set detaliu = detaliu - 'nume' - 'email'
   where detaliu ?| array['nume', 'email'] and detaliu->>'editie' = any(v_editii::text[]);
  update runlift.admin_events set detaliu = detaliu - 'cheie'
   where detaliu->>'cheie' like '%@%' and detaliu->>'editie' = any(v_editii::text[]);
  delete from runlift.app_config
   where key like '%@%' and substring(key from '^once_alert_ed([0-9]+)_') = any(v_editii::text[]);

  delete from runlift.email_log where created_at <= now() - interval '1 year';
  get diagnostics v_emailuri = row_count;

  return jsonb_build_object('registrations', v_inscrieri, 'registrations_backup', v_copii,
    'event_waitlist', v_asteptare, 'member_event_signups', v_conturi, 'email_log', v_emailuri);
end $$;

-- O pornește numai cron-ul, ca proprietar al bazei.
revoke all on function runlift.sterge_la_termen() from public, anon, authenticated, service_role;

commit;
