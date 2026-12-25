-- ⚠️ ARMARE ștergere la termen — RULEAZĂ MANUAL, O SINGURĂ DATĂ.
--
-- Programează `runlift.sterge_la_termen()` în fiecare noapte, la 03:17 UTC. Ce
-- șterge nu se poate recupera din bază, deci întâi verifică.
--
-- Înainte (nu lasă nimic în urmă; în decembrie 2026 toate valorile sunt 0):
--   begin; select runlift.sterge_la_termen(); rollback;
--
-- Precondiție: `supabase-migration-termene-pastrare.sql` aplicată.
-- Proiect: ironworks-gym (whyndrjcezmtajbykeil), schema runlift.

create extension if not exists pg_cron;

-- Idempotent: re-rularea suprascrie job-ul cu același nume.
select cron.schedule('runlift_termene', '17 3 * * *', $$select runlift.sterge_la_termen();$$);

-- --- DEZARMARE ---
-- select cron.unschedule('runlift_termene');

-- --- INSPECȚIE ---
-- select status, return_message, start_time from cron.job_run_details
--  where jobid = (select jobid from cron.job where jobname = 'runlift_termene')
--  order by start_time desc limit 5;
