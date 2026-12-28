-- Organizatorul scrie sau corectează ziua de naștere a oricui din ecranul Oameni.
--  • Pentru un membru, data ajunge unde o pune și „Zi de naștere” din Membri, deci
--    rămâne una singură. Urările le pornește numai membrul, din bot.
--  • Cine a fost doar la evenimente n-are fișă, deci data stă lângă înscrierile lui.
--    Ce a scris omul la înscriere nu se schimbă. Dispare odată cu înscrierea.
-- Se poate rula de mai multe ori, după supabase-migration-oameni.sql. Ordine și întoarcere: MIGRATIONS.md.
begin;
set local lock_timeout = '3s';

create table if not exists runlift.registration_birthdays (
  registration_id uuid primary key references runlift.registrations(id) on delete cascade,
  day integer not null,
  month integer not null,
  year integer,
  set_at timestamptz not null default now()
);
alter table runlift.registration_birthdays enable row level security;
revoke all on table runlift.registration_birthdays from public, anon, authenticated, service_role;

-- Corpul din supabase-migration-oameni.sql, plus data organizatorului, anul și cine primește urări.
create or replace function runlift.admin_oameni(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return jsonb_build_object(
    'inscrieri', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'nume', r.nume, 'email', lower(btrim(r.email)), 'telefon', r.telefon,
        'nastere', r.data_nasterii, 'editie', r.editie, 'membru', l.member_id,
        'zi_organizator', case when z.registration_id is not null
          then jsonb_build_object('zi', z.day, 'luna', z.month, 'an', z.year) end,
        -- Înscrierea trimisă din contul de pe site al unui om din grup.
        'din_cont', (select d.member_id from runlift.member_event_signups s
          join runlift.member_dashboards d on d.user_id=s.user_id
          where s.edition=r.editie and s.email=lower(btrim(r.email)) and d.member_id is not null
          order by s.created_at limit 1)
      ) order by r.created_at, r.id)
      from runlift.registrations r left join runlift.registration_members l on l.registration_id=r.id
      left join runlift.registration_birthdays z on z.registration_id=r.id
      where r.deleted_at is null), '[]'),
    'zile_grup', coalesce((
      select jsonb_agg(jsonb_build_object('membru', m.id, 'zi', p.day, 'luna', p.month,
        'an', extract(year from p.birth_date)::integer) order by m.id)
      from public.members m join public.telegram_birthday_preferences p on p.telegram_user_id=m.telegram_user_id
      where p.day is not null), '[]'),
    -- Cine a pornit urările, chiar dacă data lipsește încă.
    'cu_urari', coalesce((
      select jsonb_agg(m.id order by m.id)
      from public.members m join public.telegram_birthday_preferences p on p.telegram_user_id=m.telegram_user_id
      where p.enabled), '[]')
  );
end $$;

-- `p_zi` gol șterge data scrisă de organizator sau pe cea a membrului. `p_membru` și `p_era`
-- (data din fișa membrului) sunt cele de pe ecran: dacă altcineva a schimbat legătura, sau
-- membrul și-a scris singur ziua între timp, refuză.
create or replace function runlift.admin_oameni_zi_nastere(
  p_token uuid, p_inscrieri uuid[], p_membru uuid, p_era jsonb, p_zi integer, p_luna integer, p_an integer
) returns void language plpgsql security definer set search_path to '' as $$
declare
  v_telegram bigint;
  v_cate int;
  v_acum jsonb;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if public.telegram_birthday_date_valid(p_zi, p_luna) is not true
    or (p_an is not null and (p_zi is null or p_an not between 1900 and 2100)) then raise exception 'birthday_invalid'; end if;
  -- 29 februarie numai în anii care o au; nimeni nu se naște în viitor.
  if p_an is not null and (
    extract(day from make_date(p_an, p_luna, 1) + interval '1 month - 1 day') < p_zi
    or make_date(p_an, p_luna, 1) + (p_zi - 1) > (now() at time zone 'Europe/Chisinau')::date
  ) then raise exception 'birthday_invalid'; end if;

  if p_membru is not null then
    select telegram_user_id into v_telegram from public.members where id=p_membru for update;
    if not found then raise exception 'membru_inexistent'; end if;
  end if;
  select count(*) into v_cate from runlift.registrations where id=any(p_inscrieri) and deleted_at is null;
  if v_cate<>(select count(distinct x) from unnest(p_inscrieri) x) then raise exception 'inscriere_inexistenta'; end if;
  if v_cate=0 and p_membru is null then raise exception 'inscriere_inexistenta'; end if;
  if v_cate=0 and v_telegram is null then raise exception 'fara_telegram'; end if;
  if exists(select from runlift.registration_members where registration_id=any(p_inscrieri) and member_id is distinct from p_membru)
    or (p_membru is not null and v_cate>0
      and not exists(select from runlift.registration_members where registration_id=any(p_inscrieri) and member_id=p_membru))
    then raise exception 'inscriere_legata'; end if;
  if v_telegram is not null then
    select jsonb_build_object('zi', day, 'luna', month, 'an', extract(year from birth_date)::integer) into v_acum
      from public.telegram_birthday_preferences where telegram_user_id=v_telegram and day is not null for update;
    if v_acum is distinct from nullif(p_era, 'null') then raise exception 'zi_schimbata'; end if;
  end if;

  if v_telegram is null and p_zi is not null then
    insert into runlift.registration_birthdays(registration_id, day, month, year)
      select distinct x, p_zi, p_luna, p_an from unnest(p_inscrieri) x
      on conflict (registration_id) do update set day=excluded.day, month=excluded.month, year=excluded.year, set_at=now();
  else
    delete from runlift.registration_birthdays where registration_id=any(p_inscrieri);
  end if;
  -- Fără o dată de șters, membrul își poate lua în continuare ziua din profilul Telegram.
  if v_telegram is not null and (p_zi is not null or v_acum is not null) then
    perform runlift.admin_sala_set_birthday(p_token, p_membru, v_telegram, p_zi, p_luna);
    update public.telegram_birthday_preferences set birth_date=make_date(p_an, p_luna, p_zi) where telegram_user_id=v_telegram;
  end if;
  perform runlift.sala_jurnal(p_token, 'sala_oameni_zi_nastere', jsonb_build_object('membru', p_membru, 'inscrieri', p_inscrieri));
end $$;

revoke all on function runlift.admin_oameni_zi_nastere(uuid,uuid[],uuid,jsonb,integer,integer,integer)
  from public, anon, authenticated, service_role;
grant execute on function runlift.admin_oameni_zi_nastere(uuid,uuid[],uuid,jsonb,integer,integer,integer)
  to anon, authenticated, service_role;

commit;
