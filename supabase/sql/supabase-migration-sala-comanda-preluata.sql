-- O anulare sau o reactivare nu mai șterge o comandă pe care botul a preluat-o.
--
-- `admin_sala_seteaza_antrenament` șterge din `public.bot_actions` comanda opusă
-- încă în așteptare. Un rând preluat prin `bot_claim_actions` rămâne `pending`,
-- cu `claimed_at` completat, deci era șters și el: comanda nouă nu se mai scria,
-- iar grupul rămânea cu anunțul vechi. Acum se șterge numai un rând nepreluat.
--
-- Perechea anulată reciproc tace numai când grupul știe sigur starea zilei. Dacă
-- ultima comandă rămasă pentru zi e preluată și neîncheiată, eșuată sau sărită
-- ca „depășită", comanda nouă intră totuși în coadă. Acceptat: grupul poate
-- primi un anunț de reactivare pentru o anulare pe care botul tocmai a sărit-o.
--
-- Doar `create or replace`, cu aceeași semnătură: drepturile rămân. Restul
-- corpului e cel din `supabase-migration-sala-ziua-din-telegram.sql`. Cere
-- coloana `claimed_at` din `supabase-migration-bot-siguranta.sql`. Se poate rula
-- de mai multe ori. Botul nu se schimbă, dar funcția citește începutul
-- rezultatului său, „depășită".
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
  v_schimbat boolean;
begin
  if not admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_data is null or p_anulat is null then raise exception 'data_invalida'; end if;
  if char_length(v_motiv) > 200 then raise exception 'motiv_prea_lung'; end if;

  select t.status, t.poll_message_id into v_stare, v_sondaj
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
    -- Tăcem numai dacă grupul știe sigur starea zilei. Comanda nouă intră în
    -- coadă și după ștergere, când ultima rămasă pentru zi e preluată și
    -- neîncheiată, eșuată sau sărită ca „depășită" (`queuedNotice` din bot o
    -- încheie `done`, fără să fi anunțat). Un mesaj repetat e mai bun decât unul
    -- lipsă: grupul poate primi o reactivare pentru o anulare pe care botul
    -- tocmai a sărit-o.
    if not found or exists (
      select 1
        from (
          select b.status, b.claimed_at, b.result
            from public.bot_actions b
           where b.action in ('cancel_session', 'reactivate_session')
             and b.payload ->> 'data' = p_data::text
           order by b.created_at desc
           limit 1
        ) u
       where (u.status = 'pending' and u.claimed_at is not null)
          or u.status = 'failed'
          or u.result like 'depășită%'
    ) then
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
