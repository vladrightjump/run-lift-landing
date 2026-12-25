-- Ștergerea la termenele din politica de confidențialitate.
--
--   • înscrierile, copia lor din `registrations_backup`, lista de așteptare și
--     înscrierile legate de conturi: 2 ani după eveniment;
--   • `email_log`: 1 an de la trimitere.
--
-- Migrarea doar creează funcția. Nimic nu se șterge până la armarea din
-- `supabase-cron-termene-ARM.sql`. Se poate rula de mai multe ori.
--
-- Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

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

  -- Dezabonarea e a persoanei și stă pe înscrierile ei. Trece pe cele care rămân,
  -- altfel ar primi iar anunțuri după ce pleacă rândul vechi.
  update runlift.registrations r set dezabonat_la = v.dezabonat_la
    from (select lower(btrim(email)) as cheie, min(dezabonat_la) as dezabonat_la
            from runlift.registrations
           where editie = any(v_editii) and dezabonat_la is not null
           group by 1) v
   where lower(btrim(r.email)) = v.cheie and r.dezabonat_la is null and r.editie <> all(v_editii);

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
  update runlift.admin_events set detaliu = detaliu - 'nume' - 'email'
   where detaliu ?| array['nume', 'email'] and detaliu->>'editie' = any(v_editii::text[]);

  delete from runlift.email_log where created_at <= now() - interval '1 year';
  get diagnostics v_emailuri = row_count;

  return jsonb_build_object('registrations', v_inscrieri, 'registrations_backup', v_copii,
    'event_waitlist', v_asteptare, 'member_event_signups', v_conturi, 'email_log', v_emailuri);
end $$;

-- O pornește numai cron-ul, ca proprietar al bazei.
revoke all on function runlift.sterge_la_termen() from public, anon, authenticated, service_role;

commit;
