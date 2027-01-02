-- Ultimul loc îl primește un singur om.
--
-- `registrations_guard` numără locurile ocupate fără să vadă o înscriere încă
-- necomisă, iar sub lacătul partajat din `supabase-migration-o-singura-lista.sql`
-- înscrierile nu se așteptau între ele: două pentru ultimul loc intrau amândouă.
-- Lacătul `runlift.liste` se ia acum exclusiv la orice scriere în cele două liste,
-- deci înscrierile stau la rând și fiecare numără după ce a comis cea dinainte.
--
-- `admin_add_registration` și `admin_undelete_registration` numără înaintea primei
-- scrieri, deci iau lacătul ele, înaintea numărătorii.
--
-- Cere `o_singura_lista`, aplicată. Recreează `liste_pe_rand` și cele două funcții
-- de admin: înainte de aplicare, compară corpurile live cu cele din `MIGRATIONS.md`.
-- Nu schimbă și nu șterge niciun rând. Se poate rula de mai multe ori.
-- Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

create or replace function runlift.liste_pe_rand()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  -- Scrisul dintr-un alt trigger de pe liste (promovare, scoatere, întoarcere) merge
  -- sub lacătul celui care l-a pornit.
  if pg_trigger_depth() > 1 then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('runlift.liste', 0));
  return null;
end;
$function$;

revoke all on function runlift.liste_pe_rand() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION runlift.admin_add_registration(p_token uuid, p_nume text, p_telefon text, p_email text, p_force boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_id uuid; v_cap int; v_count int; v_ed smallint := current_event_edition();
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;

  -- Înaintea numărătorii: altfel o înscriere aflată pe drum nu se vede.
  perform pg_advisory_xact_lock(hashtextextended('runlift.liste', 0));

  if not p_force then
    select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
      into v_cap;
    select count(*) into v_count
      from registrations where editie = v_ed and deleted_at is null;
    if v_count >= v_cap then raise exception 'event_full'; end if;
  end if;

  perform set_config('runlift.guard_bypass', '1', true);
  insert into registrations (nume, telefon, email, acord, editie)
  values (trim(p_nume), trim(p_telefon), lower(trim(p_email)), true, v_ed)
  returning id into v_id;

  insert into admin_events (tip, detaliu)
  values ('admin_add', jsonb_build_object(
    'id', v_id, 'nume', trim(p_nume), 'email', lower(trim(p_email)),
    'editie', v_ed, 'fortat', p_force));

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION runlift.admin_undelete_registration(p_token uuid, p_id uuid, p_force boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text; v_cap int; v_count int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  -- Înaintea numărătorii: altfel o înscriere aflată pe drum nu se vede.
  perform pg_advisory_xact_lock(hashtextextended('runlift.liste', 0));
  select editie, nume, email into v_ed, v_nume, v_email
    from registrations where id = p_id and deleted_at is not null;
  if v_ed is null then return; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  if not p_force then
    select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
      into v_cap;
    select count(*) into v_count
      from registrations where editie = v_ed and deleted_at is null;
    if v_count >= v_cap then raise exception 'event_full'; end if;
  end if;

  if exists (
    select 1 from registrations
     where editie = v_ed and lower(email) = lower(v_email)
       and deleted_at is null and id <> p_id
  ) then
    raise exception 'duplicate_email';
  end if;

  update registrations set deleted_at = null where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_undelete', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed, 'fortat', p_force));
end;
$function$;

commit;
