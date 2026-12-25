-- Regulile realizărilor, alese în admin: care sunt pornite, pragurile, numele și mesajele lor.
-- Realizările se calculează în continuare la fiecare deschidere, din prezențe; aici stau doar regulile.
--
-- `settings` gol înseamnă regulile din cod (`src/shared/lib/reguliRealizari.ts`), deci migrarea singură nu
-- schimbă nimic pe site. Citirea e publică: nu conține nimic despre oameni.
--
-- Întoarcere:
--   drop function runlift.admin_set_achievement_settings(uuid, integer, jsonb);
--   drop function runlift.public_achievement_settings();
--   drop table runlift.achievement_settings;

begin;

create table runlift.achievement_settings (
  id integer primary key default 1 check (id = 1),
  revision integer not null default 0 check (revision >= 0),
  settings jsonb check (jsonb_typeof(settings) = 'object')
);
insert into runlift.achievement_settings default values;
alter table runlift.achievement_settings enable row level security;
revoke all on runlift.achievement_settings from public, anon, authenticated, service_role;

create function runlift.public_achievement_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'settings', settings)
  from runlift.achievement_settings where id = 1;
$$;

create function runlift.admin_set_achievement_settings(p_token uuid, p_revision integer, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $body$
declare
  v_regula jsonb;
  v_fel text;
  v_cheie text;
  v_chei text[] := '{}';
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object'
    or not (p_settings ?& array['active','lista']) or p_settings - array['active','lista'] <> '{}'::jsonb
    or jsonb_typeof(p_settings->'active') is distinct from 'boolean'
    or jsonb_typeof(p_settings->'lista') is distinct from 'array' then
    raise exception 'achievement_settings_invalid';
  end if;
  if jsonb_array_length(p_settings->'lista') > 80 then raise exception 'achievement_settings_invalid'; end if;

  -- O regulă: ce se numără, pragul, dacă e pornită, un nume și un mesaj (goale = textul automat).
  for v_regula in select value from jsonb_array_elements(p_settings->'lista') loop
    if jsonb_typeof(v_regula) is distinct from 'object'
      or not (v_regula ?& array['fel','prag','nume','urare','activa'])
      or v_regula - array['fel','prag','nume','urare','activa'] <> '{}'::jsonb
      or jsonb_typeof(v_regula->'fel') is distinct from 'string'
      or jsonb_typeof(v_regula->'activa') is distinct from 'boolean'
      or jsonb_typeof(v_regula->'prag') is distinct from 'number' or v_regula->>'prag' !~ '^[0-9]{1,4}$'
      or jsonb_typeof(v_regula->'nume') is distinct from 'string' or char_length(v_regula->>'nume') > 60
      or jsonb_typeof(v_regula->'urare') is distinct from 'string' or char_length(v_regula->>'urare') > 200 then
      raise exception 'achievement_settings_invalid';
    end if;
    v_fel := v_regula->>'fel';
    -- Luna întreagă e una singură, oricare i-ar fi pragul.
    v_cheie := case when v_fel = 'luna' then v_fel else v_fel || ':' || (v_regula->>'prag') end;
    if v_cheie = any(v_chei) or not exists (
      select 1 from (values ('total', 1, 1000), ('serie', 2, 104), ('luna', 1, 31), ('luni', 2, 60), ('an', 2, 366)) as limite(fel, de_la, pana_la)
      where limite.fel = v_fel and (v_regula->>'prag')::integer between de_la and pana_la
    ) then raise exception 'achievement_settings_invalid'; end if;
    v_chei := array_append(v_chei, v_cheie);
  end loop;

  update runlift.achievement_settings set settings = p_settings, revision = revision + 1
    where id = 1 and revision = p_revision;
  if not found then raise exception 'achievement_settings_conflict'; end if;
  insert into runlift.admin_events (tip, detaliu)
    values ('achievement_settings_saved', jsonb_build_object('revision', p_revision + 1));
  return runlift.public_achievement_settings();
end;
$body$;

revoke all on function runlift.public_achievement_settings() from public, anon, authenticated, service_role;
revoke all on function runlift.admin_set_achievement_settings(uuid, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.public_achievement_settings() to anon, authenticated;
grant execute on function runlift.admin_set_achievement_settings(uuid, integer, jsonb) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
