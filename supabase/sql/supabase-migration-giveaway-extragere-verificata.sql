begin;

-- Verifică starea văzută de organizator sub același blocaj folosit de
-- extragere și confirmare. Un dublu apel din două file nu devine reextragere.
create or replace function runlift.admin_giveaway_extrage_verificat(
  p_token uuid,
  p_giveaway_id uuid,
  p_extras_id uuid,
  p_confirmat boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_confirmat boolean;
  v_extras_id uuid;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;

  select confirmat_la is not null into v_confirmat
  from runlift.giveaways where id = p_giveaway_id for update;
  if not found then raise exception 'giveaway_inexistent'; end if;

  select id into v_extras_id
  from runlift.giveaway_entries
  where giveaway_id = p_giveaway_id and extrasa_la is not null and inlocuita_la is null;

  if v_extras_id is distinct from p_extras_id or v_confirmat is distinct from p_confirmat then
    raise exception 'giveaway_extragere_schimbata';
  end if;

  return runlift.admin_giveaway_extrage(p_token, p_giveaway_id);
end;
$function$;

revoke all on function runlift.admin_giveaway_extrage_verificat(uuid, uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function runlift.admin_giveaway_extrage_verificat(uuid, uuid, uuid, boolean)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
