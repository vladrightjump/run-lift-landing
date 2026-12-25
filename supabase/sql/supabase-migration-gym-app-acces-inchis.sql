-- Închide accesul gym-app la `members` și `payments`.
--
-- Gym-app nu mai e folosit. Cele patru politici „Authenticated …" lăsau ORICE
-- cont autentificat din proiect să citească și să schimbe membrii și plățile, iar
-- `anon` avea și el drepturi pe tabele. Migrarea șterge politicile și ia toate
-- drepturile rolurilor `anon` și `authenticated` pe cele două tabele. Botul și
-- funcțiile Edge lucrează cu cheia de service, deci nu le atinge. Datele din
-- `payments` rămân neschimbate.
--
-- Fără ea, conturile de membri nu se pot activa: un membru autentificat ar
-- vedea toți ceilalți membri și toate plățile. De aceea
-- `supabase-migration-member-activation.sql` se oprește până când migrarea
-- aceasta e aplicată.
--
-- Dacă înainte s-a aplicat `supabase-migration-gym-staff.sql` (accesul numai
-- pentru conturile din `public.gym_staff`), migrarea aceasta șterge și politicile
-- ei și ia drepturile pe `monthly_summary`: la oprirea gym-app nu mai are nimeni
-- nevoie de ele. Tabelul `gym_staff` rămâne, fără niciun efect.
--
-- ORDINE: întâi se opresc înregistrările noi în Supabase Dashboard
-- (Authentication), apoi se aplică migrarea, apoi member-activation.
--
-- Se poate rula de mai multe ori.
--
-- ÎNTOARCERE (politicile și drepturile din supabase/schema/sala.sql):
--   grant select, insert, update, delete on table public.members, public.payments to anon, authenticated;
--   create policy "Authenticated read members" on public.members as permissive for select to authenticated using (true);
--   create policy "Authenticated write members" on public.members as permissive for all to authenticated using (true) with check (true);
--   create policy "Authenticated read payments" on public.payments as permissive for select to authenticated using (true);
--   create policy "Authenticated write payments" on public.payments as permissive for all to authenticated using (true) with check (true);
begin;

drop policy if exists "Authenticated read members" on public.members;
drop policy if exists "Authenticated write members" on public.members;
drop policy if exists "Authenticated read payments" on public.payments;
drop policy if exists "Authenticated write payments" on public.payments;
drop policy if exists "Gym staff members" on public.members;
drop policy if exists "Gym staff payments" on public.payments;

revoke all on table public.members, public.payments from public, anon, authenticated;
revoke all on table public.monthly_summary from public, anon, authenticated;

commit;
