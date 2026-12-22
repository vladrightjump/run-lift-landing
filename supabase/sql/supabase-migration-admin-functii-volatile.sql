-- Funcțiile de citire din panou devin VOLATILE.
-- De la migrarea sesiunilor (supabase-migration-sesiuni-inactivitate.sql), admin_check_token
-- prelungește sesiunea, deci scrie. PostgREST rulează funcțiile STABLE într-o tranzacție
-- read-only, iar scrierea pica cu 25006 (HTTP 405): panoul nu mai putea citi datele botului.
-- Schimbă doar volatilitatea; corpurile și drepturile rămân. Se poate rula de mai multe ori.
-- Întoarcere: aceleași instrucțiuni cu `stable`, doar după ce admin_check_token nu mai scrie.
begin;

alter function runlift.admin_giveaway_date(uuid, uuid) volatile;
alter function runlift.admin_read_online_program(uuid) volatile;
alter function runlift.admin_read_site_page(uuid, text) volatile;
alter function runlift.admin_sala_birthdays_status(uuid) volatile;
alter function runlift.admin_sala_date(uuid) volatile;
alter function runlift.admin_sala_feedback_dashboard(uuid, integer) volatile;
alter function runlift.admin_sala_feedback_profile(uuid, uuid) volatile;
alter function runlift.admin_sala_onboarding_profile(uuid, bigint) volatile;
alter function runlift.admin_sala_read_birthday(uuid, uuid) volatile;
alter function runlift.admin_sala_rezumat(uuid) volatile;
alter function runlift.admin_sala_voturi(uuid, uuid) volatile;
alter function runlift.admin_trial_data(uuid) volatile;

-- PostgREST ține volatilitatea în cache-ul de schemă.
notify pgrst, 'reload schema';

commit;
