-- Un om e la o ediție într-o singură listă: la participanți sau în așteptare.
--
-- Locul are întâietate. Cine primește un loc (de pe site, adăugat sau readus din
-- admin, sau cu emailul corectat) iese din așteptare. Cine îl cedează iese și el,
-- înainte ca `auto_promote_from_waitlist` să aleagă pe următorul: un rând vechi
-- l-ar fi reînscris. Rândul de pe listă se șterge logic, iar jurnalul primește
-- `scos_din_asteptare`, pe care adminul îl arată la „Activitate recentă”.
--
-- O corectură de email în admin nu e o cedare. Rândul scos fiindcă editarea a pus
-- adresa lui pe o înscriere se întoarce când adresa e schimbată din nou, la rândul
-- lui vechi, dacă lista nu e plină; cu un loc liber, urcă următorul, ca după o
-- cedare. Nu se întoarce dacă omul și-a primit între timp locul cu adresa aceea.
--
-- `admin_undelete_waitlist` nu readuce pe cine are loc, iar pe o listă plină cine
-- e deja pe ea află asta, nu `waitlist_full`.
--
-- Un singur lacăt, luat înaintea oricărui rând și ținut până la commit: înscrierea
-- îl ia partajat, orice altă scriere în cele două liste exclusiv. Altfel înscrierea
-- și promovarea automată se blochează una pe alta, iar două scrieri simultane cu
-- același email, una pe fiecare listă, nu se văd. Înscrierile nu se așteaptă între ele.
--
-- Recreează `admin_undelete_waitlist` și `event_waitlist_cap` (peste
-- `supabase-migration-loc-deja-luat.sql`): înainte de aplicare, compară corpurile
-- live cu cele din `MIGRATIONS.md`. Nu schimbă și nu șterge niciun rând. Se poate
-- rula de mai multe ori. Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

-- Pe instrucțiune, nu pe rând: la un UPDATE, rândul se blochează înaintea
-- trigger-elor de rând, iar ordinea „lacăt, apoi rânduri” s-ar strica.
create or replace function runlift.liste_pe_rand()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  -- Scrisul dintr-un alt trigger de pe liste (promovare, scoatere, întoarcere) merge
  -- sub lacătul celui care l-a pornit. Cerut aici din nou, două înscrieri ar vrea să
  -- treacă deodată de la partajat la exclusiv și s-ar bloca.
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_table_name = 'registrations' and tg_op = 'INSERT' then
    perform pg_advisory_xact_lock_shared(hashtextextended('runlift.liste', 0));
  else
    perform pg_advisory_xact_lock(hashtextextended('runlift.liste', 0));
  end if;
  return null;
end;
$function$;

revoke all on function runlift.liste_pe_rand() from public, anon, authenticated, service_role;

drop trigger if exists registrations_pe_rand_trg on runlift.registrations;
create trigger registrations_pe_rand_trg
  before insert or update on runlift.registrations
  for each statement execute function runlift.liste_pe_rand();

drop trigger if exists event_waitlist_pe_rand_trg on runlift.event_waitlist;
create trigger event_waitlist_pe_rand_trg
  before insert or update on runlift.event_waitlist
  for each statement execute function runlift.liste_pe_rand();

create or replace function runlift.registrations_scoate_din_asteptare()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'runlift'
as $function$
declare
  v_w         runlift.event_waitlist;
  v_tip       text;
  v_corectura boolean := false;
begin
  if tg_op = 'UPDATE' then
    -- O editare care nu schimbă nici adresa, nici starea locului nu mută pe nimeni.
    if (old.deleted_at is null) = (new.deleted_at is null) and lower(old.email) = lower(new.email) then
      return null;
    end if;
    -- Adresa schimbată pe un loc care rămâne: singura ieșire care se poate dovedi greșită.
    v_corectura := old.deleted_at is null and new.deleted_at is null;
  end if;

  -- Omul și-a primit locul cu adresa asta (înscriere, adăugare, readucere, promovare):
  -- o editare mai veche a altei înscrieri nu-l mai întoarce. Readucerea aceleiași
  -- înscrieri nu se numără, ca „Anulează” și apoi corectura să meargă.
  if not v_corectura and new.deleted_at is null then
    update admin_events set detaliu = detaliu - 'inscriere'
     where tip = 'scos_din_asteptare' and detaliu->>'inscriere' <> new.id::text
       and detaliu->>'editie' = new.editie::text and detaliu->>'email' = lower(trim(new.email));
  end if;

  update event_waitlist set deleted_at = now()
   where editie = new.editie and lower(email) = lower(new.email) and deleted_at is null
  returning * into v_w;

  if v_w.id is not null then
    insert into admin_events (tip, detaliu)
    values ('scos_din_asteptare', jsonb_build_object(
      'id', v_w.id, 'nume', v_w.nume, 'email', lower(trim(v_w.email)), 'editie', v_w.editie,
      -- `cedat`: ieșirea vine dintr-un loc cedat, deci adminul n-o mai anunță separat.
      'cedat', new.deleted_at is not null)
      -- `inscriere`: editarea cărei înscrieri l-a scos, ca s-o poată întoarce tot ea.
      || case when v_corectura then jsonb_build_object('inscriere', new.id) else '{}'::jsonb end);
  end if;

  if not v_corectura then return null; end if;

  -- Rândul scos de înscrierea asta, cât e încă șters de atunci (aceeași tranzacție, deci
  -- aceeași oră): unul șters apoi de organizator nu se mai întoarce.
  select w.* into v_w
    from admin_events e
    join event_waitlist w on w.id = (e.detaliu->>'id')::uuid and w.deleted_at = e.created_at
   where e.tip = 'scos_din_asteptare' and e.detaliu->>'inscriere' = new.id::text
     and w.editie = new.editie and lower(w.email) = lower(old.email);
  if not found then return null; end if;

  if (select count(*) from event_waitlist
       where editie = v_w.editie and deleted_at is null) < waitlist_cap() then
    -- Semnul pentru `event_waitlist_intoarcere_trg`: promovare numai la întoarcerea asta.
    perform set_config('runlift.intoarcere', '1', true);
    update event_waitlist set deleted_at = null where id = v_w.id;
    perform set_config('runlift.intoarcere', '', true);
    v_tip := 'readus_in_asteptare';
  else
    v_tip := 'nereadus_in_asteptare';
  end if;
  insert into admin_events (tip, detaliu)
  values (v_tip, jsonb_build_object(
    'id', v_w.id, 'nume', v_w.nume, 'email', lower(trim(v_w.email)), 'editie', v_w.editie));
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

-- Rândul întors, cu un loc rămas liber cât a fost scos: urcă următorul de pe listă,
-- cu aceeași funcție ca după o cedare. Readucerea din admin rămâne fără promovare.
drop trigger if exists event_waitlist_intoarcere_trg on runlift.event_waitlist;
create trigger event_waitlist_intoarcere_trg
  after update of deleted_at on runlift.event_waitlist
  for each row when (old.deleted_at is not null and new.deleted_at is null
                     and current_setting('runlift.intoarcere', true) = '1')
  execute function runlift.auto_promote_from_waitlist();

create or replace function runlift.admin_undelete_waitlist(p_token uuid, p_id uuid, p_force boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
declare v_ed smallint; v_nume text; v_email text; v_count int;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  -- Lacătul scrierilor din cele două liste, luat aici: verificarea locului vine înaintea
  -- primei scrieri, deci altfel n-ar vedea o înscriere aflată pe drum.
  perform pg_advisory_xact_lock(hashtextextended('runlift.liste', 0));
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
