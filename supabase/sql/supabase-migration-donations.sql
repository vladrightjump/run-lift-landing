-- Private monthly register. Telegram identity survives deduplication of gym records.
create table runlift.donation_months (
  month date primary key check (month >= date '2027-01-01' and extract(day from month)=1),
  message text not null check (length(btrim(message)) between 1 and 600),
  revision integer not null default 1
);
create table runlift.donation_members (
  month date references runlift.donation_months,
  recipient bigint check (recipient > 0),
  name text not null,
  donated_on date check (donated_on >= month and donated_on < month + interval '1 month'),
  excluded boolean not null default false check (not excluded or donated_on is null),
  due_at timestamptz,
  delivery text check (delivery in ('queued','sending','sent','failed','unknown')),
  claimed_at timestamptz,
  primary key (month, recipient)
);
create index donation_due on runlift.donation_members(due_at) where delivery='queued';
alter table runlift.donation_months enable row level security;
alter table runlift.donation_members enable row level security;
revoke all on runlift.donation_months, runlift.donation_members from public,anon,authenticated,service_role;

create function runlift.donation_roster()
returns table (recipient bigint, name text, dm boolean)
language sql stable security definer set search_path='' as $$
  select m.telegram_user_id, m.full_name, m.bot_dm_enabled
    from public.members m join public.telegram_group_memberships g using (telegram_user_id)
    where m.status='active' and not m.is_admin and m.telegram_user_id>0 and g.state='in_group'
$$;

-- Both surfaces use the same validation and optimistic revision. Reading an
-- unopened month is a preview only. Sync never replaces an existing entry.
create function runlift.donations(p_month date, p_change jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  today date := runlift.sala_azi();
  current_month date := date_trunc('month',today)::date;
  period date := coalesce(p_month,greatest(date '2027-01-01',current_month));
  default_message text := 'Salut! Dacă dorești să contribui la Run + Lift luna aceasta, poți aduce donația la următorul antrenament. Mulțumim!';
  action text := coalesce(p_change->>'action','read');
  version integer;
  body text;
  received date;
  scheduled date;
  due timestamptz;
  people jsonb;
begin
  if period < date '2027-01-01' or period > current_month + interval '1 month'
     or extract(day from period)<>1 then raise exception 'invalid_month'; end if;

  if action <> 'read' then
    perform pg_advisory_xact_lock(hashtextextended('donations/' || period::text,0));
    select revision into version from runlift.donation_months where month=period for update;
    if coalesce(version,0) is distinct from (p_change->>'revision')::integer then
      raise exception 'stale_register';
    end if;
    if action='sync' and period>=current_month then
      insert into runlift.donation_months(month,message) values(period,default_message) on conflict do nothing;
      insert into runlift.donation_members(month,recipient,name)
        select period,r.recipient,r.name from runlift.donation_roster() r on conflict do nothing;
    elsif version is null then raise exception 'unopened_month';
    elsif action='member' then
      received := (p_change->>'date')::date;
      if received>today or jsonb_typeof(p_change->'excluded') is distinct from 'boolean'
        then raise exception 'invalid_record'; end if;
      update runlift.donation_members set donated_on=received, excluded=(p_change->>'excluded')::boolean,
        delivery=case when delivery='queued' then null else delivery end
        where month=period and recipient=(p_change->>'id')::bigint and delivery is distinct from 'sending';
      if not found then raise exception 'member_unavailable'; end if;
    elsif action='message' and period>=current_month then
      if exists(select from runlift.donation_members where month=period and delivery='queued')
        then raise exception 'cancel_first'; end if;
      update runlift.donation_months set message=btrim(p_change->>'message') where month=period;
    elsif action='remind' and period>=current_month then
      scheduled := (p_change->>'date')::date;
      due := coalesce((scheduled + time '10:00') at time zone 'Europe/Chisinau',now());
      if due<now() or date_trunc('month',coalesce(scheduled,today))::date<>period then
        raise exception 'invalid_schedule'; end if;
      update runlift.donation_members d set due_at=due, delivery='queued', claimed_at=null
        from runlift.donation_roster() r
        where d.month=period and d.recipient=r.recipient and r.dm
          and not d.excluded and d.donated_on is null and (d.delivery is null or d.delivery='failed')
          and jsonb_typeof(p_change->'ids')='array' and (p_change->'ids') ? d.recipient::text;
      if not found then raise exception 'nobody_eligible'; end if;
    elsif action='cancel' then
      update runlift.donation_members set delivery=null,due_at=null where month=period and delivery='queued';
    else raise exception 'invalid_action'; end if;
    update runlift.donation_months set revision=revision+1 where month=period;
  end if;
  select revision,message into version,body from runlift.donation_months where month=period;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.recipient::text,'name',d.name,'date',d.donated_on,'excluded',d.excluded,
      'dm',coalesce(r.dm,false),'delivery',d.delivery,
      'due',case when d.delivery='queued' then to_char(d.due_at at time zone 'Europe/Chisinau','YYYY-MM-DD HH24:MI') end
    ) order by d.name,d.recipient),'[]') into people
    from runlift.donation_members d left join runlift.donation_roster() r on r.recipient=d.recipient
    where d.month=period;
  return jsonb_build_object('month',period,'today',today,'revision',coalesce(version,0),
    'message',coalesce(body,default_message),'members',people,
    'firstSchedule',greatest(period,today + case when (now() at time zone 'Europe/Chisinau')::time >= time '10:00' then 1 else 0 end),
    'newCount',(select count(*) from runlift.donation_roster() r where not exists
      (select from runlift.donation_members d where d.month=period and d.recipient=r.recipient)));
end $$;

create function runlift.admin_sala_donations(p_token uuid,p_month date,p_change jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  return runlift.donations(p_month,p_change);
end $$;

-- Claim once. A lost Telegram response is never permission to send twice.
create function runlift.claim_donation()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item record;
begin
  update runlift.donation_members set delivery='unknown'
    where delivery='sending' and claimed_at<now()-interval '5 minutes';
  for item in select month,recipient,due_at from runlift.donation_members
    where delivery='queued' and due_at<=now() order by due_at for update skip locked
  loop
    if item.month<>date_trunc('month',runlift.sala_azi())::date or item.due_at<now()-interval '2 hours'
       or not exists(select from runlift.donation_roster() r where r.recipient=item.recipient and r.dm)
    then
      update runlift.donation_members set delivery='failed' where month=item.month and recipient=item.recipient;
      continue;
    end if;
    update runlift.donation_members set delivery='sending',claimed_at=now()
      where month=item.month and recipient=item.recipient and donated_on is null and not excluded;
    if found then
      return jsonb_build_object('month',item.month,'id',item.recipient::text,
        'message',(select message from runlift.donation_months where month=item.month));
    end if;
  end loop;
  return null;
end $$;

create function runlift.finish_donation(p_month date,p_id bigint,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_status in ('sent','failed','unknown') then
    update runlift.donation_members set delivery=p_status
      where month=p_month and recipient=p_id and delivery='sending';
  end if;
end $$;

revoke all on function runlift.donation_roster(),runlift.donations(date,jsonb),
  runlift.admin_sala_donations(uuid,date,jsonb),runlift.claim_donation(),runlift.finish_donation(date,bigint,text)
  from public,anon,authenticated,service_role;
grant execute on function runlift.admin_sala_donations(uuid,date,jsonb) to anon;
grant execute on function runlift.donations(date,jsonb),runlift.claim_donation(),runlift.finish_donation(date,bigint,text) to service_role;
notify pgrst,'reload schema';
