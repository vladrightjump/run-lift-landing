-- Obiectivele membrilor, într-o singură listă, și răspunsul organizatorilor la fiecare.
--  • Fiecare obiectiv are rândul lui, deci poate primi un răspuns și poate fi marcat ca atins.
--  • Obiectivele spuse botului în /profil și cele scrise în cont stau împreună.
--  • `member_accounts.goal` rămâne lista celor active, câte unul pe rând: paginile vechi, cererile
--    de acces și unirea conturilor o citesc și o scriu ca înainte, iar un trigger ține rândurile la zi.
-- Patru funcții existente primesc câte o schimbare punctuală, peste corpul din producție.
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;

create table if not exists runlift.member_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references runlift.member_accounts(user_id) on delete cascade,
  -- Pentru cine a scris botului și nu are încă un cont; la deschiderea contului, rândul trece la el.
  telegram_user_id bigint,
  text text not null check (length(btrim(text)) between 1 and 400),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  achieved_at timestamptz,
  reply text check (length(btrim(reply)) between 1 and 600),
  -- Obiectivul așa cum era când s-a scris răspunsul: dacă omul îl schimbă, cere un răspuns nou.
  reply_to text,
  reply_by text,
  replied_at timestamptz,
  constraint member_goals_owner check (num_nonnulls(user_id,telegram_user_id)=1)
);
create index if not exists member_goals_user on runlift.member_goals(user_id);
create index if not exists member_goals_telegram on runlift.member_goals(telegram_user_id);
alter table runlift.member_goals enable row level security;
revoke all on table runlift.member_goals from public, anon, authenticated, service_role;

-- ── O singură listă ───────────────────────────────────────────────────────────

create or replace function runlift.goal_line(p_text text)
returns text language sql immutable set search_path to '' as $$
  select nullif(btrim(left(btrim(regexp_replace(p_text,'\s+',' ','g')),400)),'')
$$;

-- Aduce rândurile active la lista scrisă. Când lipsesc și apar tot atâtea, sunt obiective
-- reformulate, deci își păstrează răspunsul.
create or replace function runlift.sync_goals(p_user uuid, p_telegram bigint, p_list text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  lines text[];
  gone uuid[];
  fresh text[];
begin
  select coalesce(array_agg(line order by n),'{}') into lines from (
    select btrim(t.line,E' \t\r') as line, min(t.n) as n
      from regexp_split_to_table(coalesce(p_list,''),E'\n') with ordinality t(line,n)
      where btrim(t.line,E' \t\r')<>'' group by 1) l;
  select coalesce(array_agg(g.id order by g.position,g.created_at),'{}') into gone from runlift.member_goals g
    where (g.user_id=p_user or g.telegram_user_id=p_telegram) and g.achieved_at is null and g.text<>all(lines);
  select coalesce(array_agg(l.line order by l.n),'{}') into fresh from unnest(lines) with ordinality l(line,n)
    where not exists(select from runlift.member_goals g
      where (g.user_id=p_user or g.telegram_user_id=p_telegram) and g.achieved_at is null and g.text=l.line);
  if cardinality(gone)=cardinality(fresh) then
    update runlift.member_goals g set text=c.line from unnest(gone,fresh) c(id,line) where g.id=c.id;
  else
    delete from runlift.member_goals where id=any(gone);
    insert into runlift.member_goals(user_id,telegram_user_id,text) select p_user,p_telegram,line from unnest(fresh) line;
  end if;
  update runlift.member_goals g set position=array_position(lines,g.text)
    where (g.user_id=p_user or g.telegram_user_id=p_telegram) and g.achieved_at is null
      and g.position is distinct from array_position(lines,g.text);
end $$;

create or replace function runlift.account_goals_changed()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform runlift.sync_goals(new.user_id,null,new.goal);
  return null;
end $$;
drop trigger if exists account_goals_changed on runlift.member_accounts;
create trigger account_goals_changed after insert or update of goal on runlift.member_accounts
  for each row execute function runlift.account_goals_changed();

-- Scrie lista contului din rânduri. Peste 400 de caractere, constrângerea coloanei refuză tot.
create or replace function runlift.write_goals(uid uuid)
returns void language sql security definer set search_path to '' as $$
  update runlift.member_accounts set goal=coalesce((select string_agg(g.text,E'\n' order by g.position,g.created_at)
    from runlift.member_goals g where g.user_id=uid and g.achieved_at is null),'') where user_id=uid
$$;

-- Obiectivele spuse botului trec în cont. Ce nu încape rămâne pe omul din Telegram și se vede tot în admin.
create or replace function runlift.adopt_telegram_goals(uid uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  goal runlift.member_goals;
  twin runlift.member_goals;
begin
  for goal in select g.* from runlift.member_goals g join public.members m on m.telegram_user_id=g.telegram_user_id
      join runlift.member_dashboards d on d.member_id=m.id where d.user_id=uid order by g.position,g.created_at loop
    select * into twin from runlift.member_goals where user_id=uid and achieved_at is null and text=goal.text limit 1;
    if twin.id is not null then
      -- Același obiectiv în ambele locuri: rămâne cel cu răspuns.
      if twin.reply is not null or goal.reply is null then
        delete from runlift.member_goals where id=goal.id;
        continue;
      end if;
      delete from runlift.member_goals where id=twin.id;
    end if;
    update runlift.member_goals set user_id=uid, telegram_user_id=null,
        position=coalesce(twin.position,(select max(position)+1 from runlift.member_goals where user_id=uid and achieved_at is null),1)
      where id=goal.id and (select coalesce(sum(length(text)+1),0) from runlift.member_goals
        where user_id=uid and achieved_at is null)+length(goal.text)<=400;
  end loop;
  perform runlift.write_goals(uid);
end $$;

create or replace function runlift.telegram_linked()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.member_id is not null then perform runlift.adopt_telegram_goals(new.user_id); end if;
  return null;
end $$;
drop trigger if exists telegram_linked on runlift.member_dashboards;
create trigger telegram_linked after insert or update of member_id on runlift.member_dashboards
  for each row execute function runlift.telegram_linked();

create or replace function runlift.telegram_goal_changed()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  uid uuid;
  before text := case when tg_op='UPDATE' then runlift.goal_line(old.training_goal) end;
  after text := runlift.goal_line(new.training_goal);
begin
  if before is not distinct from after then return null; end if;
  select d.user_id into uid from runlift.member_dashboards d join public.members m on m.id=d.member_id
    where m.telegram_user_id=new.telegram_user_id;
  if uid is not null then
    if after is null then
      delete from runlift.member_goals where user_id=uid and achieved_at is null and text=before;
    else
      update runlift.member_goals set text=after where user_id=uid and achieved_at is null and text=before
        and (select sum(length(text)+1)-1 from runlift.member_goals where user_id=uid and achieved_at is null)
          -length(before)+length(after)<=400;
    end if;
    if found then perform runlift.write_goals(uid); return null; end if;
  end if;
  perform runlift.sync_goals(null,new.telegram_user_id,after);
  if uid is not null then perform runlift.adopt_telegram_goals(uid); end if;
  return null;
end $$;
drop trigger if exists telegram_goal_changed on public.telegram_member_profiles;
create trigger telegram_goal_changed after insert or update of training_goal on public.telegram_member_profiles
  for each row execute function runlift.telegram_goal_changed();

-- ── În cont ───────────────────────────────────────────────────────────────────

create or replace function runlift.account_goals(uid uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'text',g.text,'achieved_at',g.achieved_at,'reply',g.reply,
      'reply_to',g.reply_to,'reply_by',g.reply_by,'replied_at',g.replied_at)
    order by g.achieved_at desc nulls first, g.position, g.created_at),'[]')
  from runlift.member_goals g where g.user_id=uid
$$;

create or replace function runlift.change_goal(uid uuid, p_data jsonb)
returns void language plpgsql security definer set search_path to '' as $$
declare
  op text := p_data->>'op';
  goal_id uuid := (p_data->>'id')::uuid;
  line text := runlift.goal_line(p_data->>'text');
  last integer := coalesce((select max(position) from runlift.member_goals where user_id=uid and achieved_at is null),0);
begin
  if op='add' then
    if (select count(*) from runlift.member_goals where user_id=uid)>=200 then raise exception 'too_many_goals'; end if;
    insert into runlift.member_goals(user_id,text,position) select uid,line,last+1
      where not exists(select from runlift.member_goals where user_id=uid and achieved_at is null and text=line);
  elsif op='edit' then
    update runlift.member_goals set text=line where id=goal_id and user_id=uid and achieved_at is null;
  elsif op='delete' then
    delete from runlift.member_goals where id=goal_id and user_id=uid;
  elsif op='achieve' then
    update runlift.member_goals set achieved_at=now() where id=goal_id and user_id=uid and achieved_at is null;
  elsif op='reopen' then
    update runlift.member_goals set achieved_at=null, position=last+1 where id=goal_id and user_id=uid and achieved_at is not null;
  else raise exception 'action_invalid'; end if;
  perform runlift.write_goals(uid);
end $$;

-- ── În admin ──────────────────────────────────────────────────────────────────

-- Câte un om, cu obiectivele lui. Cine a ieșit din grupul Telegram nu mai apare.
create or replace function runlift.admin_goals(p_token uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return (
    with goals as (
      select g.*, m.id as member_id, m.telegram_username,
        coalesce(m.id::text,g.user_id::text,g.telegram_user_id::text) as person,
        coalesce(nullif(btrim(concat_ws(' ',a.first_name,a.last_name)),''),m.full_name,p.display_name,'Fără nume') as name
      from runlift.member_goals g
      left join runlift.member_accounts a on a.user_id=g.user_id
      left join runlift.member_dashboards d on d.user_id=g.user_id
      left join public.members m on m.id=d.member_id or m.telegram_user_id=g.telegram_user_id
      left join public.telegram_member_profiles p on p.telegram_user_id=g.telegram_user_id
      left join public.telegram_group_memberships s on s.telegram_user_id=coalesce(m.telegram_user_id,g.telegram_user_id)
      where coalesce(s.state,'unknown') not in ('left','kicked')
    ), people as (
      select person, min(name) as name, (array_agg(member_id))[1] as member_id, min(telegram_username) as username,
        jsonb_agg(jsonb_build_object('id',id,'text',text,'created_at',created_at,'achieved_at',achieved_at,'reply',reply,
          'reply_to',reply_to,'reply_by',reply_by,'replied_at',replied_at) order by achieved_at desc nulls first,position,created_at) as goals,
        min(created_at) filter (where achieved_at is null and reply_to is distinct from text) as waiting
      from goals group by person
    )
    select coalesce(jsonb_agg(jsonb_build_object('person',person,'name',name,'member_id',member_id,'username',username,'goals',goals,
      'came',case when member_id is not null then (select count(*) from public.attendance a
        join public.training_sessions t on t.id=a.session_id where a.member_id=people.member_id and a.response='yes' and t.status<>'cancelled'
          and t.session_date>(now() at time zone 'Europe/Chisinau')::date-30
          and t.session_date+t.starts_at<=now() at time zone 'Europe/Chisinau') end)
      order by waiting nulls last,name),'[]') from people);
end $$;

-- `p_goal` e obiectivul văzut de organizator: dacă omul l-a schimbat între timp, răspunsul nu se salvează.
-- Fără text, răspunsul se șterge. O corectură nu mai trimite încă un mesaj.
create or replace function runlift.admin_goal_reply(p_token uuid, p_id uuid, p_goal text, p_text text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  goal runlift.member_goals;
  answer text := nullif(btrim(p_text,E' \t\r\n'),'');
  author text;
  recipient bigint;
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  select * into goal from runlift.member_goals where id=p_id for update;
  if goal.id is null or goal.text is distinct from p_goal then raise exception 'goal_changed'; end if;
  if answer is null then
    update runlift.member_goals set reply=null,reply_to=null,reply_by=null,replied_at=null where id=p_id;
    return runlift.admin_goals(p_token);
  end if;
  -- Un nume de utilizator poate fi o adresă de email, iar membrul nu trebuie s-o vadă.
  select coalesce(nullif(btrim(a.first_name),''),case when u.username not like '%@%' then initcap(u.username) end,'Un organizator')
    into author from runlift.admin_sessions s join runlift.admin_users u on u.id=s.user_id
    left join runlift.member_accounts a on a.user_id=u.member_id where s.token=p_token;
  update runlift.member_goals set reply=answer,reply_to=text,reply_by=author,replied_at=now() where id=p_id;
  if goal.reply is null or goal.reply_to is distinct from goal.text then
    select coalesce(goal.telegram_user_id,m.telegram_user_id) into recipient from (select 1) one
      left join runlift.member_dashboards d on d.user_id=goal.user_id left join public.members m on m.id=d.member_id;
    insert into runlift.member_access_notices(telegram_user_id,action) select recipient,'goal_reply'
      where recipient is not null and not exists(select from runlift.member_access_notices n
        where n.telegram_user_id=recipient and n.action='goal_reply' and n.claimed_at is null);
  end if;
  return runlift.admin_goals(p_token);
end $$;

do $$ declare f text; begin
  foreach f in array array['goal_line(text)','sync_goals(uuid,bigint,text)','account_goals_changed()','write_goals(uuid)',
    'adopt_telegram_goals(uuid)','telegram_linked()','telegram_goal_changed()','account_goals(uuid)','change_goal(uuid,jsonb)',
    'admin_goals(uuid)','admin_goal_reply(uuid,uuid,text,text)'] loop
    execute format('revoke all on function runlift.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function runlift.admin_goals(uuid), runlift.admin_goal_reply(uuid,uuid,text,text) to anon, authenticated, service_role;

-- ── Schimbările din funcțiile existente ───────────────────────────────────────

-- Fiecare loc trebuie să apară exact o dată; altfel migrarea se oprește fără să schimbe nimic.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('runlift.account_dashboard(uuid,text,jsonb)', 'if p_action=''dash_goal'' then',
      'if p_action=''dash_goals'' then
    perform runlift.change_goal(uid,p_data);
  elsif p_action=''dash_goal'' then'),
    ('runlift.account_dashboard(uuid,text,jsonb)', '''goal'',board.monthly_goal,',
      '''goals'',runlift.account_goals(uid),
    ''goal'',board.monthly_goal,'),
    -- Formularul cu datele profilului nu mai trimite obiectivele, deci nu le poate goli.
    ('runlift.account_portal(uuid,text,text,jsonb)', 'goal=coalesce(trim(p_data->>''goal''),''''),',
      'goal=case when p_data ? ''goal'' then coalesce(trim(p_data->>''goal''),'''') else goal end,'),
    -- La unire rămân obiectivele contului păstrat; cele atinse, și lista când el n-are una, trec cu răspunsurile lor.
    ('runlift.member_email_exchange(text,uuid,text,text)', 'update runlift.member_results set user_id=other where user_id=uid;',
      'update runlift.member_goals set user_id=other where user_id=uid and (achieved_at is not null or kept.goal='''');
  update runlift.member_results set user_id=other where user_id=uid;'),
    -- Obiectivul spus botului ajunge în contul nou prin `telegram_linked`, cu tot cu răspuns.
    ('runlift.member_entry(text,boolean)', 'values(uid,person.id,now());
    update runlift.member_accounts set goal=left(p.training_goal,400) from public.telegram_member_profiles p
      where user_id=uid and p.telegram_user_id=telegram and p.training_goal is not null;', 'values(uid,person.id,now());')
  ) as v(target, old, new) loop
    body := pg_get_functiondef(change.target::regprocedure);
    continue when position(change.new in body) > 0 and (position(change.old in change.new) > 0 or position(change.old in body) = 0);
    if (length(body)-length(replace(body,change.old,'')))/length(change.old) <> 1 then
      raise exception 'corp neasteptat: %', change.target; end if;
    execute replace(body,change.old,change.new);
  end loop;
end $$;

-- ── Ce există deja ────────────────────────────────────────────────────────────

-- Doar la prima rulare: mai târziu, un obiectiv șters din cont nu trebuie readus din bot.
do $$ begin
  if exists(select from runlift.member_goals) then return; end if;
  perform runlift.sync_goals(user_id,null,goal) from runlift.member_accounts where goal<>'';
  perform runlift.sync_goals(null,telegram_user_id,runlift.goal_line(training_goal)) from public.telegram_member_profiles
    where runlift.goal_line(training_goal) is not null;
  perform runlift.adopt_telegram_goals(user_id) from runlift.member_dashboards where member_id is not null;
end $$;

commit;
