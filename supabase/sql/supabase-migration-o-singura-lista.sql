-- Un om e la o ediție într-o singură listă: la participanți sau în așteptare.
--
-- Locul are întâietate. Cine primește un loc (de pe site, adăugat sau readus din
-- admin, sau cu emailul corectat) iese din așteptare. Cine îl cedează iese și el,
-- înainte ca `auto_promote_from_waitlist` să aleagă pe următorul: un rând vechi
-- l-ar fi reînscris. Rândul de pe listă se șterge logic, iar jurnalul primește
-- `scos_din_asteptare`, pe care adminul îl arată la „Activitate recentă”.
--
-- `admin_undelete_waitlist` nu readuce pe cine are loc, iar pe o listă plină cine
-- e deja pe ea află asta, nu `waitlist_full`.
--
-- Recreează `admin_undelete_waitlist` și `event_waitlist_cap` (peste
-- `supabase-migration-loc-deja-luat.sql`): înainte de aplicare, compară corpurile
-- live cu cele din `MIGRATIONS.md`. Nu schimbă și nu șterge niciun rând. Se poate
-- rula de mai multe ori. Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

create or replace function runlift.registrations_scoate_din_asteptare()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'runlift'
as $function$
declare v_w runlift.event_waitlist;
begin
  -- O editare care nu schimbă nici adresa, nici starea locului nu mută pe nimeni.
  if tg_op = 'UPDATE' then
    if (old.deleted_at is null) = (new.deleted_at is null) and lower(old.email) = lower(new.email) then
      return null;
    end if;
  end if;

  update event_waitlist set deleted_at = now()
   where editie = new.editie and lower(email) = lower(new.email) and deleted_at is null
  returning * into v_w;

  if v_w.id is not null then
    insert into admin_events (tip, detaliu)
    values ('scos_din_asteptare', jsonb_build_object(
      'id', v_w.id, 'nume', v_w.nume, 'email', lower(trim(v_w.email)), 'editie', v_w.editie));
  end if;
  return null;
end;
$function$;

-- Trigger-ul rulează fără drept de execuție; funcția nu e de chemat de nimeni.
revoke all on function runlift.registrations_scoate_din_asteptare() from public, anon, authenticated, service_role;

-- Loc primit. Amânat la commit: promovările își șterg singure rândul de pe listă în
-- aceeași tranzacție, deci pentru ele aici nu mai e nimic de scos sau de scris.
drop trigger if exists registrations_asteptare_loc_trg on runlift.registrations;
create constraint trigger registrations_asteptare_loc_trg
  after insert or update of email, deleted_at on runlift.registrations
  deferrable initially deferred
  for each row when (new.deleted_at is null)
  execute function runlift.registrations_scoate_din_asteptare();

-- Loc cedat. Imediat, iar numele îl pune înaintea lui `registrations_autopromote_trg`
-- (Postgres rulează trigger-ele în ordinea alfabetică).
drop trigger if exists registrations_asteptare_renuntare_trg on runlift.registrations;
create trigger registrations_asteptare_renuntare_trg
  after update of deleted_at on runlift.registrations
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function runlift.registrations_scoate_din_asteptare();

create or replace function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text; v_count int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  select editie, nume, email into v_ed, v_nume, v_email
    from event_waitlist where id = p_id and deleted_at is not null;
  if v_ed is null then raise exception 'not_found'; end if;
  if v_ed <> current_event_edition() then raise exception 'edition_archived'; end if;

  -- Locul are întâietate. Stă înaintea plafonului, ca organizatorul să afle că omul
  -- are loc și când lista e plină; `p_force` trece doar peste plafon.
  if exists (
    select 1 from registrations
     where editie = v_ed and lower(email) = lower(v_email) and deleted_at is null
  ) then
    raise exception 'duplicate_email';
  end if;

  if not p_force then
    select count(*) into v_count
      from event_waitlist where editie = v_ed and deleted_at is null;
    if v_count >= waitlist_cap() then raise exception 'waitlist_full'; end if;
  end if;

  if exists (
    select 1 from event_waitlist
     where editie = v_ed and lower(email) = lower(v_email)
       and deleted_at is null and id <> p_id
  ) then
    raise exception 'duplicate_email';
  end if;

  update event_waitlist set deleted_at = null where id = p_id;

  insert into admin_events (tip, detaliu)
  values ('admin_undelete_waitlist', jsonb_build_object(
    'id', p_id, 'nume', v_nume, 'email', v_email, 'editie', v_ed, 'fortat', p_force));
end;
$function$;

create or replace function runlift.event_waitlist_cap()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'runlift'
as $function$
begin
  -- Înaintea plafonului: cine are loc află asta și când lista e plină. Cât evenimentul
  -- nu e publicat, întrebarea nu se pune: `waitlist_forteaza_editia`, care vine după,
  -- răspunde `registration_closed`.
  if runlift.public_config() is not null and exists (
    select 1 from registrations
     where editie = new.editie and lower(email) = lower(new.email) and deleted_at is null
  ) then
    raise exception 'duplicate_email' using errcode = 'unique_violation';
  end if;
  if (select count(*) from event_waitlist
       where editie = new.editie and deleted_at is null) >= waitlist_cap() then
    -- Numai aici: cât mai e loc pe listă, emailul dublat îl oprește indexul. Textul e al
    -- indexului, fiindcă după el spune site-ul „Ești deja pe lista de așteptare”.
    if runlift.public_config() is not null and exists (
      select 1 from event_waitlist
       where editie = new.editie and lower(email) = lower(new.email) and deleted_at is null
    ) then
      raise exception 'duplicate key value violates unique constraint "event_waitlist_email_editie_key"'
        using errcode = 'unique_violation';
    end if;
    raise exception 'waitlist_full';
  end if;
  return new;
end;
$function$;

commit;
