-- Siguranța botului: o comandă de organizator se execută o singură dată.
--
-- Telegram poate trimite același update de două ori, inclusiv după o repornire
-- a botului. Pe un update de la un organizator, botul scrie întâi `update_id`
-- aici; o cheie existentă înseamnă „s-a tratat deja", iar botul nu mai face
-- nimic. Voturile nu trec pe aici: se pot relua fără efect.
--
-- Până la aplicare, botul tratează fiecare livrare ca azi. Rândurile vechi
-- rămân până la ștergerea la termen din BACKLOG.md.
--
-- Doar un tabel nou, fără funcții și fără drepturi pentru anon/authenticated:
-- îl folosește numai botul, cu cheia de service. Se poate rula de mai multe ori.
--
-- ÎNTOARCERE: drop table public.bot_seen_updates;
begin;

create table if not exists public.bot_seen_updates (
  update_id bigint primary key,
  seen_at timestamptz not null default now()
);

alter table public.bot_seen_updates enable row level security;
revoke all on table public.bot_seen_updates from public, anon, authenticated;
grant select, insert on table public.bot_seen_updates to service_role;

commit;
