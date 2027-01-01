-- Cine are deja loc la o ediție află asta și nu ajunge și pe lista ei de așteptare.
--
-- La eveniment plin, `registrations_guard` refuza cu `event_full` înainte ca indexul
-- de unicitate să vadă emailul, iar site-ul muta omul singur pe lista de așteptare,
-- care nu se uita în `registrations`. Se întâmpla celui care lua ultimul loc, pierdea
-- răspunsul și trimitea din nou.
--
-- Amândouă refuză acum cu `duplicate_email` și codul de unicitate (409), pe care
-- site-ul îl arată deja ca „Există deja o înscriere cu acest email.”.
--
-- Recreează `registrations_guard()` și `event_waitlist_cap()`: înainte de aplicare,
-- compară corpurile live cu instantaneul. Nu atinge niciun rând. Se poate rula de
-- mai multe ori. Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

create or replace function runlift.registrations_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'runlift'
as $function$
declare
  v_cap      int;
  v_deadline timestamptz;
  v_count    int;
begin
  if coalesce(current_setting('runlift.guard_bypass', true), '') = '1' then
    return new;
  end if;

  if new.editie <> current_event_edition() then
    return new;
  end if;

  select value::timestamptz into v_deadline
    from app_config where key = 'registration_deadline';
  if v_deadline is not null and now() > v_deadline then
    raise exception 'registration_closed';
  end if;

  select coalesce((select value::int from app_config where key = 'event_capacity'), 20)
    into v_cap;
  select count(*) into v_count
    from registrations where editie = new.editie and deleted_at is null;
  if v_count >= v_cap then
    -- Numai aici: cu locuri libere, emailul dublat îl oprește indexul, ca până acum.
    if exists (
      select 1 from registrations
       where editie = new.editie and lower(email) = lower(new.email) and deleted_at is null
    ) then
      raise exception 'duplicate_email' using errcode = 'unique_violation';
    end if;
    raise exception 'event_full';
  end if;

  return new;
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
    raise exception 'waitlist_full';
  end if;
  return new;
end;
$function$;

commit;
