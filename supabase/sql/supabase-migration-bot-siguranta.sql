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
-- A doua parte: o comandă din coada `bot_actions` se execută cel mult o dată.
--
-- Botul poate cădea între trimiterea unei comenzi din coadă și salvarea
-- stării ei; la tic-ul următor ar trimite-o din nou. Acum o preia întâi prin
-- `bot_claim_actions`, care scrie `claimed_at` pe rândurile `pending`, și o
-- încheie prin `bot_finish_action`, care scrie doar pe un rând preluat. Un rând
-- preluat de peste 5 minute și încă `pending` devine `failed` cu rezultatul
-- „neconfirmat", fără reluare: un anunț dublat în grup e mai rău decât unul
-- lipsă, iar organizatorul decide. Stările rămân `pending|done|failed`, deci
-- adminul și închiderea ciclurilor de inactivitate nu se schimbă.
--
-- Până la aplicare, botul citește coada ca azi.
--
-- Un tabel nou, o coloană nouă și două funcții, fără drepturi pentru
-- anon/authenticated: le folosește numai botul, cu cheia de service. Se poate
-- rula de mai multe ori.
--
-- ÎNTOARCERE:
--   drop function public.bot_claim_actions(integer);
--   drop function public.bot_finish_action(uuid, boolean, text);
--   alter table public.bot_actions drop column claimed_at;
--   drop table public.bot_seen_updates;
begin;

create table if not exists public.bot_seen_updates (
  update_id bigint primary key,
  seen_at timestamptz not null default now()
);

alter table public.bot_seen_updates enable row level security;
revoke all on table public.bot_seen_updates from public, anon, authenticated;
grant select, insert on table public.bot_seen_updates to service_role;

alter table public.bot_actions add column if not exists claimed_at timestamptz;

-- Întâi închide preluările vechi și le întoarce, ca botul să alerteze
-- organizatorii; apoi preia rândurile nepreluate, cele mai vechi primele.
create or replace function public.bot_claim_actions(p_limit integer default 20)
returns setof public.bot_actions language plpgsql security definer set search_path='' as $$
begin
  return query
  update public.bot_actions set status = 'failed', result = 'neconfirmat', processed_at = now()
   where status = 'pending' and claimed_at < now() - interval '5 minutes'
  returning *;

  return query
  with preluate as (
    select id from public.bot_actions
     where status = 'pending' and claimed_at is null
     order by created_at
     limit greatest(1, least(p_limit, 100))
     for update skip locked
  )
  update public.bot_actions b set claimed_at = now()
    from preluate where b.id = preluate.id
  returning b.*;
end $$;

-- Un rând nepreluat sau deja închis rămâne cum e.
create or replace function public.bot_finish_action(p_action uuid, p_ok boolean, p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.bot_actions
     set status = case when p_ok then 'done' else 'failed' end, result = p_result, processed_at = now()
   where id = p_action and status = 'pending' and claimed_at is not null;
end $$;

revoke all on function public.bot_claim_actions(integer) from public, anon, authenticated;
revoke all on function public.bot_finish_action(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.bot_claim_actions(integer) to service_role;
grant execute on function public.bot_finish_action(uuid, boolean, text) to service_role;

commit;
