-- Ecranul Oameni din admin: cine s-a înscris la evenimente și cine e în grupul
-- Telegram, legați între ei de organizator.
--  • Legătura stă pe înscriere, nu pe email: soții s-au înscris unul pe altul cu
--    adresele amestecate, iar o adresă nu e mereu un singur om.
--  • Dispare odată cu înscrierea sau cu membrul, deci nu păstrează date peste termen.
--  • Ziua de naștere din înscriere se arată numai în admin. Nu ajunge în
--    `telegram_birthday_preferences`, deci botul nu felicită pe nimeni din cauza ei.
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;
-- Cheile străine blochează o clipă scrierile în `registrations` și `members`. Dacă
-- nu se poate imediat, migrarea cade și se reia, în loc să țină pe loc înscrierile.
set local lock_timeout = '3s';

create table if not exists runlift.registration_members (
  registration_id uuid primary key references runlift.registrations(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  linked_at timestamptz not null default now()
);
create index if not exists registration_members_member_idx on runlift.registration_members(member_id);
alter table runlift.registration_members enable row level security;
revoke all on table runlift.registration_members from public, anon, authenticated, service_role;

create or replace function runlift.admin_oameni(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return jsonb_build_object(
    'inscrieri', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'nume', r.nume, 'email', lower(btrim(r.email)), 'telefon', r.telefon,
        'nastere', r.data_nasterii, 'editie', r.editie, 'membru', l.member_id,
        -- Înscrierea trimisă din contul de pe site al unui om din grup.
        'din_cont', (select d.member_id from runlift.member_event_signups s
          join runlift.member_dashboards d on d.user_id=s.user_id
          where s.edition=r.editie and s.email=lower(btrim(r.email)) and d.member_id is not null
          order by s.created_at limit 1)
      ) order by r.created_at, r.id)
      from runlift.registrations r left join runlift.registration_members l on l.registration_id=r.id
      where r.deleted_at is null), '[]'),
    'zile_grup', coalesce((
      select jsonb_agg(jsonb_build_object('membru', m.id, 'zi', p.day, 'luna', p.month) order by m.id)
      from public.members m join public.telegram_birthday_preferences p on p.telegram_user_id=m.telegram_user_id
      where p.day is not null), '[]')
  );
end $$;

-- O înscriere legată de altcineva se dezleagă întâi, ca doi organizatori să nu-și
-- schimbe unul altuia alegerea fără să vadă.
create or replace function runlift.admin_leaga_inscrieri(p_token uuid, p_inscrieri uuid[], p_membru uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_cate int;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  perform from public.members where id=p_membru for share;
  if not found then raise exception 'membru_inexistent'; end if;
  select count(*) into v_cate from runlift.registrations where id=any(p_inscrieri) and deleted_at is null;
  if v_cate=0 or v_cate<>(select count(distinct x) from unnest(p_inscrieri) x) then raise exception 'inscriere_inexistenta'; end if;
  insert into runlift.registration_members(registration_id,member_id)
    select distinct x, p_membru from unnest(p_inscrieri) x on conflict (registration_id) do nothing;
  if exists(select from runlift.registration_members where registration_id=any(p_inscrieri) and member_id<>p_membru)
    then raise exception 'inscriere_legata'; end if;
  perform runlift.sala_jurnal(p_token, 'sala_oameni_legare', jsonb_build_object('membru', p_membru, 'inscrieri', p_inscrieri));
end $$;

-- `p_membru` e cel de pe ecran. Dacă altcineva a legat între timp înscrierea de alt membru, refuză.
create or replace function runlift.admin_dezleaga_inscrieri(p_token uuid, p_inscrieri uuid[], p_membru uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  delete from runlift.registration_members where registration_id=any(p_inscrieri) and member_id=p_membru;
  if exists(select from runlift.registration_members where registration_id=any(p_inscrieri))
    then raise exception 'inscriere_legata'; end if;
  perform runlift.sala_jurnal(p_token, 'sala_oameni_dezlegare', jsonb_build_object('membru', p_membru, 'inscrieri', p_inscrieri));
end $$;

revoke all on function runlift.admin_oameni(uuid), runlift.admin_leaga_inscrieri(uuid,uuid[],uuid),
  runlift.admin_dezleaga_inscrieri(uuid,uuid[],uuid)
  from public, anon, authenticated, service_role;
grant execute on function runlift.admin_oameni(uuid), runlift.admin_leaga_inscrieri(uuid,uuid[],uuid),
  runlift.admin_dezleaga_inscrieri(uuid,uuid[],uuid)
  to anon, authenticated, service_role;

-- Corpul din instantaneu, plus mutarea înscrierilor legate pe membrul păstrat.
create or replace function runlift.admin_sala_uneste(p_token uuid, p_pastrat uuid, p_eliminat uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'runlift'
as $function$
declare
  v_nume text;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_pastrat is null or p_eliminat is null or p_pastrat = p_eliminat then raise exception 'acelasi_membru'; end if;
  select full_name into v_nume from public.members where id = p_eliminat;
  if v_nume is null or not exists (select 1 from public.members where id = p_pastrat) then
    raise exception 'membru_inexistent';
  end if;

  -- O legare pornită în același timp termină întâi, ca mutarea s-o vadă.
  perform 1 from public.members where id in (p_pastrat, p_eliminat) order by id for update;
  update registration_members set member_id = p_pastrat where member_id = p_eliminat;
  perform public.merge_members(p_pastrat, p_eliminat);

  perform sala_jurnal(p_token, 'sala_unire',
    jsonb_build_object('pastrat', p_pastrat, 'eliminat', p_eliminat, 'nume_eliminat', v_nume));
end;
$function$;

commit;
