-- Instantaneul tabelelor grupului de antrenament din schema `public` (proiectul
-- ironworks-gym): fostul gym-app + botul de Telegram.
--
-- Generat din baza REALĂ, nu scris de mână: `scripts/schema-snapshot-sala.sql`
-- conține interogarea care îl reproduce. E fixture-ul pe care rulează testele SQL
-- ale grupului (`tests/unit/sql/sala.test.ts`) pe un Postgres în proces (PGlite),
-- lângă `supabase/schema/runlift.sql`.
--
-- NU se aplică nicăieri: nu e o migrare. Ăsta e „ce e acum în producție",
-- regenerat după fiecare migrare care atinge tabelele grupului — vezi MIGRATIONS.md.
--
-- Ultima regenerare: 12 decembrie 2026 (mesaje private la antrenament).

create table public.attendance (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  member_id uuid not null,
  response text not null,
  is_first_training boolean default false not null,
  responded_at timestamp with time zone default now() not null
);

create table public.attendance_log (
  id uuid default gen_random_uuid() not null,
  session_id uuid,
  member_id uuid,
  telegram_user_id bigint,
  response text not null,
  source text default 'telegram'::text not null,
  created_at timestamp with time zone default now() not null
);

create table public.bot_actions (
  id uuid default gen_random_uuid() not null,
  action text not null,
  member_id uuid,
  telegram_user_id bigint,
  status text default 'pending'::text not null,
  result text,
  created_at timestamp with time zone default now() not null,
  processed_at timestamp with time zone,
  payload jsonb,
  reviewed_at timestamp with time zone
);

create table public.bot_config (
  id smallint default 1 not null,
  enabled boolean default true not null,
  poll_days smallint[] default '{1,3}'::smallint[] not null,
  poll_time text default '20:00'::text not null,
  summary_days smallint[] default '{2,4}'::smallint[] not null,
  summary_time text default '06:00'::text not null,
  updated_at timestamp with time zone default now() not null,
  training_time text default '06:30'::text not null,
  location text default 'Parcul Dumitru Râșcanu'::text not null,
  auto_reminder_enabled boolean default true not null,
  reminder_threshold integer default 6 not null,
  poll_title text,
  poll_yes_label text,
  poll_no_label text,
  private_confirmation boolean default true not null,
  private_reminder_minutes integer default 60 not null
);

create table public.inactivity_reviews (
  id uuid default gen_random_uuid() not null,
  member_id uuid not null,
  anchor_date date not null,
  weeks_missed integer not null,
  status text default 'open'::text not null,
  snooze_until timestamp with time zone,
  decided_by bigint,
  decided_by_name text,
  decided_at timestamp with time zone,
  result text,
  bot_action_id uuid,
  messages jsonb default '[]'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.members (
  id uuid default gen_random_uuid() not null,
  full_name text not null,
  phone text,
  email text,
  membership_type text default 'Lunar'::text not null,
  monthly_due numeric(10,2),
  status text default 'active'::text not null,
  join_date date default CURRENT_DATE not null,
  created_at timestamp with time zone default now() not null,
  telegram_user_id bigint,
  telegram_username text,
  bot_dm_enabled boolean default false not null,
  is_admin boolean default false not null
);

create table public.payments (
  id uuid default gen_random_uuid() not null,
  member_id uuid,
  amount numeric(10,2) not null,
  payment_date date default CURRENT_DATE not null,
  payment_method text default 'Numerar'::text not null,
  payment_type text default 'Reînnoire'::text not null,
  notes text,
  recorded_by uuid,
  created_at timestamp with time zone default now() not null
);

create table public.telegram_birthday_deliveries (
  telegram_user_id bigint not null,
  greeting_year integer not null,
  outcome text default 'claimed'::text not null
);

create table public.telegram_birthday_preferences (
  telegram_user_id bigint not null,
  day integer,
  month integer,
  source text,
  enabled boolean default false not null,
  import_blocked boolean default false not null,
  revision bigint default 0 not null,
  birth_date date
);

create table public.telegram_feedback (
  id uuid not null,
  feeling integer not null,
  topics text[] not null,
  comment text,
  submitted_on date default ((now() AT TIME ZONE 'Europe/Chisinau'::text))::date not null
);

create table public.telegram_group_memberships (
  telegram_user_id bigint not null,
  chat_id text not null,
  state text default 'unknown'::text not null,
  observed_at timestamp with time zone,
  next_check_at timestamp with time zone default now() not null,
  check_failed boolean default false not null
);

create table public.telegram_member_profiles (
  telegram_user_id bigint not null,
  display_name text not null,
  birth_day integer,
  birth_month integer,
  birthday_greeting boolean default false not null,
  training_goal text,
  full_name text
);

create table public.telegram_profile_welcomes (
  telegram_user_id bigint not null,
  claimed_at timestamp with time zone default now() not null
);

create table public.telegram_unmatched (
  telegram_user_id bigint not null,
  username text,
  first_name text,
  last_name text,
  created_at timestamp with time zone default now() not null
);

create table public.training_sessions (
  id uuid default gen_random_uuid() not null,
  session_date date not null,
  starts_at time without time zone default '06:30:00'::time without time zone not null,
  location text default 'Parcul Dumitru Râșcanu'::text not null,
  poll_message_id bigint,
  status text default 'scheduled'::text not null,
  created_at timestamp with time zone default now() not null,
  poll_wording jsonb,
  poll_recorded_at timestamp with time zone,
  poll_roster uuid[]
);

create table public.trial_bookings (
  id uuid default gen_random_uuid() not null,
  prospect_id uuid not null,
  session_id uuid not null,
  status text default 'scheduled'::text not null,
  version integer default 1 not null,
  conditions_snapshot jsonb not null,
  accepted_at timestamp with time zone default now() not null,
  attendance_actor text,
  attendance_at timestamp with time zone,
  continuation text,
  continuation_at timestamp with time zone,
  session_start timestamp with time zone not null,
  session_location text not null,
  duration_minutes integer not null,
  created_at timestamp with time zone default now() not null
);

create table public.trial_config (
  id smallint default 1 not null,
  enabled boolean default false not null,
  bot_username text default ''::text not null,
  welcome_text text default ''::text not null,
  trial_conditions text default ''::text not null,
  trial_price text default ''::text not null,
  bring_text text default ''::text not null,
  continuation_conditions text default ''::text not null,
  duration_minutes integer default 60 not null,
  organizer_telegram_id bigint,
  contact_text text default ''::text not null,
  permissions_verified_at timestamp with time zone,
  updated_at timestamp with time zone default now() not null,
  message_texts jsonb default '{}'::jsonb not null
);

create table public.trial_events (
  id uuid default gen_random_uuid() not null,
  seq bigint generated always as identity not null,
  prospect_id uuid not null,
  kind text not null,
  occurred_at timestamp with time zone default clock_timestamp() not null,
  detail jsonb default '{}'::jsonb not null,
  backfilled boolean default false not null
);

create table public.trial_invitations (
  id uuid default gen_random_uuid() not null,
  booking_id uuid not null,
  telegram_user_id bigint not null,
  invite_link text not null,
  expires_at timestamp with time zone not null,
  revoked_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  prospect_id uuid,
  booking_version integer,
  status text default 'active'::text not null
);

create table public.trial_messages (
  id uuid default gen_random_uuid() not null,
  prospect_id uuid not null,
  booking_id uuid,
  booking_version integer,
  kind text not null,
  recipient_telegram_id bigint not null,
  due_at timestamp with time zone default now() not null,
  status text default 'pending'::text not null,
  attempts integer default 0 not null,
  lease_until timestamp with time zone,
  payload jsonb default '{}'::jsonb not null,
  result text,
  dedupe_key text not null,
  created_at timestamp with time zone default now() not null
);

create table public.trial_prospects (
  id uuid default gen_random_uuid() not null,
  telegram_user_id bigint not null,
  telegram_username text,
  full_name text,
  source text default 'direct'::text not null,
  stage text default 'interested'::text not null,
  conversation_step text default 'name'::text not null,
  dm_enabled boolean default true not null,
  member_id uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  telegram_first_name text,
  telegram_last_name text
);

create table public.trial_questions (
  id uuid default gen_random_uuid() not null,
  prospect_id uuid not null,
  body text not null,
  response text,
  status text default 'open'::text not null,
  created_at timestamp with time zone default now() not null,
  answered_at timestamp with time zone,
  telegram_message_id bigint
);

create table public.trial_reply_drafts (
  telegram_user_id bigint not null,
  question_id uuid not null,
  body text,
  expires_at timestamp with time zone not null,
  draft_id uuid default gen_random_uuid() not null
);

alter table public.attendance add constraint attendance_pkey PRIMARY KEY (id);
alter table public.attendance add constraint attendance_session_id_member_id_key UNIQUE (session_id, member_id);
alter table public.attendance_log add constraint attendance_log_pkey PRIMARY KEY (id);
alter table public.bot_actions add constraint bot_actions_pkey PRIMARY KEY (id);
alter table public.bot_config add constraint bot_config_pkey PRIMARY KEY (id);
alter table public.inactivity_reviews add constraint inactivity_reviews_pkey PRIMARY KEY (id);
alter table public.members add constraint members_pkey PRIMARY KEY (id);
alter table public.members add constraint members_telegram_user_id_key UNIQUE (telegram_user_id);
alter table public.payments add constraint payments_pkey PRIMARY KEY (id);
alter table public.telegram_birthday_deliveries add constraint telegram_birthday_deliveries_pkey PRIMARY KEY (telegram_user_id, greeting_year);
alter table public.telegram_birthday_preferences add constraint telegram_birthday_preferences_pkey PRIMARY KEY (telegram_user_id);
alter table public.telegram_feedback add constraint telegram_feedback_pkey PRIMARY KEY (id);
alter table public.telegram_group_memberships add constraint telegram_group_memberships_pkey PRIMARY KEY (telegram_user_id);
alter table public.telegram_member_profiles add constraint telegram_member_profiles_pkey PRIMARY KEY (telegram_user_id);
alter table public.telegram_profile_welcomes add constraint telegram_profile_welcomes_pkey PRIMARY KEY (telegram_user_id);
alter table public.telegram_unmatched add constraint telegram_unmatched_pkey PRIMARY KEY (telegram_user_id);
alter table public.training_sessions add constraint training_sessions_pkey PRIMARY KEY (id);
alter table public.training_sessions add constraint training_sessions_session_date_key UNIQUE (session_date);
alter table public.trial_bookings add constraint trial_bookings_pkey PRIMARY KEY (id);
alter table public.trial_config add constraint trial_config_pkey PRIMARY KEY (id);
alter table public.trial_events add constraint trial_events_pkey PRIMARY KEY (id);
alter table public.trial_invitations add constraint trial_invitations_invite_link_key UNIQUE (invite_link);
alter table public.trial_invitations add constraint trial_invitations_pkey PRIMARY KEY (id);
alter table public.trial_messages add constraint trial_messages_dedupe_key_key UNIQUE (dedupe_key);
alter table public.trial_messages add constraint trial_messages_pkey PRIMARY KEY (id);
alter table public.trial_prospects add constraint trial_prospects_pkey PRIMARY KEY (id);
alter table public.trial_prospects add constraint trial_prospects_telegram_user_id_key UNIQUE (telegram_user_id);
alter table public.trial_questions add constraint trial_questions_pkey PRIMARY KEY (id);
alter table public.trial_reply_drafts add constraint trial_reply_drafts_pkey PRIMARY KEY (telegram_user_id);
alter table public.attendance add constraint attendance_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE;
alter table public.attendance add constraint attendance_session_id_fkey FOREIGN KEY (session_id) REFERENCES training_sessions(id) ON DELETE CASCADE;
alter table public.attendance_log add constraint attendance_log_session_id_fkey FOREIGN KEY (session_id) REFERENCES training_sessions(id) ON DELETE SET NULL;
alter table public.bot_actions add constraint bot_actions_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;
alter table public.inactivity_reviews add constraint inactivity_reviews_bot_action_id_fkey FOREIGN KEY (bot_action_id) REFERENCES bot_actions(id);
alter table public.inactivity_reviews add constraint inactivity_reviews_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE;
alter table public.payments add constraint payments_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;
alter table public.payments add constraint payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id);
alter table public.trial_bookings add constraint trial_bookings_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES trial_prospects(id);
alter table public.trial_bookings add constraint trial_bookings_session_id_fkey FOREIGN KEY (session_id) REFERENCES training_sessions(id);
alter table public.trial_events add constraint trial_events_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES trial_prospects(id) ON DELETE CASCADE;
alter table public.trial_invitations add constraint trial_invitations_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES trial_bookings(id);
alter table public.trial_invitations add constraint trial_invitations_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES trial_prospects(id);
alter table public.trial_messages add constraint trial_messages_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES trial_bookings(id);
alter table public.trial_messages add constraint trial_messages_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES trial_prospects(id);
alter table public.trial_prospects add constraint trial_prospects_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(id);
alter table public.trial_questions add constraint trial_questions_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES trial_prospects(id);
alter table public.trial_reply_drafts add constraint trial_reply_drafts_question_id_fkey FOREIGN KEY (question_id) REFERENCES trial_questions(id);

CREATE INDEX attendance_log_session_idx ON public.attendance_log USING btree (session_id, created_at);
CREATE INDEX attendance_member_idx ON public.attendance USING btree (member_id);
CREATE INDEX attendance_session_idx ON public.attendance USING btree (session_id);
CREATE INDEX bot_actions_pending_idx ON public.bot_actions USING btree (created_at) WHERE (status = 'pending'::text);
CREATE INDEX idx_payments_date ON public.payments USING btree (payment_date);
CREATE INDEX idx_payments_member ON public.payments USING btree (member_id);
CREATE UNIQUE INDEX inactivity_reviews_active ON public.inactivity_reviews USING btree (member_id) WHERE (status = ANY (ARRAY['open'::text, 'postponed'::text, 'kick_queued'::text]));
CREATE INDEX telegram_feedback_submitted_on_idx ON public.telegram_feedback USING btree (submitted_on);
CREATE INDEX trial_events_prospect ON public.trial_events USING btree (prospect_id, occurred_at, seq);
CREATE INDEX trial_messages_due ON public.trial_messages USING btree (due_at) WHERE (status = 'pending'::text);
CREATE UNIQUE INDEX trial_one_open_booking ON public.trial_bookings USING btree (prospect_id) WHERE (status = ANY (ARRAY['scheduled'::text, 'awaiting_attendance'::text, 'attended'::text]));
CREATE UNIQUE INDEX trial_question_message_unique ON public.trial_questions USING btree (prospect_id, telegram_message_id);

create view public.member_attendance_stats with (security_invoker=true) as
 SELECT m.id,
    m.full_name,
    m.status,
    m.is_admin,
    m.telegram_user_id,
    m.telegram_username,
    m.bot_dm_enabled,
    m.join_date,
    count(a.id) FILTER (WHERE a.response = 'yes'::text) AS yes_count,
    count(a.id) FILTER (WHERE a.response = 'no'::text) AS no_count,
    max(ts.session_date) FILTER (WHERE a.response = 'yes'::text) AS last_attended
   FROM members m
     LEFT JOIN attendance a ON a.member_id = m.id
     LEFT JOIN training_sessions ts ON ts.id = a.session_id
  GROUP BY m.id;

create view public.monthly_summary with (security_invoker=on) as
 SELECT date_trunc('month'::text, payment_date::timestamp with time zone)::date AS month,
    sum(amount) AS total_income,
    count(*) AS num_payments,
    avg(amount) AS avg_payment
   FROM payments
  GROUP BY (date_trunc('month'::text, payment_date::timestamp with time zone)::date)
  ORDER BY (date_trunc('month'::text, payment_date::timestamp with time zone)::date) DESC;

create view public.telegram_training_members as
 SELECT m.id,
    m.full_name,
    m.phone,
    m.email,
    m.membership_type,
    m.monthly_due,
    m.status,
    m.join_date,
    m.created_at,
    m.telegram_user_id,
    m.telegram_username,
    m.bot_dm_enabled,
    m.is_admin
   FROM members m
     LEFT JOIN telegram_group_memberships g ON g.telegram_user_id = m.telegram_user_id
  WHERE m.status = 'active'::text AND m.telegram_user_id IS NOT NULL AND (COALESCE(g.state, 'unknown'::text) <> ALL (ARRAY['left'::text, 'kicked'::text]));

create view public.telegram_training_stats as
 SELECT s.id,
    s.full_name,
    s.status,
    s.is_admin,
    s.telegram_user_id,
    s.telegram_username,
    s.bot_dm_enabled,
    s.join_date,
    s.yes_count,
    s.no_count,
    s.last_attended
   FROM member_attendance_stats s
     JOIN telegram_training_members m ON m.id = s.id;

CREATE OR REPLACE FUNCTION public.claim_telegram_feedback_invite(p_include_custom boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_invite runlift.telegram_feedback_invites;
  v_failure text;
begin
  loop
    select * into v_invite
    from runlift.telegram_feedback_invites
    where (status = 'pending' or (status = 'sending' and deadline_at <= clock_timestamp()))
      and (message is null or p_include_custom is true)
    order by created_at, id
    limit 1
    for update skip locked;
    if not found then return null; end if;

    if v_invite.status = 'sending' then
      update runlift.telegram_feedback_invites
      set status = 'unconfirmed', result = 'delivery_unconfirmed'
      where id = v_invite.id;
      continue;
    end if;

    v_failure := null;
    if v_invite.member_id is not null then
      perform 1 from public.members
      where id = v_invite.member_id and status in ('active', 'paused')
        and bot_dm_enabled and telegram_user_id = v_invite.telegram_user_id
      for share;
      if not found then v_failure := 'member_unavailable'; end if;
    end if;
    if v_invite.deadline_at <= clock_timestamp() then v_failure := 'expired'; end if;

    if v_failure is not null then
      update runlift.telegram_feedback_invites
      set status = 'failed', result = v_failure
      where id = v_invite.id;
      continue;
    end if;

    update runlift.telegram_feedback_invites
    set status = 'sending', deadline_at = clock_timestamp() + interval '5 minutes'
    where id = v_invite.id;

    return jsonb_build_object('id', v_invite.id, 'member_id', v_invite.member_id,
      'telegram_user_id', v_invite.telegram_user_id) || case when v_invite.message is null then '{}'::jsonb
        else jsonb_build_object('message', v_invite.message) end;
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_telegram_profile_welcome(p_user_id bigint, p_chat_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.telegram_profile_welcomes (telegram_user_id)
  select g.telegram_user_id from public.telegram_group_memberships g
  where g.telegram_user_id = p_user_id and g.chat_id = p_chat_id and g.state = 'in_group'
    and not exists (select 1 from public.telegram_member_profiles p where p.telegram_user_id = p_user_id)
  on conflict (telegram_user_id) do nothing;
  return found;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.finish_telegram_feedback_invite(p_id uuid, p_status text, p_result text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_finished_at timestamptz := clock_timestamp();
begin
  if p_status is null or p_status not in ('sent', 'failed', 'unconfirmed') then
    raise exception 'invite_status_invalid';
  end if;

  update runlift.telegram_feedback_invites
  set status = case when deadline_at <= v_finished_at then 'unconfirmed' else p_status end,
      result = case when deadline_at <= v_finished_at then 'delivery_unconfirmed' else p_result end
  where id = p_id and status = 'sending';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_anchor(p_member uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select greatest(
    s.last_attended,
    s.join_date,
    (select max((coalesce(r.decided_at, r.updated_at) at time zone 'Europe/Chisinau')::date)
       from public.inactivity_reviews r
      where r.member_id = s.id and r.status in ('kept', 'kicked', 'left', 'refused'))
  )
  from public.member_attendance_stats s
  where s.id = p_member;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_candidates(p_today date)
 RETURNS TABLE(member_id uuid, full_name text, telegram_user_id bigint, telegram_username text, last_yes date, join_date date, anchor_date date, weeks_missed integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.full_name, c.telegram_user_id, c.telegram_username, c.last_attended, c.join_date, c.anchor, w.weeks
    from (
      select s.*, public.inactivity_anchor(s.id) as anchor
        from public.telegram_training_stats s
       where not s.is_admin
         and not exists (
           select 1 from public.inactivity_reviews r
            where r.member_id = s.id and r.status in ('open', 'postponed', 'kick_queued'))
    ) c
    cross join lateral (select public.inactivity_weeks(c.anchor, p_today) as weeks) w
   where w.weeks >= 3
   order by c.full_name;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_decide(p_review uuid, p_action text, p_actor bigint, p_name text, p_chat_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.inactivity_reviews;
  v_last date;
  v_in_group boolean;
  v_action uuid;
begin
  if p_action not in ('kick', 'postpone', 'keep') then
    raise exception 'inactivity_bad_action';
  end if;

  select * into r from public.inactivity_reviews where id = p_review for update;
  if not found then raise exception 'inactivity_review_missing'; end if;

  if r.status <> 'open' then
    return jsonb_build_object('outcome', 'already', 'review', public.inactivity_json(r.id));
  end if;

  if p_action = 'kick' then
    select s.last_attended into v_last from public.member_attendance_stats s where s.id = r.member_id;
    v_in_group := exists (select 1 from public.telegram_training_stats s where s.id = r.member_id);

    if v_last is not null and v_last > r.anchor_date then
      update public.inactivity_reviews
         set status = 'refused', result = 'returned', decided_by = p_actor, decided_by_name = p_name,
             decided_at = now(), updated_at = now()
       where id = r.id;
      return jsonb_build_object('outcome', 'refused', 'review', public.inactivity_json(r.id));
    end if;

    if not v_in_group then
      update public.inactivity_reviews
         set status = 'refused', result = 'left', decided_by = p_actor, decided_by_name = p_name,
             decided_at = now(), updated_at = now()
       where id = r.id;
      return jsonb_build_object('outcome', 'refused', 'review', public.inactivity_json(r.id));
    end if;

    begin
      v_action := public.queue_telegram_kick(r.member_id, null, p_chat_id, p_actor, p_name);
    exception when raise_exception then
      update public.inactivity_reviews
         set status = 'refused', result = sqlerrm, decided_by = p_actor, decided_by_name = p_name,
             decided_at = now(), updated_at = now()
       where id = r.id;
      return jsonb_build_object('outcome', 'refused', 'review', public.inactivity_json(r.id));
    end;
    update public.inactivity_reviews
       set status = 'kick_queued', bot_action_id = v_action, decided_by = p_actor, decided_by_name = p_name,
           decided_at = now(), updated_at = now()
     where id = r.id;
  elsif p_action = 'postpone' then
    update public.inactivity_reviews
       set status = 'postponed', snooze_until = now() + interval '7 days', decided_by = p_actor,
           decided_by_name = p_name, decided_at = now(), updated_at = now()
     where id = r.id;
  else
    update public.inactivity_reviews
       set status = 'kept', decided_by = p_actor, decided_by_name = p_name, decided_at = now(), updated_at = now()
     where id = r.id;
  end if;

  return jsonb_build_object('outcome', 'decided', 'review', public.inactivity_json(r.id));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_discard(p_review uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from public.inactivity_reviews
   where id = p_review and status = 'open' and messages = '[]'::jsonb;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_json(p_review uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select to_jsonb(r) || jsonb_build_object(
    'full_name', s.full_name,
    'telegram_user_id', s.telegram_user_id,
    'telegram_username', s.telegram_username,
    'last_yes', s.last_attended,
    'join_date', s.join_date
  )
  from public.inactivity_reviews r
  join public.member_attendance_stats s on s.id = r.member_id
  where r.id = p_review;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_kick_result(p_action uuid, p_ok boolean, p_result text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
begin
  update public.inactivity_reviews
     set status = case when p_ok then 'kicked' else 'kick_failed' end, result = p_result, updated_at = now()
   where bot_action_id = p_action and status = 'kick_queued'
  returning id into v_id;
  if v_id is null then return null; end if;
  return public.inactivity_json(v_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_maintain(p_today date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.inactivity_reviews;
  v_last date;
  v_change text;
  v_out jsonb := '[]'::jsonb;
begin
  for r in
    select * from public.inactivity_reviews
     where status in ('open', 'postponed')
     order by created_at
       for update
  loop
    select s.last_attended into v_last from public.member_attendance_stats s where s.id = r.member_id;
    v_change := null;

    if v_last is not null and v_last > r.anchor_date then
      update public.inactivity_reviews set status = 'returned', updated_at = now() where id = r.id;
      v_change := 'returned';
    elsif not exists (select 1 from public.telegram_training_stats s where s.id = r.member_id) then
      update public.inactivity_reviews set status = 'left', updated_at = now() where id = r.id;
      v_change := 'left';
    elsif r.status = 'postponed' and (r.snooze_until at time zone 'Europe/Chisinau')::date <= p_today then
      update public.inactivity_reviews
         set status = 'open', snooze_until = null, weeks_missed = public.inactivity_weeks(r.anchor_date, p_today),
             decided_by = null, decided_by_name = null, decided_at = null, messages = '[]'::jsonb, updated_at = now()
       where id = r.id;
      v_change := 'reopened';
    end if;

    if v_change is not null then
      v_out := v_out || jsonb_build_array(jsonb_build_object('change', v_change, 'review', public.inactivity_json(r.id)));
    end if;
  end loop;

  for r in
    update public.inactivity_reviews ir
       set status = case when a.status = 'done' then 'kicked' else 'kick_failed' end,
           result = coalesce(a.result, ir.result), updated_at = now()
      from public.bot_actions a
     where ir.status = 'kick_queued' and a.id = ir.bot_action_id and a.status <> 'pending'
    returning ir.*
  loop
    v_out := v_out || jsonb_build_array(jsonb_build_object('change', 'settled', 'review', public.inactivity_json(r.id)));
  end loop;
  return v_out;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_open(p_member uuid, p_anchor date, p_weeks integer)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.inactivity_reviews (member_id, anchor_date, weeks_missed)
  values (p_member, p_anchor, p_weeks)
  on conflict (member_id) where status in ('open', 'postponed', 'kick_queued') do nothing
  returning id;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_set_messages(p_review uuid, p_messages jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.inactivity_reviews
     set messages = p_messages, updated_at = now()
   where id = p_review;
$function$
;

CREATE OR REPLACE FUNCTION public.inactivity_weeks(p_anchor date, p_today date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(distinct date_trunc('week', t.session_date))::integer
    from public.training_sessions t
   where t.status <> 'cancelled'
     and t.session_date < p_today
     and date_trunc('week', t.session_date) > date_trunc('week', p_anchor);
$function$
;

CREATE OR REPLACE FUNCTION public.merge_members(keep uuid, remove uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r_tg bigint;
  r_un text;
  r_dm boolean;
BEGIN
  IF keep = remove THEN
    RAISE EXCEPTION 'Nu poți îmbina un membru cu el însuși';
  END IF;

  SELECT telegram_user_id, telegram_username, bot_dm_enabled
    INTO r_tg, r_un, r_dm
    FROM public.members WHERE id = remove;

  -- Drop duplicate attendance where the kept member already voted that session.
  DELETE FROM public.attendance a
   WHERE a.member_id = remove
     AND EXISTS (
       SELECT 1 FROM public.attendance b
        WHERE b.member_id = keep AND b.session_id = a.session_id
     );
  UPDATE public.attendance SET member_id = keep WHERE member_id = remove;
  UPDATE public.payments   SET member_id = keep WHERE member_id = remove;

  -- Free the unique telegram id on the removed row before copying it over.
  UPDATE public.members SET telegram_user_id = NULL WHERE id = remove;
  UPDATE public.members k SET
      telegram_user_id  = COALESCE(k.telegram_user_id, r_tg),
      telegram_username = COALESCE(k.telegram_username, r_un),
      bot_dm_enabled    = k.bot_dm_enabled OR COALESCE(r_dm, false)
   WHERE k.id = keep;

  DELETE FROM public.members WHERE id = remove;
END $function$
;

CREATE OR REPLACE FUNCTION public.queue_telegram_kick(p_member uuid, p_expected_id bigint, p_chat_id text, p_actor bigint, p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.members; v_id uuid;
begin
  select * into m from public.members where id = p_member for update;
  if not found then raise exception 'membru_inexistent'; end if;
  if m.is_admin then raise exception 'membru_admin'; end if;
  if m.telegram_user_id is null then raise exception 'fara_telegram'; end if;
  if p_expected_id is not null and p_expected_id <> m.telegram_user_id then raise exception 'telegram_changed'; end if;
  select id into v_id from public.bot_actions where action = 'kick_member'
    and member_id = m.id and status = 'pending' order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;
  insert into public.bot_actions (action, member_id, telegram_user_id, payload)
  values ('kick_member', m.id, m.telegram_user_id, jsonb_build_object(
    'sursa', case when p_actor is null then 'admin' else 'telegram' end,
    'organizator_id', p_actor, 'organizator', p_name, 'chat_id', p_chat_id)) returning id into v_id;
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.record_telegram_membership(p_user_id bigint, p_chat_id text, p_state text, p_observed_at timestamp with time zone, p_username text, p_first_name text, p_last_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_state not in ('in_group', 'left', 'kicked') or p_observed_at is null then
    raise exception 'membership_invalid';
  end if;
  insert into public.telegram_group_memberships as old
    (telegram_user_id, chat_id, state, observed_at, next_check_at)
  values (p_user_id, p_chat_id, p_state, p_observed_at, now() + interval '6 hours')
  on conflict (telegram_user_id) do update set
    chat_id = excluded.chat_id, state = excluded.state, observed_at = excluded.observed_at,
    next_check_at = excluded.next_check_at, check_failed = false
  where old.chat_id <> excluded.chat_id or old.observed_at is null or old.observed_at <= excluded.observed_at;
  if not found then return; end if; -- redelivered/stale event cannot undo a newer check
  if p_state = 'in_group' and not exists (select 1 from public.members where telegram_user_id = p_user_id) then
    insert into public.telegram_unmatched (telegram_user_id, username, first_name, last_name)
    values (p_user_id, p_username, p_first_name, p_last_name)
    on conflict (telegram_user_id) do update set username = excluded.username,
      first_name = excluded.first_name, last_name = excluded.last_name;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.release_telegram_profile_welcome(p_user_id bigint)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from public.telegram_profile_welcomes where telegram_user_id = p_user_id;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_birthday_candidates(p_date date)
 RETURNS TABLE(telegram_user_id bigint, source text, display_name text, revision bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p.telegram_user_id, p.source, coalesce(profile.display_name, m.full_name), p.revision
  from public.telegram_birthday_preferences p
  left join public.telegram_member_profiles profile on profile.telegram_user_id = p.telegram_user_id
  left join public.members m on m.telegram_user_id = p.telegram_user_id
  where p.enabled and p.day = extract(day from p_date) and p.month = extract(month from p_date)
    and not exists (
      select 1 from public.telegram_birthday_deliveries d
      where d.telegram_user_id = p.telegram_user_id and d.greeting_year = extract(year from p_date)
    )
  order by p.telegram_user_id;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_birthday_date_valid(p_day integer, p_month integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_day is null or p_month is null then p_day is null and p_month is null
    else p_month between 1 and 12 and p_day between 1 and case
      when p_month = 2 then 29
      when p_month in (4, 6, 9, 11) then 30
      else 31 end
  end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_birthday_preference(p_user_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    (select to_jsonb(p) - 'telegram_user_id' from public.telegram_birthday_preferences p
      where p.telegram_user_id = p_user_id),
    '{"day":null,"month":null,"source":null,"enabled":false,"import_blocked":false,"revision":0}'::jsonb
  );
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_change_birthday(p_user_id bigint, p_action text, p_day integer, p_month integer, p_lookup_ok boolean, p_expected_revision bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pref public.telegram_birthday_preferences;
  v_use_lookup boolean;
begin
  if p_action is null or p_action not in ('enable', 'disable', 'clear', 'refresh') then
    raise exception 'birthday_action_invalid';
  end if;
  if not public.telegram_birthday_date_valid(p_day, p_month) then raise exception 'birthday_invalid'; end if;
  if p_action <> 'refresh' then
    insert into public.telegram_birthday_preferences (telegram_user_id)
    values (p_user_id) on conflict (telegram_user_id) do nothing;
  end if;
  select * into v_pref from public.telegram_birthday_preferences where telegram_user_id = p_user_id for update;
  if not found or (p_expected_revision is not null and v_pref.revision <> p_expected_revision) then
    return public.telegram_birthday_preference(p_user_id);
  end if;

  v_use_lookup := p_lookup_ok is true and (v_pref.source is null or v_pref.source = 'telegram');
  if p_action = 'refresh' and (not v_pref.enabled or v_pref.import_blocked or not v_use_lookup) then
    return to_jsonb(v_pref) - 'telegram_user_id';
  end if;
  if p_action = 'enable' or p_action = 'refresh' then
    update public.telegram_birthday_preferences set
      enabled = true,
      import_blocked = false,
      day = case when v_use_lookup then p_day else day end,
      month = case when v_use_lookup then p_month else month end,
      source = case when v_use_lookup then case when p_day is not null then 'telegram' end else source end,
      revision = revision + 1
    where telegram_user_id = p_user_id;
  elsif p_action = 'disable' then
    update public.telegram_birthday_preferences set enabled = false, revision = revision + 1
    where telegram_user_id = p_user_id;
  else
    update public.telegram_birthday_preferences set
      day = null, month = null, source = null, enabled = false, import_blocked = true, revision = revision + 1
    where telegram_user_id = p_user_id;
    update public.telegram_member_profiles set birth_day = null, birth_month = null, birthday_greeting = false
    where telegram_user_id = p_user_id;
  end if;
  return public.telegram_birthday_preference(p_user_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_claim_birthday(p_user_id bigint, p_date date, p_revision bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform 1 from public.telegram_birthday_preferences
  where telegram_user_id = p_user_id and revision = p_revision and enabled
    and day = extract(day from p_date) and month = extract(month from p_date)
  for update;
  if not found then return false; end if;

  insert into public.telegram_birthday_deliveries (telegram_user_id, greeting_year)
  values (p_user_id, extract(year from p_date)::integer)
  on conflict (telegram_user_id, greeting_year) do nothing;
  return found;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_clear_obsolete_birth_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.birth_date is not distinct from old.birth_date
    and (new.day, new.month) is distinct from (old.day, old.month) then
    new.birth_date := null;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_feedback_report(p_page integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with counts as (
    select
      count(*) as total,
      count(*) filter (where feeling = 1) as feeling_1,
      count(*) filter (where feeling = 2) as feeling_2,
      count(*) filter (where feeling = 3) as feeling_3,
      count(*) filter (where feeling = 4) as feeling_4,
      count(*) filter (where 'run' = any(topics)) as run,
      count(*) filter (where 'strength' = any(topics)) as strength,
      count(*) filter (where 'technique' = any(topics)) as technique,
      count(*) filter (where 'beginners' = any(topics)) as beginners,
      count(*) filter (where 'social' = any(topics)) as social,
      count(*) filter (where 'other' = any(topics)) as other,
      count(comment) as comment_count
    from public.telegram_feedback
  ), comment_page as (
    select comment, submitted_on, id from public.telegram_feedback where comment is not null
    order by submitted_on desc, id desc
    limit 5 offset ((greatest(p_page, 1)::bigint - 1) * 5)
  )
  select jsonb_build_object(
    'total', total,
    'feelings', jsonb_build_array(feeling_1, feeling_2, feeling_3, feeling_4),
    'topics', jsonb_build_array(run, strength, technique, beginners, social, other),
    'comment_count', comment_count,
    'comments', coalesce(
      (select jsonb_agg(comment order by submitted_on desc, id desc) from comment_page), '[]'::jsonb
    )
  ) from counts;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_finish_birthday(p_user_id bigint, p_date date, p_outcome text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update public.telegram_birthday_deliveries set outcome = p_outcome
  where telegram_user_id = p_user_id and greeting_year = extract(year from p_date)
    and outcome = 'claimed' and p_outcome in ('sent', 'rejected', 'uncertain');
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_membership_candidates(p_chat_id text)
 RETURNS TABLE(telegram_user_id bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.telegram_group_memberships (telegram_user_id, chat_id)
  select m.telegram_user_id, p_chat_id from public.members m where m.telegram_user_id is not null
  union select n.telegram_user_id, p_chat_id from public.telegram_unmatched n where true
  on conflict on constraint telegram_group_memberships_pkey do update set chat_id = excluded.chat_id,
    state = 'unknown', observed_at = null, next_check_at = now(), check_failed = false
    where public.telegram_group_memberships.chat_id <> excluded.chat_id;
  return query select g.telegram_user_id from public.telegram_group_memberships g
    where g.next_check_at <= now() or g.chat_id <> p_chat_id
    order by g.next_check_at limit 10;
end $function$
;

CREATE OR REPLACE FUNCTION public.telegram_membership_retry(p_user_id bigint, p_chat_id text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.telegram_group_memberships set next_check_at = now() + interval '15 minutes', check_failed = true
    where telegram_user_id = p_user_id and chat_id = p_chat_id;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_profiles_report(p_page integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with profile_page as (
    select
      p.telegram_user_id, p.display_name, p.training_goal, (m.id is not null) as matched
    from public.telegram_member_profiles as p
    left join public.members as m on m.telegram_user_id = p.telegram_user_id
    order by matched, p.display_name, p.telegram_user_id
    limit 5 offset ((greatest(p_page, 1)::bigint - 1) * 5)
  )
  select jsonb_build_object(
    'total', (select count(*) from public.telegram_member_profiles),
    'profiles', coalesce(
      (select jsonb_agg(profile_page order by matched, display_name, telegram_user_id) from profile_page), '[]'::jsonb
    )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_read_onboarding_profile(p_user_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('display_name', coalesce(p.full_name, m.full_name, p.display_name),
    'training_goal', p.training_goal, 'birth_date', birthday.birth_date, 'birth_revision', coalesce(birthday.revision, 0))
  from (select p_user_id as telegram_user_id) subject
  left join public.telegram_member_profiles p using (telegram_user_id)
  left join public.members m using (telegram_user_id)
  left join public.telegram_birthday_preferences birthday using (telegram_user_id);
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_save_member_profile(p_user_id bigint, p_name text, p_day integer, p_month integer, p_greeting boolean, p_goal text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  insert into public.telegram_member_profiles
    (telegram_user_id, display_name, birth_day, birth_month, birthday_greeting, training_goal)
  values (p_user_id, p_name, p_day, p_month, p_greeting, p_goal)
  on conflict (telegram_user_id) do update set
    display_name = excluded.display_name,
    birth_day = excluded.birth_day,
    birth_month = excluded.birth_month,
    birthday_greeting = excluded.birthday_greeting,
    training_goal = excluded.training_goal;

  if not exists (select 1 from public.members where telegram_user_id = p_user_id) then
    -- Add the account to the existing linking queue without exposing form fields there.
    insert into public.telegram_unmatched (telegram_user_id)
    values (p_user_id) on conflict (telegram_user_id) do nothing;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_save_onboarding_profile(p_user_id bigint, p_name text, p_goal text, p_birth_date date, p_change_birthday boolean DEFAULT true, p_expected_birthday_revision bigint DEFAULT NULL::bigint)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_birthday public.telegram_birthday_preferences;
begin
  if p_birth_date < date '1900-01-01' or p_birth_date > (now() at time zone 'Europe/Chisinau')::date then
    raise exception 'birthday_invalid';
  end if;

  if p_change_birthday then
    insert into public.telegram_birthday_preferences (telegram_user_id) values (p_user_id)
      on conflict (telegram_user_id) do nothing;
    select * into v_birthday from public.telegram_birthday_preferences where telegram_user_id = p_user_id for update;
    if p_expected_birthday_revision is not null and v_birthday.revision <> p_expected_birthday_revision then
      raise exception 'birthday_profile_changed';
    end if;
    -- A chosen date supplies the calendar day. Existing consent stays in place.
    if v_birthday.birth_date is distinct from p_birth_date then
      update public.telegram_birthday_preferences set
        day = extract(day from p_birth_date)::integer, month = extract(month from p_birth_date)::integer,
        source = case when p_birth_date is not null then 'manual' end, birth_date = p_birth_date,
        enabled = p_birth_date is not null and v_birthday.enabled,
        import_blocked = p_birth_date is null, revision = v_birthday.revision + 1
      where telegram_user_id = p_user_id;
    end if;
  end if;

  insert into public.telegram_member_profiles (telegram_user_id, display_name, full_name, training_goal)
  values (p_user_id, p_name, p_name, p_goal)
  on conflict (telegram_user_id) do update
  set full_name = excluded.full_name, training_goal = excluded.training_goal;

  if not exists (select 1 from public.members where telegram_user_id = p_user_id) then
    insert into public.telegram_unmatched (telegram_user_id)
    values (p_user_id) on conflict (telegram_user_id) do nothing;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.telegram_save_training_profile(p_user_id bigint, p_name text, p_goal text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  insert into public.telegram_member_profiles (telegram_user_id, display_name, training_goal)
  values (p_user_id, p_name, p_goal)
  on conflict (telegram_user_id) do update
  set display_name = excluded.display_name, training_goal = excluded.training_goal;

  if not exists (select 1 from public.members where telegram_user_id = p_user_id) then
    insert into public.telegram_unmatched (telegram_user_id)
    values (p_user_id) on conflict (telegram_user_id) do nothing;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.trial_attendance(p_booking uuid, p_version integer, p_attended boolean, p_actor bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings;
begin
 if not exists(select 1 from public.members where telegram_user_id=p_actor and is_admin) then raise exception 'trial_unauthorized_organizer'; end if;
 select * into strict b from public.trial_bookings where id=p_booking for update;
 if b.version<>p_version then
  if b.status=(case when p_attended then 'attended' else 'absent' end) then return to_jsonb(b); end if;
  raise exception 'trial_stale_booking';
 end if;
 return public.trial_set_attendance(p_booking,p_attended,'telegram:'||p_actor);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_book(p_telegram_id bigint, p_date date, p_conditions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.trial_prospects; c public.trial_config; s public.training_sessions; b public.trial_bookings; bc public.bot_config; start_time timestamptz;
begin
 select * into strict c from public.trial_config where id=1;
 if not c.enabled then raise exception 'trial_disabled'; end if;
 if c.permissions_verified_at is null or c.permissions_verified_at<now()-interval '24 hours' then raise exception 'trial_permissions_unverified'; end if;
 select * into strict p from public.trial_prospects where telegram_user_id=p_telegram_id for update;
 if not p.dm_enabled or nullif(trim(p.full_name),'') is null then raise exception 'trial_name_required'; end if;
 if p_conditions is null or p_conditions='{}'::jsonb then raise exception 'conditions_required'; end if;
 if exists(select 1 from public.telegram_group_memberships where telegram_user_id=p_telegram_id and state in ('in_group','kicked')) then raise exception 'trial_membership_ineligible'; end if;
 select * into b from public.trial_bookings where prospect_id=p.id and status in ('scheduled','awaiting_attendance','attended');
 if found then
  if b.status='scheduled' and exists(select 1 from public.training_sessions where id=b.session_id and session_date=p_date and status='scheduled') then return to_jsonb(b); end if;
  raise exception 'trial_booking_exists';
 end if;
 if p_date is null or p_date<(now() at time zone 'Europe/Chisinau')::date or p_date>(now() at time zone 'Europe/Chisinau')::date+14 then raise exception 'trial_session_unavailable'; end if;
 select * into s from public.training_sessions where session_date=p_date for update;
 if not found then
  select * into strict bc from public.bot_config where id=1;
  if not ((extract(dow from p_date)::integer+6)%7=any(bc.poll_days)) then raise exception 'trial_session_unavailable'; end if;
  insert into public.training_sessions(session_date,starts_at,location) values(p_date,bc.training_time::time,bc.location) on conflict(session_date) do nothing;
  select * into strict s from public.training_sessions where session_date=p_date for update;
 end if;
 start_time:=(s.session_date+s.starts_at) at time zone 'Europe/Chisinau';
 if s.status<>'scheduled' or start_time<=now() then raise exception 'trial_session_unavailable'; end if;
 insert into public.trial_bookings(prospect_id,session_id,conditions_snapshot,session_start,session_location,duration_minutes)
 values(p.id,s.id,p_conditions,start_time,s.location,c.duration_minutes) returning * into b;
 update public.trial_prospects set stage='scheduled',conversation_step='booked',updated_at=now() where id=p.id;
 perform public.trial_enqueue(b.id,'booking_confirmed',p.telegram_user_id);
 perform public.trial_enqueue(b.id,'organizer_booking',c.organizer_telegram_id);
 if start_time-now()>interval '2 hours' then perform public.trial_enqueue(b.id,'reminder',p.telegram_user_id,start_time-interval '2 hours'); end if;
 perform public.trial_enqueue(b.id,'attendance_request',c.organizer_telegram_id,start_time+make_interval(mins=>c.duration_minutes));
 return to_jsonb(b);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_cancel(p_telegram_id bigint, p_booking uuid, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; p public.trial_prospects; c public.trial_config;
begin
 select * into strict b from public.trial_bookings where id=p_booking for update;
 select * into strict p from public.trial_prospects where id=b.prospect_id;
 if p.telegram_user_id<>p_telegram_id then raise exception 'trial_wrong_person'; end if;
 if b.status='cancelled' then return to_jsonb(b); end if;
 if b.version<>p_version or b.status<>'scheduled' or b.session_start<=now() then raise exception 'trial_stale_booking'; end if;
 select * into strict c from public.trial_config where id=1;
 update public.trial_messages set status='cancelled',lease_until=null where booking_id=b.id and status in ('pending','processing');
 update public.trial_bookings set status='cancelled',version=version+1 where id=b.id returning * into b;
 update public.trial_prospects set stage='interested',conversation_step='choose_session',updated_at=now() where id=p.id;
 perform public.trial_enqueue(b.id,'self_cancelled',p.telegram_user_id);
 perform public.trial_enqueue(b.id,'organizer_cancelled',c.organizer_telegram_id);
 return to_jsonb(b);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_claim_messages(p_limit integer DEFAULT 10)
 RETURNS SETOF trial_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from public.trial_config where id=1 and enabled) then return; end if;
 perform public.trial_sync_sessions();
 -- A crashed sender may already have delivered. Never blindly replay its lease.
 update public.trial_messages set status='ambiguous',result='Lease expired; delivery requires verification',lease_until=null where status='processing' and lease_until<now();
 update public.trial_messages m set status='cancelled' where status='pending' and booking_id is not null
 and exists(select 1 from public.trial_bookings b where b.id=m.booking_id and b.version<>m.booking_version);
 return query with picked as (
  select m.id from public.trial_messages m join public.trial_prospects p on p.id=m.prospect_id
  where m.status='pending' and m.due_at<=now() and m.attempts<3
   and (p.dm_enabled or m.recipient_telegram_id<>p.telegram_user_id)
  order by m.due_at limit greatest(1,least(p_limit,100)) for update of m skip locked
 ) update public.trial_messages m set status='processing',attempts=m.attempts+1,lease_until=now()+interval '5 minutes'
 from picked where m.id=picked.id returning m.*;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_complete_message(p_message uuid, p_status text, p_result text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.trial_messages;
begin
 if p_status not in ('sent','failed','ambiguous','cancelled') then raise exception 'invalid_message_status'; end if;
 update public.trial_messages set status=p_status,result=p_result,lease_until=null where id=p_message and status='processing' returning * into m;
 if not found then return; end if;
 if p_status='sent' and m.kind='invite' then update public.trial_prospects set stage='invited',updated_at=now() where id=m.prospect_id and stage<>'in_group'; end if;
 if p_status='sent' and m.kind='answer' then update public.trial_questions set status='answered',answered_at=now() where id=(m.payload->>'question_id')::uuid; end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_confirm_reply(p_actor bigint, p_draft uuid, p_send boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d public.trial_reply_drafts;
begin
 if not exists(select 1 from public.members where is_admin and telegram_user_id=p_actor) then raise exception 'trial_unauthorized_organizer'; end if;
 select * into d from public.trial_reply_drafts where telegram_user_id=p_actor for update;
 if not found or d.draft_id is distinct from p_draft or d.expires_at<=now() or d.body is null or p_send is null then raise exception 'trial_stale_draft'; end if;
 if p_send then perform public.trial_queue_reply(d.question_id,d.body); end if;
 delete from public.trial_reply_drafts where telegram_user_id=p_actor and draft_id=p_draft;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_continue(p_telegram_id bigint, p_booking uuid, p_version integer, p_continue boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; p public.trial_prospects;
begin
 select * into strict b from public.trial_bookings where id=p_booking for update;
 select * into strict p from public.trial_prospects where id=b.prospect_id;
 if p.telegram_user_id<>p_telegram_id then raise exception 'trial_wrong_person'; end if;
 if p_continue is null or b.attendance_at is null or b.status not in ('attended','closed') then raise exception 'trial_attendance_required'; end if;
 if b.continuation is not null then
  if b.continuation=(case when p_continue then 'yes' else 'no' end) then return to_jsonb(b); end if;
  raise exception 'trial_continuation_already_recorded';
 end if;
 if b.version<>p_version then raise exception 'trial_stale_booking'; end if;
 if exists(select 1 from public.telegram_group_memberships where telegram_user_id=p_telegram_id and state='kicked') then raise exception 'trial_membership_ineligible'; end if;
 update public.trial_bookings set continuation=case when p_continue then 'yes' else 'no' end,continuation_at=now(),status=case when p_continue then 'attended' else 'closed' end where id=b.id returning * into b;
 update public.trial_prospects set stage=case when p_continue then 'attended' else 'closed' end,conversation_step='complete',updated_at=now() where id=p.id;
 if p_continue then perform public.trial_enqueue(b.id,'invite',p.telegram_user_id); end if;
 return to_jsonb(b);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_convert(p_telegram_id bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.trial_prospects; m uuid;
begin
 select * into p from public.trial_prospects where telegram_user_id=p_telegram_id for update;
 if not found then return null; end if;
 if p.stage='in_group' and exists(select 1 from public.telegram_group_memberships where telegram_user_id=p_telegram_id and state in ('left','kicked')) then
  update public.trial_prospects set stage='closed',updated_at=now() where id=p.id;
  return p.member_id;
 end if;
 if not exists(select 1 from public.telegram_group_memberships where telegram_user_id=p_telegram_id and state='in_group')
 or not exists(select 1 from public.trial_bookings where prospect_id=p.id and status='attended' and attendance_at is not null and continuation='yes') then return null; end if;
 insert into public.members(full_name,telegram_user_id,telegram_username,bot_dm_enabled) values(p.full_name,p.telegram_user_id,p.telegram_username,p.dm_enabled)
 on conflict(telegram_user_id) do nothing;
 select id into strict m from public.members where telegram_user_id=p_telegram_id;
 update public.trial_prospects set member_id=m,stage='in_group',updated_at=now() where id=p.id;
 return m;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_enqueue(p_booking uuid, p_kind text, p_recipient bigint, p_due timestamp with time zone DEFAULT now())
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings;
begin
 select * into strict b from public.trial_bookings where id=p_booking;
 insert into public.trial_messages(prospect_id,booking_id,booking_version,kind,recipient_telegram_id,due_at,payload,dedupe_key)
 values(b.prospect_id,b.id,b.version,p_kind,p_recipient,p_due,to_jsonb(b),b.id||':'||b.version||':'||p_kind)
 on conflict(dedupe_key) do nothing;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_event_add(p_prospect uuid, p_kind text, p_detail jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.trial_events (prospect_id, kind, detail) values (p_prospect, p_kind, coalesce(p_detail, '{}'::jsonb));
$function$
;

CREATE OR REPLACE FUNCTION public.trial_event_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    perform public.trial_event_add(new.prospect_id, 'booked',
      jsonb_build_object('session_start', new.session_start, 'location', new.session_location));
    return null;
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform public.trial_event_add(new.prospect_id, 'cancelled',
      jsonb_build_object('session_start', old.session_start));
  elsif new.status <> 'cancelled'
    and (new.session_start is distinct from old.session_start or new.session_location is distinct from old.session_location) then
    perform public.trial_event_add(new.prospect_id, 'session_changed',
      jsonb_build_object('session_start', new.session_start, 'location', new.session_location));
  end if;

  if new.attendance_at is not null and new.attendance_at is distinct from old.attendance_at then
    perform public.trial_event_add(new.prospect_id,
      case when old.attendance_at is not null then 'attendance_corrected'
           when new.status = 'attended' then 'attended'
           else 'absent' end,
      jsonb_build_object('attended', new.status = 'attended', 'actor', new.attendance_actor));
  end if;

  if new.continuation is not null and new.continuation is distinct from old.continuation then
    perform public.trial_event_add(new.prospect_id,
      case when new.continuation = 'yes' then 'continuation_yes' else 'continuation_no' end);
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.trial_event_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.kind = 'invite' and new.status = 'sent' and old.status is distinct from 'sent' then
    perform public.trial_event_add(new.prospect_id, 'invite_sent');
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.trial_event_prospect()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    perform public.trial_event_add(new.id, 'started', jsonb_build_object('source', new.source));
    if new.full_name is not null then
      perform public.trial_event_add(new.id, 'name_set', jsonb_build_object('name', new.full_name));
    end if;
    return null;
  end if;

  if new.full_name is not null and new.full_name is distinct from old.full_name then
    perform public.trial_event_add(new.id, 'name_set', jsonb_build_object('name', new.full_name));
  end if;
  if new.dm_enabled is distinct from old.dm_enabled then
    perform public.trial_event_add(new.id, case when new.dm_enabled then 'dm_on' else 'dm_off' end);
  end if;
  if new.stage is distinct from old.stage and new.stage in ('in_group', 'closed') then
    perform public.trial_event_add(new.id, case when new.stage = 'in_group' then 'joined_group' else 'closed' end);
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.trial_event_question()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.trial_event_add(new.prospect_id, 'question', jsonb_build_object('body', left(new.body, 200)));
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.trial_question(p_telegram_id bigint, p_body text, p_message_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.trial_prospects; q public.trial_questions; c public.trial_config;
begin
 select * into strict p from public.trial_prospects where telegram_user_id=p_telegram_id;
 select * into strict c from public.trial_config where id=1;
 if not c.enabled then raise exception 'trial_disabled'; end if;
 insert into public.trial_questions(prospect_id,body,telegram_message_id) values(p.id,trim(p_body),p_message_id)
 on conflict(prospect_id,telegram_message_id) do nothing returning * into q;
 if not found then select * into strict q from public.trial_questions where prospect_id=p.id and telegram_message_id=p_message_id; return to_jsonb(q); end if;
 insert into public.trial_messages(prospect_id,kind,recipient_telegram_id,payload,dedupe_key)
 values(p.id,'question',c.organizer_telegram_id,to_jsonb(q),'question:'||q.id);
 return to_jsonb(q);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_queue_reply(p_question uuid, p_response text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q public.trial_questions; p public.trial_prospects;
begin
 if p_response is null or length(trim(p_response)) not between 1 and 4000 then raise exception 'trial_response_required'; end if;
 select * into strict q from public.trial_questions where id=p_question for update;
 if q.status<>'open' then
  if q.response=p_response then return; end if;
  raise exception 'trial_question_already_answered';
 end if;
 select * into strict p from public.trial_prospects where id=q.prospect_id;
 update public.trial_questions set response=p_response,status='queued' where id=q.id;
 insert into public.trial_messages(prospect_id,kind,recipient_telegram_id,payload,dedupe_key)
 values(p.id,'answer',p.telegram_user_id,jsonb_build_object('question_id',q.id,'body',q.body,'response',p_response),'answer:'||q.id);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_release_messages(p_claims jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update public.trial_messages m set status='pending',lease_until=null,attempts=greatest(0,m.attempts-1)
 from jsonb_to_recordset(p_claims) as c(id uuid,lease_until timestamptz)
 where m.id=c.id and m.status='processing' and m.lease_until=c.lease_until;
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_reply(p_question uuid, p_response text, p_actor bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from public.members where is_admin and telegram_user_id=p_actor) then raise exception 'trial_unauthorized_organizer'; end if;
 perform public.trial_queue_reply(p_question,p_response);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_request_invite(p_telegram_id bigint, p_booking uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; p public.trial_prospects;
begin
 select * into strict b from public.trial_bookings where id=p_booking for update;
 select * into strict p from public.trial_prospects where id=b.prospect_id;
 if p.telegram_user_id<>p_telegram_id or not p.dm_enabled or b.status<>'attended' or b.attendance_at is null or b.continuation is distinct from 'yes'
 or exists(select 1 from public.telegram_group_memberships where telegram_user_id=p_telegram_id and state='kicked') then raise exception 'trial_invitation_ineligible'; end if;
 if exists(select 1 from public.trial_messages where booking_id=b.id and kind='invite' and status in ('pending','processing')) then return; end if;
 insert into public.trial_messages(prospect_id,booking_id,booking_version,kind,recipient_telegram_id,payload,dedupe_key)
 values(p.id,b.id,b.version,'invite',p.telegram_user_id,to_jsonb(b),'invite_request:'||gen_random_uuid());
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_set_attendance(p_booking uuid, p_attended boolean, p_actor text, p_correction boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; p public.trial_prospects; target text;
begin
 if p_attended is null then raise exception 'attendance_required'; end if;
 select * into strict b from public.trial_bookings where id=p_booking for update;
 target:=case when p_attended then 'attended' else 'absent' end;
 if b.status=target then return to_jsonb(b); end if;
 if b.status not in ('scheduled','awaiting_attendance') and not(p_correction and b.status in ('attended','absent','closed')) then raise exception 'trial_attendance_already_recorded'; end if;
 if b.session_start+make_interval(mins=>b.duration_minutes)>now() then raise exception 'trial_not_finished'; end if;
 if exists(select 1 from public.training_sessions where id=b.session_id and status='cancelled') then raise exception 'trial_session_cancelled'; end if;
 select * into strict p from public.trial_prospects where id=b.prospect_id;
 update public.trial_messages set status='cancelled',lease_until=null where booking_id=b.id and status in ('pending','processing');
 update public.trial_invitations set revoked_at=now() where booking_id=b.id and revoked_at is null;
 update public.trial_bookings set status=target,version=version+1,attendance_actor=p_actor,attendance_at=now(),continuation=null,continuation_at=null where id=b.id returning * into b;
 update public.trial_prospects set stage=target,conversation_step=case when p_attended then 'continuation' else 'choose_session' end,updated_at=now() where id=p.id;
 if not p_correction then perform public.trial_enqueue(b.id,case when p_attended then 'continuation' else 'rebook' end,p.telegram_user_id); end if;
 return to_jsonb(b);
end $function$
;

CREATE OR REPLACE FUNCTION public.trial_sync_sessions()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.trial_bookings; s public.training_sessions; p public.trial_prospects; c public.trial_config; st timestamptz;
begin
 select * into c from public.trial_config where id=1;
 for b in select * from public.trial_bookings where status in ('scheduled','awaiting_attendance') for update loop
  select * into strict s from public.training_sessions where id=b.session_id;
  select * into strict p from public.trial_prospects where id=b.prospect_id;
  st:=(s.session_date+s.starts_at) at time zone 'Europe/Chisinau';
  if s.status='cancelled' or st<>b.session_start or s.location<>b.session_location then
   update public.trial_messages set status='cancelled',lease_until=null where booking_id=b.id and status in ('pending','processing');
   update public.trial_bookings set version=version+1,session_start=st,session_location=s.location,
    status=case when s.status='cancelled' then 'cancelled' else 'scheduled' end where id=b.id returning * into b;
   update public.trial_prospects set stage=case when s.status='cancelled' then 'interested' else 'scheduled' end,updated_at=now() where id=p.id;
   if s.status='cancelled' then
    perform public.trial_enqueue(b.id,'cancelled',p.telegram_user_id);
    perform public.trial_enqueue(b.id,'organizer_cancelled',c.organizer_telegram_id);
   else
    perform public.trial_enqueue(b.id,'session_changed',p.telegram_user_id);
    if st-now()>interval '2 hours' then perform public.trial_enqueue(b.id,'reminder',p.telegram_user_id,st-interval '2 hours'); end if;
    perform public.trial_enqueue(b.id,'attendance_request',c.organizer_telegram_id,st+make_interval(mins=>b.duration_minutes));
   end if;
  end if;
  if b.status='scheduled' and b.session_start+make_interval(mins=>b.duration_minutes)<=now() then
   update public.trial_bookings set status='awaiting_attendance' where id=b.id;
   update public.trial_prospects set stage='awaiting_attendance',updated_at=now() where id=p.id;
  end if;
 end loop;
end $function$
;

alter table public.attendance add constraint attendance_response_check CHECK ((response = ANY (ARRAY['yes'::text, 'no'::text])));
alter table public.attendance_log add constraint attendance_log_response_check CHECK ((response = ANY (ARRAY['yes'::text, 'no'::text, 'clear'::text])));
alter table public.attendance_log add constraint attendance_log_source_check CHECK ((source = ANY (ARRAY['telegram'::text, 'manual'::text])));
alter table public.bot_actions add constraint bot_actions_action_check CHECK ((action = ANY (ARRAY['kick_member'::text, 'send_poll'::text, 'send_summary'::text, 'send_reminder'::text, 'send_message'::text, 'cancel_session'::text, 'reactivate_session'::text, 'move_session'::text, 'add_session'::text])));
alter table public.bot_actions add constraint bot_actions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'failed'::text])));
alter table public.bot_config add constraint bot_config_private_reminder_minutes_check CHECK ((private_reminder_minutes = ANY (ARRAY[0, 15, 30, 45, 60, 90, 120])));
alter table public.bot_config add constraint bot_config_singleton CHECK ((id = 1));
alter table public.inactivity_reviews add constraint inactivity_reviews_status_check CHECK ((status = ANY (ARRAY['open'::text, 'postponed'::text, 'kick_queued'::text, 'kicked'::text, 'kick_failed'::text, 'kept'::text, 'returned'::text, 'left'::text, 'refused'::text])));
alter table public.members add constraint members_membership_type_check CHECK ((membership_type = ANY (ARRAY['Lunar'::text, 'Anual'::text, 'O zi'::text])));
alter table public.members add constraint members_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text, 'cancelled'::text])));
alter table public.payments add constraint payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.payments add constraint payments_payment_method_check CHECK ((payment_method = ANY (ARRAY['Numerar'::text, 'Card'::text, 'Transfer bancar'::text, 'Altele'::text])));
alter table public.payments add constraint payments_payment_type_check CHECK ((payment_type = ANY (ARRAY['Abonament nou'::text, 'Reînnoire'::text, 'Acces 1 zi'::text])));
alter table public.telegram_birthday_deliveries add constraint telegram_birthday_deliveries_outcome_check CHECK ((outcome = ANY (ARRAY['claimed'::text, 'sent'::text, 'rejected'::text, 'uncertain'::text])));
alter table public.telegram_birthday_preferences add constraint telegram_birthday_preferences_check CHECK (telegram_birthday_date_valid(day, month));
alter table public.telegram_birthday_preferences add constraint telegram_birthday_preferences_check1 CHECK (((day IS NULL) = (source IS NULL)));
alter table public.telegram_birthday_preferences add constraint telegram_birthday_preferences_check2 CHECK (((birth_date IS NULL) OR ((day IS NOT NULL) AND (month IS NOT NULL) AND ((day)::numeric = EXTRACT(day FROM birth_date)) AND ((month)::numeric = EXTRACT(month FROM birth_date)))));
alter table public.telegram_birthday_preferences add constraint telegram_birthday_preferences_source_check CHECK ((source = ANY (ARRAY['telegram'::text, 'manual'::text, 'legacy'::text])));
alter table public.telegram_feedback add constraint telegram_feedback_comment_check CHECK (((char_length(btrim(comment)) >= 1) AND (char_length(btrim(comment)) <= 600)));
alter table public.telegram_feedback add constraint telegram_feedback_feeling_check CHECK (((feeling >= 1) AND (feeling <= 4)));
alter table public.telegram_feedback add constraint telegram_feedback_topics_check CHECK ((((cardinality(topics) >= 1) AND (cardinality(topics) <= 6)) AND (array_position(topics, NULL::text) IS NULL) AND (topics <@ ARRAY['run'::text, 'strength'::text, 'technique'::text, 'beginners'::text, 'social'::text, 'other'::text])));
alter table public.telegram_group_memberships add constraint telegram_group_memberships_state_check CHECK ((state = ANY (ARRAY['unknown'::text, 'in_group'::text, 'left'::text, 'kicked'::text])));
alter table public.telegram_member_profiles add constraint telegram_member_profiles_check CHECK ((((birth_day IS NULL) AND (birth_month IS NULL) AND (NOT birthday_greeting)) OR ((birth_day IS NOT NULL) AND (birth_month IS NOT NULL) AND ((birth_month >= 1) AND (birth_month <= 12)) AND ((birth_day >= 1) AND (birth_day <=
CASE
    WHEN (birth_month = 2) THEN 29
    WHEN (birth_month = ANY (ARRAY[4, 6, 9, 11])) THEN 30
    ELSE 31
END)))));
alter table public.telegram_member_profiles add constraint telegram_member_profiles_display_name_check CHECK (((char_length(btrim(display_name)) >= 2) AND (char_length(btrim(display_name)) <= 80)));
alter table public.telegram_member_profiles add constraint telegram_member_profiles_full_name_check CHECK (((char_length(btrim(full_name)) >= 2) AND (char_length(btrim(full_name)) <= 80)));
alter table public.telegram_member_profiles add constraint telegram_member_profiles_training_goal_check CHECK (((char_length(btrim(training_goal)) >= 1) AND (char_length(btrim(training_goal)) <= 500)));
alter table public.training_sessions add constraint training_sessions_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'done'::text, 'cancelled'::text])));
alter table public.trial_bookings add constraint trial_bookings_continuation_check CHECK ((continuation = ANY (ARRAY['yes'::text, 'no'::text])));
alter table public.trial_bookings add constraint trial_bookings_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'awaiting_attendance'::text, 'attended'::text, 'absent'::text, 'cancelled'::text, 'closed'::text])));
alter table public.trial_config add constraint trial_config_duration_minutes_check CHECK (((duration_minutes >= 15) AND (duration_minutes <= 480)));
alter table public.trial_config add constraint trial_config_id_check CHECK ((id = 1));
alter table public.trial_messages add constraint trial_messages_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text, 'ambiguous'::text, 'cancelled'::text])));
alter table public.trial_questions add constraint trial_questions_body_check CHECK (((length(body) >= 1) AND (length(body) <= 4000)));
alter table public.trial_questions add constraint trial_questions_status_check CHECK ((status = ANY (ARRAY['open'::text, 'queued'::text, 'answered'::text])));
CREATE TRIGGER sala_capture_poll BEFORE UPDATE OF poll_message_id ON public.training_sessions FOR EACH ROW WHEN (((old.poll_message_id IS NULL) AND (new.poll_message_id IS NOT NULL) AND (old.poll_roster IS NULL))) EXECUTE FUNCTION runlift.sala_capture_poll();
CREATE TRIGGER telegram_clear_obsolete_birth_date BEFORE UPDATE ON public.telegram_birthday_preferences FOR EACH ROW EXECUTE FUNCTION telegram_clear_obsolete_birth_date();
CREATE TRIGGER trial_events_booking AFTER INSERT OR UPDATE ON public.trial_bookings FOR EACH ROW EXECUTE FUNCTION trial_event_booking();
CREATE TRIGGER trial_events_message AFTER UPDATE ON public.trial_messages FOR EACH ROW EXECUTE FUNCTION trial_event_message();
CREATE TRIGGER trial_events_prospect AFTER INSERT OR UPDATE ON public.trial_prospects FOR EACH ROW EXECUTE FUNCTION trial_event_prospect();
CREATE TRIGGER trial_events_question AFTER INSERT ON public.trial_questions FOR EACH ROW EXECUTE FUNCTION trial_event_question();

revoke all on function public.claim_telegram_feedback_invite(p_include_custom boolean) from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_feedback_invite(p_include_custom boolean) to service_role;
revoke all on function public.claim_telegram_profile_welcome(p_user_id bigint, p_chat_id text) from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_profile_welcome(p_user_id bigint, p_chat_id text) to service_role;
revoke all on function public.finish_telegram_feedback_invite(p_id uuid, p_status text, p_result text) from public, anon, authenticated, service_role;
grant execute on function public.finish_telegram_feedback_invite(p_id uuid, p_status text, p_result text) to service_role;
revoke all on function public.inactivity_anchor(p_member uuid) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_anchor(p_member uuid) to service_role;
revoke all on function public.inactivity_candidates(p_today date) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_candidates(p_today date) to service_role;
revoke all on function public.inactivity_decide(p_review uuid, p_action text, p_actor bigint, p_name text, p_chat_id text) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_decide(p_review uuid, p_action text, p_actor bigint, p_name text, p_chat_id text) to service_role;
revoke all on function public.inactivity_discard(p_review uuid) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_discard(p_review uuid) to service_role;
revoke all on function public.inactivity_json(p_review uuid) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_json(p_review uuid) to service_role;
revoke all on function public.inactivity_kick_result(p_action uuid, p_ok boolean, p_result text) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_kick_result(p_action uuid, p_ok boolean, p_result text) to service_role;
revoke all on function public.inactivity_maintain(p_today date) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_maintain(p_today date) to service_role;
revoke all on function public.inactivity_open(p_member uuid, p_anchor date, p_weeks integer) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_open(p_member uuid, p_anchor date, p_weeks integer) to service_role;
revoke all on function public.inactivity_set_messages(p_review uuid, p_messages jsonb) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_set_messages(p_review uuid, p_messages jsonb) to service_role;
revoke all on function public.inactivity_weeks(p_anchor date, p_today date) from public, anon, authenticated, service_role;
grant execute on function public.inactivity_weeks(p_anchor date, p_today date) to service_role;
revoke all on function public.merge_members(keep uuid, remove uuid) from public, anon, authenticated, service_role;
grant execute on function public.merge_members(keep uuid, remove uuid) to service_role;
revoke all on function public.queue_telegram_kick(p_member uuid, p_expected_id bigint, p_chat_id text, p_actor bigint, p_name text) from public, anon, authenticated, service_role;
grant execute on function public.queue_telegram_kick(p_member uuid, p_expected_id bigint, p_chat_id text, p_actor bigint, p_name text) to service_role;
revoke all on function public.record_telegram_membership(p_user_id bigint, p_chat_id text, p_state text, p_observed_at timestamp with time zone, p_username text, p_first_name text, p_last_name text) from public, anon, authenticated, service_role;
grant execute on function public.record_telegram_membership(p_user_id bigint, p_chat_id text, p_state text, p_observed_at timestamp with time zone, p_username text, p_first_name text, p_last_name text) to service_role;
revoke all on function public.release_telegram_profile_welcome(p_user_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.release_telegram_profile_welcome(p_user_id bigint) to service_role;
revoke all on function public.telegram_birthday_candidates(p_date date) from public, anon, authenticated, service_role;
grant execute on function public.telegram_birthday_candidates(p_date date) to service_role;
revoke all on function public.telegram_birthday_date_valid(p_day integer, p_month integer) from public, anon, authenticated, service_role;
grant execute on function public.telegram_birthday_date_valid(p_day integer, p_month integer) to service_role;
revoke all on function public.telegram_birthday_preference(p_user_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.telegram_birthday_preference(p_user_id bigint) to service_role;
revoke all on function public.telegram_change_birthday(p_user_id bigint, p_action text, p_day integer, p_month integer, p_lookup_ok boolean, p_expected_revision bigint) from public, anon, authenticated, service_role;
grant execute on function public.telegram_change_birthday(p_user_id bigint, p_action text, p_day integer, p_month integer, p_lookup_ok boolean, p_expected_revision bigint) to service_role;
revoke all on function public.telegram_claim_birthday(p_user_id bigint, p_date date, p_revision bigint) from public, anon, authenticated, service_role;
grant execute on function public.telegram_claim_birthday(p_user_id bigint, p_date date, p_revision bigint) to service_role;
revoke all on function public.telegram_clear_obsolete_birth_date() from public, anon, authenticated, service_role;
revoke all on function public.telegram_feedback_report(p_page integer) from public, anon, authenticated, service_role;
grant execute on function public.telegram_feedback_report(p_page integer) to service_role;
revoke all on function public.telegram_finish_birthday(p_user_id bigint, p_date date, p_outcome text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_finish_birthday(p_user_id bigint, p_date date, p_outcome text) to service_role;
revoke all on function public.telegram_membership_candidates(p_chat_id text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_membership_candidates(p_chat_id text) to service_role;
revoke all on function public.telegram_membership_retry(p_user_id bigint, p_chat_id text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_membership_retry(p_user_id bigint, p_chat_id text) to service_role;
revoke all on function public.telegram_profiles_report(p_page integer) from public, anon, authenticated, service_role;
grant execute on function public.telegram_profiles_report(p_page integer) to service_role;
revoke all on function public.telegram_read_onboarding_profile(p_user_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.telegram_read_onboarding_profile(p_user_id bigint) to service_role;
revoke all on function public.telegram_save_member_profile(p_user_id bigint, p_name text, p_day integer, p_month integer, p_greeting boolean, p_goal text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_save_member_profile(p_user_id bigint, p_name text, p_day integer, p_month integer, p_greeting boolean, p_goal text) to service_role;
revoke all on function public.telegram_save_onboarding_profile(p_user_id bigint, p_name text, p_goal text, p_birth_date date, p_change_birthday boolean, p_expected_birthday_revision bigint) from public, anon, authenticated, service_role;
grant execute on function public.telegram_save_onboarding_profile(p_user_id bigint, p_name text, p_goal text, p_birth_date date, p_change_birthday boolean, p_expected_birthday_revision bigint) to service_role;
revoke all on function public.telegram_save_training_profile(p_user_id bigint, p_name text, p_goal text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_save_training_profile(p_user_id bigint, p_name text, p_goal text) to service_role;
revoke all on function public.trial_attendance(p_booking uuid, p_version integer, p_attended boolean, p_actor bigint) from public, anon, authenticated, service_role;
grant execute on function public.trial_attendance(p_booking uuid, p_version integer, p_attended boolean, p_actor bigint) to service_role;
revoke all on function public.trial_book(p_telegram_id bigint, p_date date, p_conditions jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trial_book(p_telegram_id bigint, p_date date, p_conditions jsonb) to service_role;
revoke all on function public.trial_cancel(p_telegram_id bigint, p_booking uuid, p_version integer) from public, anon, authenticated, service_role;
grant execute on function public.trial_cancel(p_telegram_id bigint, p_booking uuid, p_version integer) to service_role;
revoke all on function public.trial_claim_messages(p_limit integer) from public, anon, authenticated, service_role;
grant execute on function public.trial_claim_messages(p_limit integer) to service_role;
revoke all on function public.trial_complete_message(p_message uuid, p_status text, p_result text) from public, anon, authenticated, service_role;
grant execute on function public.trial_complete_message(p_message uuid, p_status text, p_result text) to service_role;
revoke all on function public.trial_confirm_reply(p_actor bigint, p_draft uuid, p_send boolean) from public, anon, authenticated, service_role;
grant execute on function public.trial_confirm_reply(p_actor bigint, p_draft uuid, p_send boolean) to service_role;
revoke all on function public.trial_continue(p_telegram_id bigint, p_booking uuid, p_version integer, p_continue boolean) from public, anon, authenticated, service_role;
grant execute on function public.trial_continue(p_telegram_id bigint, p_booking uuid, p_version integer, p_continue boolean) to service_role;
revoke all on function public.trial_convert(p_telegram_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.trial_convert(p_telegram_id bigint) to service_role;
revoke all on function public.trial_enqueue(p_booking uuid, p_kind text, p_recipient bigint, p_due timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function public.trial_enqueue(p_booking uuid, p_kind text, p_recipient bigint, p_due timestamp with time zone) to service_role;
revoke all on function public.trial_event_add(p_prospect uuid, p_kind text, p_detail jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trial_event_add(p_prospect uuid, p_kind text, p_detail jsonb) to service_role;
revoke all on function public.trial_event_booking() from public, anon, authenticated, service_role;
grant execute on function public.trial_event_booking() to service_role;
revoke all on function public.trial_event_message() from public, anon, authenticated, service_role;
grant execute on function public.trial_event_message() to service_role;
revoke all on function public.trial_event_prospect() from public, anon, authenticated, service_role;
grant execute on function public.trial_event_prospect() to service_role;
revoke all on function public.trial_event_question() from public, anon, authenticated, service_role;
grant execute on function public.trial_event_question() to service_role;
revoke all on function public.trial_question(p_telegram_id bigint, p_body text, p_message_id bigint) from public, anon, authenticated, service_role;
grant execute on function public.trial_question(p_telegram_id bigint, p_body text, p_message_id bigint) to service_role;
revoke all on function public.trial_queue_reply(p_question uuid, p_response text) from public, anon, authenticated, service_role;
grant execute on function public.trial_queue_reply(p_question uuid, p_response text) to service_role;
revoke all on function public.trial_release_messages(p_claims jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trial_release_messages(p_claims jsonb) to service_role;
revoke all on function public.trial_reply(p_question uuid, p_response text, p_actor bigint) from public, anon, authenticated, service_role;
grant execute on function public.trial_reply(p_question uuid, p_response text, p_actor bigint) to service_role;
revoke all on function public.trial_request_invite(p_telegram_id bigint, p_booking uuid) from public, anon, authenticated, service_role;
grant execute on function public.trial_request_invite(p_telegram_id bigint, p_booking uuid) to service_role;
revoke all on function public.trial_set_attendance(p_booking uuid, p_attended boolean, p_actor text, p_correction boolean) from public, anon, authenticated, service_role;
grant execute on function public.trial_set_attendance(p_booking uuid, p_attended boolean, p_actor text, p_correction boolean) to service_role;
revoke all on function public.trial_sync_sessions() from public, anon, authenticated, service_role;
grant execute on function public.trial_sync_sessions() to service_role;

revoke all on table public.attendance from public, anon, authenticated, service_role;
grant select on table public.attendance to anon;
grant insert on table public.attendance to anon;
grant update on table public.attendance to anon;
grant delete on table public.attendance to anon;
grant select on table public.attendance to authenticated;
grant insert on table public.attendance to authenticated;
grant update on table public.attendance to authenticated;
grant delete on table public.attendance to authenticated;
grant select on table public.attendance to service_role;
grant insert on table public.attendance to service_role;
grant update on table public.attendance to service_role;
grant delete on table public.attendance to service_role;
alter table public.attendance enable row level security;
revoke all on table public.attendance_log from public, anon, authenticated, service_role;
grant select on table public.attendance_log to anon;
grant insert on table public.attendance_log to anon;
grant update on table public.attendance_log to anon;
grant delete on table public.attendance_log to anon;
grant select on table public.attendance_log to authenticated;
grant insert on table public.attendance_log to authenticated;
grant update on table public.attendance_log to authenticated;
grant delete on table public.attendance_log to authenticated;
grant select on table public.attendance_log to service_role;
grant insert on table public.attendance_log to service_role;
grant update on table public.attendance_log to service_role;
grant delete on table public.attendance_log to service_role;
alter table public.attendance_log enable row level security;
revoke all on table public.bot_actions from public, anon, authenticated, service_role;
grant select on table public.bot_actions to anon;
grant insert on table public.bot_actions to anon;
grant update on table public.bot_actions to anon;
grant delete on table public.bot_actions to anon;
grant select on table public.bot_actions to authenticated;
grant insert on table public.bot_actions to authenticated;
grant update on table public.bot_actions to authenticated;
grant delete on table public.bot_actions to authenticated;
grant select on table public.bot_actions to service_role;
grant insert on table public.bot_actions to service_role;
grant update on table public.bot_actions to service_role;
grant delete on table public.bot_actions to service_role;
alter table public.bot_actions enable row level security;
revoke all on table public.bot_config from public, anon, authenticated, service_role;
grant select on table public.bot_config to anon;
grant insert on table public.bot_config to anon;
grant update on table public.bot_config to anon;
grant delete on table public.bot_config to anon;
grant select on table public.bot_config to authenticated;
grant insert on table public.bot_config to authenticated;
grant update on table public.bot_config to authenticated;
grant delete on table public.bot_config to authenticated;
grant select on table public.bot_config to service_role;
grant insert on table public.bot_config to service_role;
grant update on table public.bot_config to service_role;
grant delete on table public.bot_config to service_role;
alter table public.bot_config enable row level security;
revoke all on table public.inactivity_reviews from public, anon, authenticated, service_role;
grant select on table public.inactivity_reviews to service_role;
grant insert on table public.inactivity_reviews to service_role;
grant update on table public.inactivity_reviews to service_role;
grant delete on table public.inactivity_reviews to service_role;
alter table public.inactivity_reviews enable row level security;
revoke all on table public.member_attendance_stats from public, anon, authenticated, service_role;
grant select on table public.member_attendance_stats to service_role;
grant insert on table public.member_attendance_stats to service_role;
grant update on table public.member_attendance_stats to service_role;
grant delete on table public.member_attendance_stats to service_role;
revoke all on table public.members from public, anon, authenticated, service_role;
grant select on table public.members to anon;
grant insert on table public.members to anon;
grant update on table public.members to anon;
grant delete on table public.members to anon;
grant select on table public.members to authenticated;
grant insert on table public.members to authenticated;
grant update on table public.members to authenticated;
grant delete on table public.members to authenticated;
grant select on table public.members to service_role;
grant insert on table public.members to service_role;
grant update on table public.members to service_role;
grant delete on table public.members to service_role;
alter table public.members enable row level security;
revoke all on table public.monthly_summary from public, anon, authenticated, service_role;
grant select on table public.monthly_summary to anon;
grant insert on table public.monthly_summary to anon;
grant update on table public.monthly_summary to anon;
grant delete on table public.monthly_summary to anon;
grant select on table public.monthly_summary to authenticated;
grant insert on table public.monthly_summary to authenticated;
grant update on table public.monthly_summary to authenticated;
grant delete on table public.monthly_summary to authenticated;
grant select on table public.monthly_summary to service_role;
grant insert on table public.monthly_summary to service_role;
grant update on table public.monthly_summary to service_role;
grant delete on table public.monthly_summary to service_role;
revoke all on table public.payments from public, anon, authenticated, service_role;
grant select on table public.payments to anon;
grant insert on table public.payments to anon;
grant update on table public.payments to anon;
grant delete on table public.payments to anon;
grant select on table public.payments to authenticated;
grant insert on table public.payments to authenticated;
grant update on table public.payments to authenticated;
grant delete on table public.payments to authenticated;
grant select on table public.payments to service_role;
grant insert on table public.payments to service_role;
grant update on table public.payments to service_role;
grant delete on table public.payments to service_role;
alter table public.payments enable row level security;
revoke all on table public.telegram_birthday_deliveries from public, anon, authenticated, service_role;
grant select on table public.telegram_birthday_deliveries to service_role;
grant insert on table public.telegram_birthday_deliveries to service_role;
grant update on table public.telegram_birthday_deliveries to service_role;
alter table public.telegram_birthday_deliveries enable row level security;
revoke all on table public.telegram_birthday_preferences from public, anon, authenticated, service_role;
grant select on table public.telegram_birthday_preferences to service_role;
grant insert on table public.telegram_birthday_preferences to service_role;
grant update on table public.telegram_birthday_preferences to service_role;
alter table public.telegram_birthday_preferences enable row level security;
revoke all on table public.telegram_feedback from public, anon, authenticated, service_role;
grant select on table public.telegram_feedback to service_role;
grant insert on table public.telegram_feedback to service_role;
alter table public.telegram_feedback enable row level security;
revoke all on table public.telegram_group_memberships from public, anon, authenticated, service_role;
grant select on table public.telegram_group_memberships to service_role;
grant insert on table public.telegram_group_memberships to service_role;
grant update on table public.telegram_group_memberships to service_role;
grant delete on table public.telegram_group_memberships to service_role;
alter table public.telegram_group_memberships enable row level security;
revoke all on table public.telegram_member_profiles from public, anon, authenticated, service_role;
grant select on table public.telegram_member_profiles to service_role;
grant insert on table public.telegram_member_profiles to service_role;
grant update on table public.telegram_member_profiles to service_role;
alter table public.telegram_member_profiles enable row level security;
revoke all on table public.telegram_profile_welcomes from public, anon, authenticated, service_role;
alter table public.telegram_profile_welcomes enable row level security;
revoke all on table public.telegram_training_members from public, anon, authenticated, service_role;
grant select on table public.telegram_training_members to service_role;
grant insert on table public.telegram_training_members to service_role;
grant update on table public.telegram_training_members to service_role;
grant delete on table public.telegram_training_members to service_role;
revoke all on table public.telegram_training_stats from public, anon, authenticated, service_role;
grant select on table public.telegram_training_stats to service_role;
grant insert on table public.telegram_training_stats to service_role;
grant update on table public.telegram_training_stats to service_role;
grant delete on table public.telegram_training_stats to service_role;
revoke all on table public.telegram_unmatched from public, anon, authenticated, service_role;
grant select on table public.telegram_unmatched to anon;
grant insert on table public.telegram_unmatched to anon;
grant update on table public.telegram_unmatched to anon;
grant delete on table public.telegram_unmatched to anon;
grant select on table public.telegram_unmatched to authenticated;
grant insert on table public.telegram_unmatched to authenticated;
grant update on table public.telegram_unmatched to authenticated;
grant delete on table public.telegram_unmatched to authenticated;
grant select on table public.telegram_unmatched to service_role;
grant insert on table public.telegram_unmatched to service_role;
grant update on table public.telegram_unmatched to service_role;
grant delete on table public.telegram_unmatched to service_role;
alter table public.telegram_unmatched enable row level security;
revoke all on table public.training_sessions from public, anon, authenticated, service_role;
grant select on table public.training_sessions to anon;
grant insert on table public.training_sessions to anon;
grant update on table public.training_sessions to anon;
grant delete on table public.training_sessions to anon;
grant select on table public.training_sessions to authenticated;
grant insert on table public.training_sessions to authenticated;
grant update on table public.training_sessions to authenticated;
grant delete on table public.training_sessions to authenticated;
grant select on table public.training_sessions to service_role;
grant insert on table public.training_sessions to service_role;
grant update on table public.training_sessions to service_role;
grant delete on table public.training_sessions to service_role;
alter table public.training_sessions enable row level security;
revoke all on table public.trial_bookings from public, anon, authenticated, service_role;
grant select on table public.trial_bookings to service_role;
grant insert on table public.trial_bookings to service_role;
grant update on table public.trial_bookings to service_role;
grant delete on table public.trial_bookings to service_role;
alter table public.trial_bookings enable row level security;
revoke all on table public.trial_config from public, anon, authenticated, service_role;
grant select on table public.trial_config to service_role;
grant insert on table public.trial_config to service_role;
grant update on table public.trial_config to service_role;
grant delete on table public.trial_config to service_role;
alter table public.trial_config enable row level security;
revoke all on table public.trial_events from public, anon, authenticated, service_role;
grant select on table public.trial_events to service_role;
grant insert on table public.trial_events to service_role;
grant update on table public.trial_events to service_role;
grant delete on table public.trial_events to service_role;
alter table public.trial_events enable row level security;
revoke all on table public.trial_invitations from public, anon, authenticated, service_role;
grant select on table public.trial_invitations to service_role;
grant insert on table public.trial_invitations to service_role;
grant update on table public.trial_invitations to service_role;
grant delete on table public.trial_invitations to service_role;
alter table public.trial_invitations enable row level security;
revoke all on table public.trial_messages from public, anon, authenticated, service_role;
grant select on table public.trial_messages to service_role;
grant insert on table public.trial_messages to service_role;
grant update on table public.trial_messages to service_role;
grant delete on table public.trial_messages to service_role;
alter table public.trial_messages enable row level security;
revoke all on table public.trial_prospects from public, anon, authenticated, service_role;
grant select on table public.trial_prospects to service_role;
grant insert on table public.trial_prospects to service_role;
grant update on table public.trial_prospects to service_role;
grant delete on table public.trial_prospects to service_role;
alter table public.trial_prospects enable row level security;
revoke all on table public.trial_questions from public, anon, authenticated, service_role;
grant select on table public.trial_questions to service_role;
grant insert on table public.trial_questions to service_role;
grant update on table public.trial_questions to service_role;
grant delete on table public.trial_questions to service_role;
alter table public.trial_questions enable row level security;
revoke all on table public.trial_reply_drafts from public, anon, authenticated, service_role;
grant select on table public.trial_reply_drafts to service_role;
grant insert on table public.trial_reply_drafts to service_role;
grant update on table public.trial_reply_drafts to service_role;
grant delete on table public.trial_reply_drafts to service_role;
alter table public.trial_reply_drafts enable row level security;

create policy "Authenticated read members" on public.members as PERMISSIVE for SELECT to authenticated using (true);
create policy "Authenticated write members" on public.members as PERMISSIVE for ALL to authenticated using (true) with check (true);
create policy "Authenticated read payments" on public.payments as PERMISSIVE for SELECT to authenticated using (true);
create policy "Authenticated write payments" on public.payments as PERMISSIVE for ALL to authenticated using (true) with check (true);
