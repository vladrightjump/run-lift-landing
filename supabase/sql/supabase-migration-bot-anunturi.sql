-- Anunțurile botului în grup care trebuie să plece o singură dată:
-- pragurile atinse (10, 25, 50… antrenamente) și rezumatul lunar.
--
-- Botul scrie întâi cheia (`milestone:<membru>:<prag>`, `recap:YYYY-MM`) și abia
-- apoi trimite mesajul; o cheie existentă înseamnă „s-a trimis deja sau e pe
-- drum". Așa, o repornire sau un deploy nu dublează niciun anunț.
--
-- Până la aplicare, botul sare peste cele două anunțuri (nu are unde să le
-- rezerve). /eu și /prezenta nu depind de migrare.
--
-- Doar un tabel nou, fără funcții și fără drepturi pentru anon/authenticated:
-- îl folosește numai botul, cu cheia de service. Se poate rula de mai multe ori.
--
-- ÎNTOARCERE: drop table public.bot_announcements;
begin;

create table if not exists public.bot_announcements (
  key text primary key check (length(key) between 1 and 120),
  kind text not null check (kind in ('milestone', 'monthly_recap')),
  claimed_at timestamptz not null default now(),
  outcome text not null default 'unknown' check (outcome in ('unknown', 'sent', 'failed'))
);

alter table public.bot_announcements enable row level security;
revoke all on table public.bot_announcements from public, anon, authenticated;
grant select, insert, update on table public.bot_announcements to service_role;

commit;
