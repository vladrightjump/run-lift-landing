begin;

create table runlift.group_home_settings (
  id integer primary key default 1 check (id = 1),
  revision integer not null default 0 check (revision >= 0),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object')
);
insert into runlift.group_home_settings default values;
alter table runlift.group_home_settings enable row level security;
revoke all on runlift.group_home_settings from public, anon, authenticated, service_role;

create function runlift.public_group_home_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'settings', settings)
  from runlift.group_home_settings where id = 1;
$$;

create function runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $body$
declare
  v_key text;
  v_limit integer;
  v_crop jsonb;
  v_href text;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' or octet_length(p_settings::text) > 9000
    or not (p_settings ?& array['heading','intro','story','approach','visit','programUrl','schedule','crops'])
    or p_settings - array['heading','intro','story','approach','visit','programUrl','schedule','crops'] <> '{}'::jsonb
    or jsonb_typeof(p_settings->'crops') is distinct from 'object'
    or btrim(p_settings->>'heading') = '' then raise exception 'group_settings_invalid'; end if;

  for v_key, v_limit in select * from (values
    ('heading', 100), ('intro', 560), ('story', 700), ('approach', 700),
    ('visit', 700), ('programUrl', 300), ('schedule', 120)
  ) as limits(key, lim) loop
    if jsonb_typeof(p_settings->v_key) is distinct from 'string' or char_length(p_settings->>v_key) > v_limit then
      raise exception 'group_settings_invalid';
    end if;
  end loop;

  v_href := p_settings->>'programUrl';
  if v_href <> '' and (v_href !~ $url$^/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$$url$
    and v_href !~ $url$^https://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$$url$
    or v_href ~* '^/[^/?#]*%2f' or v_href ~* '%(?:0[0-9a-f]|1[0-9a-f]|20|5c|7f)') then
    raise exception 'group_settings_invalid';
  end if;

  if (select count(*) from jsonb_object_keys(p_settings->'crops')) > 24 then raise exception 'group_settings_invalid'; end if;
  for v_key, v_crop in select * from jsonb_each(p_settings->'crops') loop
    if v_key !~ '^[a-z0-9][a-z0-9-]{0,63}$' or jsonb_typeof(v_crop) is distinct from 'object'
      or not (v_crop ?& array['x','y','zoom']) or v_crop - array['x','y','zoom'] <> '{}'::jsonb
      or exists (select 1 from jsonb_each(v_crop) where jsonb_typeof(value) <> 'number' or value::text !~ '^[0-9]{1,3}$') then
      raise exception 'group_settings_invalid';
    end if;
    if (v_crop->>'x')::integer not between 0 and 100 or (v_crop->>'y')::integer not between 0 and 100
      or (v_crop->>'zoom')::integer not between 100 and 200 then raise exception 'group_settings_invalid'; end if;
  end loop;

  update runlift.group_home_settings set settings = p_settings, revision = revision + 1
    where id = 1 and revision = p_revision;
  if not found then raise exception 'group_settings_conflict'; end if;
  return runlift.public_group_home_settings();
end;
$body$;

revoke all on function runlift.public_group_home_settings() from public, anon, authenticated, service_role;
revoke all on function runlift.admin_set_group_home_settings(uuid, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.public_group_home_settings() to anon, authenticated;
grant execute on function runlift.admin_set_group_home_settings(uuid, integer, jsonb) to anon, authenticated;

commit;
