-- „Ai uitat parola?" pentru administratorii principali. Dovada e o sesiune de admin deschisă în ultimele 10 minute:
-- omul tocmai a intrat cu Google sau cu parola veche. O sesiune mai veche, furată de pe un dispozitiv, nu ajunge.
-- Administratorii numiți au parolă de sportiv și o schimbă din /cont. Se poate rula de mai multe ori.
create or replace function runlift.admin_set_password(p_token uuid,p_password text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor runlift.admin_users;
begin
  select a.* into actor from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
    where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '10 minutes' for update of a;
  if not found then raise exception 'invalid_token'; end if;
  if actor.member_id is not null then return jsonb_build_object('error','member'); end if;
  -- bcrypt ia în seamă numai primii 72 de octeți.
  if p_password is null or length(p_password)<12 or octet_length(p_password)>72 then return jsonb_build_object('error','length'); end if;
  update runlift.admin_users set password_hash=extensions.crypt(p_password,extensions.gen_salt('bf',11)) where id=actor.id;
  delete from runlift.admin_login_attempts where username=actor.username;
  delete from runlift.admin_sessions where user_id=actor.id and token<>p_token;
  perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('action','set_password'));
  return jsonb_build_object('saved',true,'username',actor.username);
end
$$;
revoke all on function runlift.admin_set_password(uuid,text) from public,anon,authenticated,service_role;
grant execute on function runlift.admin_set_password(uuid,text) to anon;
