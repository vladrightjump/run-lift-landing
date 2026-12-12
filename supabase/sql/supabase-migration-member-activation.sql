-- Stage 2. Run only during the coordinated release, after member-accounts.
begin;
-- public.payments belongs to the other app. Stop before making any change
-- until its owner has closed direct client access on the shared project.
do $$
begin
  if exists (
    select 1 from (values ('public.members'), ('public.payments')) as t(name)
      cross join (values ('anon'), ('authenticated')) as r(name)
    where has_table_privilege(r.name, t.name, 'SELECT, INSERT, UPDATE, DELETE')
  ) then raise exception 'member_accounts_require_private_gym_tables'; end if;
end
$$;

-- No alternate anonymous path to the program. Homepage still advertises it.
drop function if exists runlift.public_online_program();

grant execute on function runlift.member_portal(text,jsonb) to authenticated;
grant execute on function runlift.admin_accounts(uuid,uuid,text) to anon, authenticated;
commit;
