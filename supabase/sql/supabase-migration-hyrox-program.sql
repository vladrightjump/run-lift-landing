begin;

create table if not exists runlift.online_program (
  id smallint primary key check (id = 1),
  revision integer not null check (revision > 0),
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  published jsonb check (jsonb_typeof(published) = 'object'),
  published_at timestamptz,
  check ((published is null) = (published_at is null))
);

alter table runlift.online_program enable row level security;
revoke all on table runlift.online_program from public, anon, authenticated, service_role;

create or replace function runlift.online_program_valid(p_program jsonb, p_publish boolean)
returns boolean
language plpgsql
immutable
strict
set search_path to ''
as $function$
declare
  v_whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  v_program_keys constant text[] := array['version', 'title', 'source', 'sourceStart', 'weeks'];
  v_week_keys constant text[] := array['title', 'days'];
  v_day_keys constant text[] := array['status', 'title', 'blocks'];
  v_block_keys constant text[] := array['title', 'text', 'videos'];
  v_source_start text;
  v_week jsonb;
  v_day jsonb;
  v_status text;
  v_block jsonb;
begin
  if jsonb_typeof(p_program) is distinct from 'object' then return false; end if;
  if not (p_program ?& v_program_keys) or p_program - v_program_keys <> '{}'::jsonb
    or octet_length(p_program::text) > 1500000
    or p_program->'version' is distinct from '1'::jsonb
    or jsonb_typeof(p_program->'title') is distinct from 'string'
    or char_length(p_program->>'title') > 120 or btrim(p_program->>'title', v_whitespace) = ''
    or jsonb_typeof(p_program->'source') is distinct from 'string'
    or char_length(p_program->>'source') > 200
    or jsonb_typeof(p_program->'sourceStart') is distinct from 'string'
    or jsonb_typeof(p_program->'weeks') is distinct from 'array' then
    return false;
  end if;

  v_source_start := p_program->>'sourceStart';
  if v_source_start <> '' then
    if char_length(v_source_start) <> 10 or v_source_start !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or left(v_source_start, 4) = '0000' then return false; end if;
    perform make_date(left(v_source_start, 4)::integer, substr(v_source_start, 6, 2)::integer,
      right(v_source_start, 2)::integer);
  end if;

  if jsonb_array_length(p_program->'weeks') not between 1 and 24 then return false; end if;
  for v_week in select value from jsonb_array_elements(p_program->'weeks') loop
    if jsonb_typeof(v_week) is distinct from 'object' then return false; end if;
    if not (v_week ?& v_week_keys) or v_week - v_week_keys <> '{}'::jsonb
      or jsonb_typeof(v_week->'title') is distinct from 'string' or char_length(v_week->>'title') > 120
      or jsonb_typeof(v_week->'days') is distinct from 'array' then return false; end if;
    if jsonb_array_length(v_week->'days') <> 7 then return false; end if;

    for v_day in select value from jsonb_array_elements(v_week->'days') loop
      if jsonb_typeof(v_day) is distinct from 'object' then return false; end if;
      if not (v_day ?& v_day_keys) or v_day - v_day_keys <> '{}'::jsonb
        or jsonb_typeof(v_day->'status') is distinct from 'string'
        or jsonb_typeof(v_day->'title') is distinct from 'string' or char_length(v_day->>'title') > 160
        or jsonb_typeof(v_day->'blocks') is distinct from 'array' then return false; end if;
      v_status := v_day->>'status';
      if v_status = 'training' then
        if btrim(v_day->>'title', v_whitespace) = '' or jsonb_array_length(v_day->'blocks') not between 1 and 30 then
          return false;
        end if;
      elsif v_status = 'rest' or (v_status = 'unverified' and not p_publish) then
        if jsonb_array_length(v_day->'blocks') <> 0 then return false; end if;
      else
        return false;
      end if;

      for v_block in select value from jsonb_array_elements(v_day->'blocks') loop
        if jsonb_typeof(v_block) is distinct from 'object' then return false; end if;
        if not (v_block ?& v_block_keys) or v_block - v_block_keys <> '{}'::jsonb
          or jsonb_typeof(v_block->'title') is distinct from 'string' or char_length(v_block->>'title') > 160
          or jsonb_typeof(v_block->'text') is distinct from 'string'
          or char_length(v_block->>'text') > 16000 or btrim(v_block->>'text', v_whitespace) = ''
          or jsonb_typeof(v_block->'videos') is distinct from 'array' then return false; end if;
        if jsonb_array_length(v_block->'videos') > 20 or exists (
          select 1 from jsonb_array_elements(v_block->'videos') as item(value)
          where jsonb_typeof(item.value) is distinct from 'string'
            or item.value #>> '{}' !~ '^[A-Za-z0-9_-]{11}$'
        ) then return false; end if;
      end loop;
    end loop;
  end loop;
  return true;
exception
  when datetime_field_overflow then return false;
end
$function$;

create or replace function runlift.admin_read_online_program(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_saved runlift.online_program%rowtype;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  select * into v_saved from runlift.online_program where id = 1;
  return jsonb_build_object(
    'revision', coalesce(v_saved.revision, 0),
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  );
end
$function$;

create or replace function runlift.admin_write_online_program(
  p_token uuid, p_revision integer, p_program jsonb, p_action text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_publish boolean := p_action = 'publish';
  v_withdraw boolean := p_action = 'withdraw';
  v_revision integer;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_revision is null or p_revision < 0
    or p_action is null or p_action not in ('draft', 'publish', 'withdraw') then
    raise exception 'program_invalid';
  end if;
  if v_withdraw then
    if p_program is not null and p_program <> 'null'::jsonb then raise exception 'program_invalid'; end if;
  elsif runlift.online_program_valid(p_program, v_publish) is not true then
    raise exception 'program_invalid';
  end if;

  if p_revision = 0 and not v_withdraw then
    insert into runlift.online_program (id, revision, draft, published, published_at)
    values (1, 1, p_program, case when v_publish then p_program end, case when v_publish then now() end)
    on conflict (id) do nothing
    returning revision into v_revision;
  else
    update runlift.online_program
    set revision = revision + 1,
        draft = case when v_withdraw then draft else p_program end,
        published = case when v_withdraw then null when v_publish then p_program else published end,
        published_at = case when v_withdraw then null when v_publish then now() else published_at end
    where id = 1 and revision = p_revision
    returning revision into v_revision;
  end if;
  if not found then raise exception 'program_conflict'; end if;

  if p_action <> 'draft' then
    insert into runlift.admin_events (tip, detaliu)
    values (case when v_withdraw then 'online_program_withdrawn' else 'online_program_published' end,
      jsonb_build_object('revision', v_revision));
  end if;
  return runlift.admin_read_online_program(p_token);
end
$function$;

create or replace function runlift.public_online_program()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select published from runlift.online_program where id = 1;
$function$;

revoke all on function runlift.online_program_valid(jsonb, boolean) from public, anon, authenticated, service_role;
revoke all on function runlift.admin_read_online_program(uuid),
  runlift.admin_write_online_program(uuid, integer, jsonb, text),
  runlift.public_online_program() from public, anon, authenticated, service_role;
grant execute on function runlift.admin_read_online_program(uuid),
  runlift.admin_write_online_program(uuid, integer, jsonb, text),
  runlift.public_online_program() to anon, authenticated, service_role;

create or replace function runlift.public_homepage()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  with compositions as (
    select page, legacy_published,
      jsonb_path_query_array(published, '$[*] ? (@.visible == true)') as full_layout
    from runlift.site_pages where published is not null
  ), compatible as (
    select page, legacy_published, full_layout, case
      when page in ('launch', 'waiting', 'event') then coalesce((
        select jsonb_agg(item order by pos) from (
          select block as item, pos
          from jsonb_array_elements(full_layout) with ordinality as elements(block,pos)
          where block->>'kind' in ('banner', 'copy', 'story', 'cta')
             or (page = 'event' and block->>'kind' in ('format','venue','registration','participants','reels'))
          order by pos limit 16
        ) old_blocks
      ), '[]'::jsonb)
      else full_layout end as previous_layout
    from compositions
  ), published as (
    select jsonb_object_agg(page, previous_layout) as pages,
      jsonb_object_agg(page, full_layout) filter (where full_layout <> previous_layout) as pages_v2,
      jsonb_agg(page) filter (where page in ('launch','waiting') and legacy_published) as legacy_pages
    from compatible
  )
  select jsonb_build_object(
    'trial_first', coalesce(s.trial_first, false),
    'training_location', (select c.location from public.bot_config c where c.id = 1),
    'giveaway_visible', coalesce(s.giveaway_visible, true),
    'homepage_mode', coalesce(s.homepage_mode, 'community')
  ) || case when published.pages is not null then jsonb_build_object('pages', published.pages) else '{}'::jsonb end
    || case when published.pages_v2 is not null then jsonb_build_object('pages_v2', published.pages_v2) else '{}'::jsonb end
    || case when published.legacy_pages is not null then jsonb_build_object('legacy_pages', published.legacy_pages) else '{}'::jsonb end
    || case when exists (select 1 from runlift.online_program program where program.id = 1 and program.published is not null)
      then '{"online_program":true}'::jsonb else '{}'::jsonb end
  from published
  left join runlift.homepage_settings s on s.id = 1;
$function$;

commit;
