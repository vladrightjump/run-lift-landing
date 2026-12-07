begin;

create table if not exists runlift.site_pages (
  page text primary key check (page in ('event', 'launch', 'waiting')),
  revision integer not null check (revision > 0),
  draft jsonb not null check (jsonb_typeof(draft) = 'array'),
  published jsonb check (jsonb_typeof(published) = 'array'),
  published_at timestamptz,
  check ((published is null) = (published_at is null))
);

alter table runlift.site_pages enable row level security;
revoke all on table runlift.site_pages from public, anon, authenticated, service_role;

create or replace function runlift.admin_read_site_page(p_token uuid, p_page text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_saved runlift.site_pages%rowtype;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting') then raise exception 'page_invalid'; end if;

  select * into v_saved from runlift.site_pages where page = p_page;
  return jsonb_build_object(
    'revision', coalesce(v_saved.revision, 0),
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  );
end
$function$;

create or replace function runlift.admin_write_site_page(
  p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_native constant text[] := array['format', 'venue', 'registration', 'participants', 'reels'];
  v_common constant text[] := array['id', 'kind', 'visible'];
  v_fields constant text[] := array['eyebrow', 'title', 'body', 'label', 'href', 'image', 'variant', 'tone', 'motion'];
  v_whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  v_local_url constant text := $url$^/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$$url$;
  v_https_url constant text := $url$^https://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$$url$;
  v_ids text[] := '{}';
  v_sections text[] := '{}';
  v_block jsonb;
  v_id text;
  v_kind text;
  v_href text;
  v_key text;
  v_limit integer;
  v_saved runlift.site_pages%rowtype;
begin
  if not runlift.admin_check_token(p_token) then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting')
    or p_revision is null or p_revision < 0 or p_publish is null
    or jsonb_typeof(p_blocks) is distinct from 'array' then
    raise exception 'page_invalid';
  end if;
  if jsonb_array_length(p_blocks) > 16 then raise exception 'page_invalid'; end if;

  for v_block in select value from jsonb_array_elements(p_blocks) loop
    if jsonb_typeof(v_block) is distinct from 'object'
      or jsonb_typeof(v_block->'id') is distinct from 'string'
      or jsonb_typeof(v_block->'kind') is distinct from 'string'
      or jsonb_typeof(v_block->'visible') is distinct from 'boolean' then
      raise exception 'page_invalid';
    end if;
    v_id := v_block->>'id';
    v_kind := v_block->>'kind';
    if v_id !~ '^[A-Za-z0-9_-]{1,64}$' or v_id = any(v_ids) then raise exception 'page_invalid'; end if;
    v_ids := array_append(v_ids, v_id);

    if v_kind = any(v_native) then
      if p_page <> 'event' or v_kind = any(v_sections) or v_block - v_common <> '{}'::jsonb then
        raise exception 'page_invalid';
      end if;
      v_sections := array_append(v_sections, v_kind);
      continue;
    end if;

    if v_kind not in ('banner', 'copy', 'story', 'cta')
      or not (v_block ?& v_fields)
      or v_block - (v_common || v_fields) <> '{}'::jsonb
      or coalesce(v_block->>'variant', '') not in ('strip', 'split', 'poster')
      or coalesce(v_block->>'tone', '') not in ('dark', 'light', 'accent')
      or coalesce(v_block->>'motion', '') not in ('none', 'reveal', 'slide')
      or (v_block->'image' <> 'null'::jsonb
        and coalesce(v_block->>'image', '') not in ('run', 'lift', 'community', 'hero')) then
      raise exception 'page_invalid';
    end if;

    for v_key, v_limit in
      select * from (values ('eyebrow', 60), ('title', 100), ('body', 700), ('label', 44), ('href', 300)) as limits(key, lim)
    loop
      if jsonb_typeof(v_block->v_key) is distinct from 'string'
        or char_length(v_block->>v_key) > v_limit then
        raise exception 'page_invalid';
      end if;
    end loop;

    v_href := v_block->>'href';
    if v_href <> '' and (
      (v_href !~ v_local_url and v_href !~ v_https_url)
      or v_href ~* '^/[^/?#]*%2f'
      or v_href ~* '%(?:0[0-9a-f]|1[0-9a-f]|20|5c|7f)'
    ) then
      raise exception 'page_invalid';
    end if;

    if p_publish and (v_block->>'visible')::boolean and (
      btrim(v_block->>'title', v_whitespace) = ''
      or ((btrim(v_block->>'label', v_whitespace) = '') <> (v_href = ''))
    ) then
      raise exception 'page_incomplete';
    end if;
  end loop;

  -- Pe o pagină fără revizie, numai prima inserare reușește. La o pagină
  -- existentă, UPDATE verifică revizia și după așteptarea unui rând blocat.
  if p_revision = 0 then
    insert into runlift.site_pages (page, revision, draft, published, published_at)
    values (p_page, 1, p_blocks, case when p_publish then p_blocks end, case when p_publish then now() end)
    on conflict (page) do nothing
    returning * into v_saved;
  else
    update runlift.site_pages
    set revision = revision + 1,
        draft = p_blocks,
        published = case when p_publish then p_blocks else published end,
        published_at = case when p_publish then now() else published_at end
    where page = p_page and revision = p_revision
    returning * into v_saved;
  end if;
  if not found then raise exception 'page_conflict'; end if;

  if p_publish then
    insert into runlift.admin_events (tip, detaliu)
    values ('site_page_published', jsonb_build_object('page', p_page, 'revision', v_saved.revision));
  end if;
  return jsonb_build_object(
    'revision', v_saved.revision,
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  );
end
$function$;

create or replace function runlift.public_homepage()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'trial_first', coalesce(s.trial_first, false),
    'training_location', (select c.location from public.bot_config c where c.id = 1),
    'giveaway_visible', coalesce(s.giveaway_visible, true)
  ) || coalesce((
    select jsonb_build_object('pages', jsonb_object_agg(p.page,
      jsonb_path_query_array(p.published, '$[*] ? (@.visible == true)')
    ))
    from runlift.site_pages p
    where p.published is not null
    having count(*) > 0
  ), '{}'::jsonb)
  from (values (1)) as homepage(id)
  left join runlift.homepage_settings s on s.id = homepage.id;
$function$;

revoke all on function runlift.admin_read_site_page(uuid, text),
  runlift.admin_write_site_page(uuid, text, integer, jsonb, boolean),
  runlift.public_homepage() from public, anon, authenticated, service_role;
grant execute on function runlift.admin_read_site_page(uuid, text),
  runlift.admin_write_site_page(uuid, text, integer, jsonb, boolean),
  runlift.public_homepage() to anon, authenticated, service_role;

commit;
