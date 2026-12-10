begin;

create or replace function runlift.admin_set_group_home_settings(p_token uuid, p_revision integer, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $body$
declare
  v_key text;
  v_limit integer;
  v_crop jsonb;
  v_href text;
  v_hidden_photos jsonb;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' or octet_length(p_settings::text) > 11000
    or not (p_settings ?& array['heading','intro','story','approach','visit','programUrl','schedule','crops'])
    or p_settings - array['heading','intro','story','approach','visit','programUrl','schedule','crops','hiddenPhotos'] <> '{}'::jsonb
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

  v_hidden_photos := p_settings->'hiddenPhotos';
  if v_hidden_photos is not null then
    if jsonb_typeof(v_hidden_photos) <> 'array' then raise exception 'group_settings_invalid'; end if;
    if jsonb_array_length(v_hidden_photos) > 24
      or exists (select 1 from jsonb_array_elements(v_hidden_photos) as photo(id)
        where jsonb_typeof(id) <> 'string' or id #>> '{}' !~ '^[a-z0-9][a-z0-9-]{0,63}$')
      or (select count(distinct id) from jsonb_array_elements(v_hidden_photos) as photo(id)) <> jsonb_array_length(v_hidden_photos)
    then raise exception 'group_settings_invalid'; end if;
  end if;

  update runlift.group_home_settings
    set settings = p_settings || jsonb_build_object('hiddenPhotos', coalesce(v_hidden_photos, settings->'hiddenPhotos', '[]'::jsonb)),
      revision = revision + 1
    where id = 1 and revision = p_revision;
  if not found then raise exception 'group_settings_conflict'; end if;
  return runlift.public_group_home_settings();
end;
$body$;

commit;
