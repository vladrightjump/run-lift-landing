-- Invitația de administrator. Un administrator principal numește o adresă Gmail, cu parola lui, iar omul intră
-- la /admin cu Google cu adresa aceea și primește drepturile. Linkul nu conține nimic secret: contează contul Google.
-- Un administrator numit din profil poate intra și el cu Google, dacă profilul lui e legat de un cont Google.
-- Se poate rula de mai multe ori.
begin;

-- Numai Gmail: acolo Google confirmă și că adresa e a contului, nu doar că a fost verificată cândva.
create table if not exists runlift.admin_invites (
  email text primary key check (email ~ '^[a-z0-9.+_-]+@gmail\.com$'),
  invited_by bigint not null references runlift.admin_users(id) on delete cascade,
  expires_at timestamptz not null default now()+interval '14 days'
);
alter table runlift.admin_invites enable row level security;
revoke all on table runlift.admin_invites from public,anon,authenticated,service_role;

-- Profilul unui cont Google, găsit sau creat. Null dacă adresa e deja a altui profil.
create or replace function runlift.google_profile(p_subject text,p_email text)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
  -- The verified Google address can open an email-only account. Once bound,
  -- only that subject can use Google. A changed address retires the old password.
  perform pg_advisory_xact_lock(hashtextextended(lower(p_email),107));
  select user_id into uid from runlift.member_accounts where google_subject=p_subject for update;
  if found then
    if exists(select from runlift.member_accounts where user_id=uid and lower(member_email)<>lower(p_email)) then
      -- Noua adresă e deja a altui profil: nu le unim și nu lăsăm două profiluri pe aceeași adresă.
      if exists(select from runlift.member_accounts where lower(member_email)=lower(p_email) and user_id<>uid) then return null; end if;
      delete from runlift.member_passwords where user_id=uid;
      -- Drepturile de administrator nu trec pe altă adresă, nici când profilul n-avea parolă.
      delete from runlift.admin_sessions s using runlift.admin_users a where a.id=s.user_id and a.member_id=uid;
      delete from runlift.admin_users where member_id=uid;
      delete from runlift.google_member_sessions where user_id=uid;
      update runlift.member_accounts set member_email=lower(p_email) where user_id=uid;
    end if;
    return uid;
  end if;
  update runlift.member_accounts set google_subject=p_subject
    where lower(member_email)=lower(p_email) and google_subject is null returning user_id into uid;
  if found then return uid; end if;
  -- Adresa e a unui profil legat de alt cont Google: nu combinăm subiecte diferite.
  if exists(select from runlift.member_accounts where lower(member_email)=lower(p_email)) then return null; end if;
  insert into runlift.member_accounts(user_id,google_subject,member_email)
    values(gen_random_uuid(),p_subject,lower(p_email)) returning user_id into uid;
  return uid;
end
$$;
revoke all on function runlift.google_profile(text,text) from public,anon,authenticated,service_role;

-- Administratorul numit căruia îi aparține contul Google. O invitație valabilă îl numește acum și se consumă.
create or replace function runlift.google_delegate(p_subject text,p_email text)
returns bigint language plpgsql security definer set search_path='' as $$
declare
  uid uuid;
  delegated bigint;
begin
  select a.id into delegated from runlift.admin_users a join runlift.member_accounts m on m.user_id=a.member_id
    where m.google_subject=p_subject and lower(m.member_email)=lower(p_email) for share of a;
  if found then return delegated; end if;
  perform 1 from runlift.admin_invites where email=lower(p_email) and expires_at>now() for update;
  if not found then return null; end if;
  uid := runlift.google_profile(p_subject,p_email);
  if uid is null then return null; end if;
  delete from runlift.admin_invites where email=lower(p_email);
  insert into runlift.admin_users(username,password_hash,member_id) values('member-'||uid,'!',uid) returning id into delegated;
  insert into runlift.admin_events(tip,detaliu)
    values('member_access',jsonb_build_object('user_id',uid,'action','accept_invite','admin','member-'||uid));
  return delegated;
end
$$;
revoke all on function runlift.google_delegate(text,text) from public,anon,authenticated,service_role;

create or replace function runlift.google_exchange(p_kind text,p_nonce text,p_subject text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  organizer bigint;
  member_id uuid;
  session_id uuid;
begin
  if nullif(p_subject,'') is null or nullif(p_email,'') is null or nullif(p_nonce,'') is null
    then return null; end if;
  delete from runlift.google_proofs where expires_at <= now();
  insert into runlift.google_proofs(nonce) values(p_nonce) on conflict do nothing;
  if not found then return null; end if;
  if p_kind='admin' then
    select user_id into organizer from runlift.organizer_google_access where subject=p_subject for share;
    if not found then
      organizer := runlift.google_delegate(p_subject,p_email);
      if organizer is null then return jsonb_build_object('error','restricted'); end if;
    else
      perform 1 from runlift.google_admin_links where user_id=organizer and subject=p_subject for share;
      if not found then
        update runlift.google_proofs set ticket=gen_random_uuid(),subject=p_subject
          where nonce=p_nonce returning ticket into session_id;
        return jsonb_build_object('ticket',session_id,'email',p_email);
      end if;
    end if;
    delete from runlift.admin_sessions where expires_at <= now();
    insert into runlift.admin_sessions(user_id) values(organizer) returning token into session_id;
    return jsonb_build_object('token',session_id);
  elsif p_kind='member' then
    member_id := runlift.google_profile(p_subject,p_email);
    if member_id is null then return jsonb_build_object('error','email_taken'); end if;
    delete from runlift.google_member_sessions where expires_at <= now();
    insert into runlift.google_member_sessions(user_id) values(member_id) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',member_id);
  end if;
  return null;
end
$$;
revoke all on function runlift.google_exchange(text,text,text,text) from public,anon,authenticated;
grant execute on function runlift.google_exchange(text,text,text,text) to service_role;

-- Fresh owner password is mandatory even when the current session came from Google.
-- A failed password returns normally so the login failure counter is committed.
create or replace function runlift.admin_organizer(p_token uuid,p_user uuid,p_action text,p_password text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor runlift.admin_users;
  target runlift.member_accounts;
  proof uuid;
  delegated bigint;
begin
  select a.* into actor from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
    where s.token=p_token and s.expires_at>now() and a.member_id is null for update of a;
  if not found then raise exception 'invalid_token'; end if;
  if p_action='owners' then
    return (select jsonb_agg(jsonb_build_object('username',a.username,'self',a.id=actor.id,
      'google',exists(select from runlift.google_admin_links g join runlift.organizer_google_access w
        on w.user_id=g.user_id and w.subject=g.subject where g.user_id=a.id)) order by a.id)
      from runlift.admin_users a where a.member_id is null);
  elsif p_action='invites' then
    return (select coalesce(jsonb_agg(jsonb_build_object('email',i.email,'expires_at',i.expires_at) order by i.expires_at),'[]')
      from runlift.admin_invites i where i.expires_at>now());
  end if;
  if p_action is null or p_action not in ('grant_admin','revoke_admin','allow_google','invite_admin','cancel_invite')
    then raise exception 'action_invalid'; end if;
  proof := runlift.admin_login(actor.username,p_password);
  if proof is null then return jsonb_build_object('error','password'); end if;
  delete from runlift.admin_sessions where token=proof;
  if p_action in ('invite_admin','cancel_invite') then
    if p_action='invite_admin' then
      if p_email is null or p_email !~ '^[a-z0-9.+_-]+@gmail\.com$' then return jsonb_build_object('error','email'); end if;
      if exists(select from runlift.member_accounts m where lower(m.member_email)=p_email and
        (exists(select from runlift.admin_users a where a.member_id=m.user_id)
          or exists(select from runlift.organizer_google_access g where g.subject=m.google_subject)))
        then return jsonb_build_object('error','already'); end if;
      insert into runlift.admin_invites(email,invited_by) values(p_email,actor.id)
        on conflict(email) do update set invited_by=excluded.invited_by,expires_at=excluded.expires_at;
    else
      delete from runlift.admin_invites where email=p_email;
    end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('email',p_email,'action',p_action));
    return jsonb_build_object('saved',true);
  end if;
  select * into target from runlift.member_accounts where user_id=p_user and member_email=p_email for update;
  if not found then raise exception 'account_changed'; end if;
  select id into delegated from runlift.admin_users where member_id=p_user for update;
  -- O invitație uitată nu trebuie să dea înapoi un drept retras.
  delete from runlift.admin_invites where email=lower(p_email);
  if p_action='revoke_admin' then
    if delegated is null then raise exception 'account_changed'; end if;
    delete from runlift.admin_sessions where user_id=delegated;
    delete from runlift.admin_users where id=delegated;
  else
    if delegated is not null or exists(select from runlift.organizer_google_access where subject=target.google_subject)
      then raise exception 'account_changed'; end if;
    if p_action='allow_google' then
      -- An owner may preapprove only their own pairing. The Google proof and
      -- password are still required at /admin before the first Google login.
      if target.google_subject is null then raise exception 'google_required'; end if;
      insert into runlift.organizer_google_access(user_id,subject) values(actor.id,target.google_subject);
    else
      if not exists(select from runlift.member_passwords where user_id=p_user) then raise exception 'password_required'; end if;
      insert into runlift.admin_users(username,password_hash,member_id) values('member-'||p_user,'!',p_user);
    end if;
  end if;
  perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  return jsonb_build_object('saved',true);
end
$$;
revoke all on function runlift.admin_organizer(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function runlift.admin_organizer(uuid,uuid,text,text,text) to anon;

commit;
