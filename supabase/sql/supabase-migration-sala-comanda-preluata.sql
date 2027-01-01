-- O anulare sau o reactivare nu mai șterge o comandă pe care botul a preluat-o.
--
-- `admin_sala_seteaza_antrenament` șterge din `public.bot_actions` comanda opusă
-- încă în așteptare. Un rând preluat prin `bot_claim_actions` rămâne `pending`,
-- cu `claimed_at` completat, deci era șters și el: comanda nouă nu se mai scria,
-- iar grupul rămânea cu anunțul vechi. Acum se șterge numai un rând nepreluat.
--
-- Perechea anulată reciproc tace numai când nicio comandă a zilei nu e preluată
-- și neîncheiată, iar în plus:
--   * ultimul lucru ajuns sigur în grup spune aceeași stare ca noua comandă, ori
--   * nimic din ce a putut ajunge în grup nu spune contrariul și ziua e din nou
--     în starea de la trimiterea sondajului.
-- Altfel comanda nouă intră în coadă. Sondajul, reminderul, mutarea și adăugarea
-- spun că antrenamentul are loc: vorbesc împotriva unei anulări, niciodată
-- împotriva unei reactivări. Contează și comenzile organizatorilor din Telegram,
-- care intră în `bot_actions` gata încheiate. Acceptat: un anunț în plus când din
-- coadă nu se poate ști ce a aflat grupul.
--
-- Nu se văd mesajele care nu lasă rând în coadă (reminderul automat, mesajul
-- liber din admin) și o comandă din Telegram care a trimis mesajul, dar încă nu
-- și-a salvat rândul: pentru ele ar trebui schimbat botul.
--
-- Doar `create or replace`, cu aceeași semnătură: drepturile rămân. Restul
-- corpului e cel din `supabase-migration-sala-ziua-din-telegram.sql`. Cere
-- coloana `claimed_at` din `supabase-migration-bot-siguranta.sql`. Se poate rula
-- de mai multe ori. Botul nu se schimbă, dar funcția citește rezultatele lui:
-- „anunțat", „ok" și începutul „depășită". Mai cere `poll_recorded_at` din
-- `supabase-migration-sala-analiza-sondaje.sql`.
--
-- Se aplică prin MCP `apply_migration` ca `sala_comanda_preluata`.
--
-- ÎNTOARCERE: blocul `create or replace function
-- runlift.admin_sala_seteaza_antrenament` din
-- `supabase-migration-sala-ziua-din-telegram.sql`, rulat singur (restul
-- fișierului rămâne cum e).

create or replace function runlift.admin_sala_seteaza_antrenament(
  p_token uuid, p_data date, p_anulat boolean, p_motiv text default null
)
returns void
language plpgsql
security definer
set search_path to 'runlift'
as $function$
declare
  v_alb constant text := E' \t\r\n';
  v_motiv text := nullif(btrim(coalesce(p_motiv, ''), v_alb), '');
  v_stare text;
  v_sondaj bigint;
  v_sondaj_la timestamptz;
  v_tace boolean := false;
  v_schimbat boolean;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_data is null or p_anulat is null then raise exception 'data_invalida'; end if;
  if char_length(v_motiv) > 200 then raise exception 'motiv_prea_lung'; end if;

  select t.status, t.poll_message_id, t.poll_recorded_at into v_stare, v_sondaj, v_sondaj_la
    from public.training_sessions t where t.session_date = p_data;

  if p_anulat then
    -- Ora și locul vin din setările botului, ca la rândul pe care îl creează
    -- botul când trimite sondajul; fără setări, rămân valorile coloanelor.
    insert into public.training_sessions (session_date, status, starts_at, location)
    select p_data, 'cancelled',
           coalesce(c.training_time::time, '06:30'::time),
           coalesce(c.location, 'Parcul Dumitru Râșcanu')
      from (select 1) x
      left join public.bot_config c on c.id = 1
    on conflict (session_date) do update set status = 'cancelled';
    v_schimbat := v_stare is distinct from 'cancelled';
  else
    update public.training_sessions set status = 'scheduled'
     where session_date = p_data and status = 'cancelled';
    v_schimbat := v_stare = 'cancelled';
  end if;

  -- Anunțul îl dă botul, la următorul tic (KTD4). Numai când sondajul e în grup:
  -- altfel nimeni n-a votat și n-are pe cine pomeni.
  if v_schimbat and v_sondaj is not null then
    -- O anulare urmată de reactivare (sau invers) înainte ca botul să preia
    -- prima comandă se anulează reciproc. O comandă preluată (`claimed_at`) poate
    -- fi deja în grup, deci rămâne.
    delete from public.bot_actions
     where status = 'pending'
       and claimed_at is null
       and action = case when p_anulat then 'reactivate_session' else 'cancel_session' end
       and payload ->> 'data' = p_data::text;
    -- Perechea tace numai dacă grupul știe sigur starea zilei. Un anunț repetat
    -- e mai bun decât unul lipsă.
    if found then
      with zi as (
        -- Comenzile zilei de când sondajul e în grup: ce e mai vechi n-a auzit
        -- nimeni. Sondajul și reminderul cerute din admin n-au dată și sunt
        -- despre ziua de după cea în care le-a luat botul.
        select b.action, b.status, b.claimed_at, b.created_at,
               coalesce(b.result, '') as rezultat,
               greatest(b.created_at, b.processed_at) as gata_la
          from public.bot_actions b
         where (
                 b.payload ->> 'data' = p_data::text
                 and b.action in ('cancel_session', 'reactivate_session', 'move_session',
                                  'add_session', 'send_poll', 'send_reminder')
                 or b.payload is null
                 and b.action in ('send_poll', 'send_reminder')
                 and (coalesce(b.processed_at, b.claimed_at) at time zone 'Europe/Chisinau')::date + 1 = p_data
               )
           and (v_sondaj_la is null or greatest(b.created_at, b.processed_at) >= v_sondaj_la)
      ),
      ajunse as (
        -- Ce a putut ajunge în grup: tot ce s-a încheiat, și cu eșec, în afară
        -- de ce botul a sărit (`queuedNotice`).
        select * from zi
         where status = 'failed' or (status = 'done' and rezultat not like 'depășită%')
      )
      -- Numai `cancel_session` spune că antrenamentul e anulat. Tot restul
      -- (reactivare, mutare, adăugare, sondaj, reminder) spune că are loc.
      select
        not exists (select 1 from zi where status = 'pending' and claimed_at is not null)
        and (
          -- Un anunț sigur al stării noi („anunțat" din coadă, „ok" din
          -- Telegram), început după tot ce spunea altceva.
          exists (
            select 1 from ajunse x
             where (x.action = 'cancel_session') = p_anulat
               and x.status = 'done' and x.rezultat in ('anunțat', 'ok')
               and not exists (
                 select 1 from ajunse y
                  where (y.action = 'cancel_session') <> p_anulat
                    and y.gata_la >= coalesce(x.claimed_at, x.created_at)
               )
          )
          -- Sau nimic din ce a putut ajunge în grup nu spune contrariul, iar ziua
          -- e din nou în starea de la sondaj: prima comandă rămasă a plecat din
          -- starea de acum. Sondajul pleacă numai pentru o zi programată, deci la
          -- o anulare orice rând ajuns în grup oprește ramura asta.
          or not exists (select 1 from ajunse y where p_anulat or y.action = 'cancel_session')
          and coalesce((
            select z.action <> case when p_anulat then 'cancel_session' else 'reactivate_session' end
              from zi z
             where z.action in ('cancel_session', 'reactivate_session')
             order by z.created_at
             limit 1
          ), true)
        )
        into v_tace;
    end if;
    if not v_tace then
      insert into public.bot_actions (action, payload)
      values (
        case when p_anulat then 'cancel_session' else 'reactivate_session' end,
        jsonb_strip_nulls(jsonb_build_object(
          'data', p_data,
          'motiv', v_motiv,
          'sursa', 'admin',
          'organizator', (
            select u.username from admin_sessions s join admin_users u on u.id = s.user_id
             where s.token = p_token
          )
        ))
      );
    end if;
  end if;

  perform sala_jurnal(p_token, case when p_anulat then 'sala_anulare' else 'sala_reactivare' end,
    jsonb_strip_nulls(jsonb_build_object('data', p_data, 'motiv', v_motiv)));
end;
$function$;
