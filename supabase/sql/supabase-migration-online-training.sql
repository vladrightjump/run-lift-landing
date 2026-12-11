begin;

alter table runlift.site_pages drop constraint site_pages_page_check;
alter table runlift.site_pages add constraint site_pages_page_check
  check (page in ('event', 'launch', 'waiting', 'group', 'about', 'training', 'online'));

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
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting', 'group', 'about', 'training', 'online') then raise exception 'page_invalid'; end if;

  select * into v_saved from runlift.site_pages where page = p_page;
  return jsonb_build_object(
    'revision', coalesce(v_saved.revision, 0),
    'draft', v_saved.draft,
    'published', v_saved.published,
    'published_at', v_saved.published_at
  ) || case
    when p_page = 'group' then jsonb_build_object('homepage_mode',
      coalesce((select homepage_mode from runlift.homepage_settings where id = 1), 'community'))
    when p_page in ('launch', 'waiting') then jsonb_build_object(
      'trial_first', coalesce((select trial_first from runlift.homepage_settings where id = 1), false),
      'legacy_draft', coalesce(v_saved.legacy_draft, false),
      'legacy_published', coalesce(v_saved.legacy_published, false))
    else '{}'::jsonb end;
end
$function$;

create or replace function runlift.admin_write_site_page(
  p_token uuid, p_page text, p_revision integer, p_blocks jsonb, p_publish boolean,
  p_modular boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_native constant text[] := case p_page
    when 'event' then array['format', 'venue', 'registration', 'participants', 'reels', 'training-card']
    when 'launch' then array['trial', 'training-card']
    when 'waiting' then array['training-card', 'trial']
    when 'group' then array['training-card', 'trial', 'group-links']
    when 'about' then array['about-story', 'about-values', 'about-session', 'reels', 'about-visit', 'about-schedule', 'about-news', 'training-card']
    when 'training' then array['workout', 'workout-program', 'trial', 'group-links']
    else '{}'::text[] end;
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
  v_legacy boolean := p_page in ('launch', 'waiting') and p_modular is not true;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_page is null or p_page not in ('event', 'launch', 'waiting', 'group', 'about', 'training', 'online')
    or p_revision is null or p_revision < 0 or p_publish is null
    or jsonb_typeof(p_blocks) is distinct from 'array' then
    raise exception 'page_invalid';
  end if;
  if jsonb_array_length(p_blocks) > (case when v_legacy then 16 else 20 end) then raise exception 'page_invalid'; end if;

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
      if v_legacy or v_kind = any(v_sections) or (
        v_kind = 'about-story' and (
          v_block - (v_common || array['title','body']) <> '{}'::jsonb
          or (v_block ? 'title' and (jsonb_typeof(v_block->'title') <> 'string' or char_length(v_block->>'title') > 100))
          or (v_block ? 'body' and (jsonb_typeof(v_block->'body') <> 'string' or char_length(v_block->>'body') > 700))
        )
      ) or (v_kind <> 'about-story' and v_block - v_common <> '{}'::jsonb) then
        raise exception 'page_invalid';
      end if;
      v_sections := array_append(v_sections, v_kind);
      continue;
    end if;

    if (p_page = 'online' and v_kind <> 'cta')
      or v_kind not in ('banner', 'copy', 'story', 'cta')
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
      or (p_page = 'online' and (btrim(v_block->>'eyebrow', v_whitespace) = '' or v_href !~ v_https_url))
      or (p_page <> 'online' and ((btrim(v_block->>'label', v_whitespace) = '') <> (v_href = '')))
    ) then
      raise exception 'page_incomplete';
    end if;
  end loop;

  -- Pe o pagină fără revizie, numai prima inserare reușește. La o pagină
  -- existentă, UPDATE verifică revizia și după așteptarea unui rând blocat.
  if p_revision = 0 then
    insert into runlift.site_pages (page, revision, draft, published, published_at, legacy_draft, legacy_published)
    values (p_page, 1, p_blocks, case when p_publish then p_blocks end, case when p_publish then now() end,
      v_legacy, p_publish and v_legacy)
    on conflict (page) do nothing
    returning * into v_saved;
  else
    update runlift.site_pages
    set revision = revision + 1,
        draft = p_blocks,
        published = case when p_publish then p_blocks else published end,
        published_at = case when p_publish then now() else published_at end,
        legacy_draft = v_legacy, legacy_published = case when p_publish then v_legacy else legacy_published end
    where page = p_page and revision = p_revision and (not v_legacy or legacy_draft)
    returning * into v_saved;
  end if;
  if not found then raise exception 'page_conflict'; end if;

  if p_publish then
    insert into runlift.admin_events (tip, detaliu)
    values ('site_page_published', jsonb_build_object('page', p_page, 'revision', v_saved.revision));
  end if;
  return runlift.admin_read_site_page(p_token, p_page);
end
$function$;

commit;
