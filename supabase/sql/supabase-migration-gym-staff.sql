-- Accesul gym-app la membri și plăți, numai pentru conturile numite.
--
-- Până acum, orice cont din Supabase Auth putea citi și schimba `public.members`
-- și `public.payments`; îl oprea doar înregistrarea închisă. De acum, contul
-- trebuie să fie în `public.gym_staff`.
--
-- Conturile care există la prima rulare intră în listă, deci gym-app merge ca
-- înainte. Conturile legate de un profil de sportiv nu intră. A doua rulare nu mai
-- adaugă pe nimeni.
--
-- Atinge `payments`, altfel lăsat în pace, la cererea organizatorului
-- (25 decembrie 2026). Botul și funcțiile `runlift.admin_sala_*` nu depind de
-- politicile de aici.
--
-- NU ajunge pentru `supabase-migration-member-activation.sql`: aceea cere ca
-- `authenticated` să nu aibă niciun drept pe cele două tabele, adică oprirea
-- gym-app. Verificarea de acolo rămâne cum e.
--
-- Verificarea și întoarcerea: `MIGRATIONS.md`.
begin;

do $$
begin
  if to_regclass('public.gym_staff') is null then
    create table public.gym_staff (
      user_id uuid primary key references auth.users(id) on delete cascade,
      adaugat_la timestamptz not null default now()
    );
    insert into public.gym_staff (user_id) select u.id from auth.users u
     where not exists (select from runlift.member_accounts m where m.auth_id = u.id);
  end if;
end $$;

-- Lista se schimbă numai din SQL Editor.
alter table public.gym_staff enable row level security;
revoke all on table public.gym_staff from public, anon, authenticated, service_role;

create or replace function public.is_gym_staff() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select from public.gym_staff where user_id = auth.uid())
$$;
revoke all on function public.is_gym_staff() from public, anon, authenticated, service_role;
grant execute on function public.is_gym_staff() to authenticated;

drop policy if exists "Authenticated read members" on public.members;
drop policy if exists "Authenticated write members" on public.members;
drop policy if exists "Authenticated read payments" on public.payments;
drop policy if exists "Authenticated write payments" on public.payments;
drop policy if exists "Gym staff members" on public.members;
drop policy if exists "Gym staff payments" on public.payments;

create policy "Gym staff members" on public.members for all to authenticated
  using ((select public.is_gym_staff())) with check ((select public.is_gym_staff()));
create policy "Gym staff payments" on public.payments for all to authenticated
  using ((select public.is_gym_staff())) with check ((select public.is_gym_staff()));

-- Drepturile implicite Supabase includ TRUNCATE, care ocolește RLS.
revoke all on table public.members, public.payments, public.monthly_summary from public, anon, authenticated;
grant select, insert, update, delete on table public.members, public.payments to authenticated;
grant select on table public.monthly_summary to authenticated;

commit;
