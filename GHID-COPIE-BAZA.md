# Copia de siguranță a bazei

O copie criptată, făcută de organizator pe calculatorul lui. Repo-ul e public, deci copia nu se face din GitHub Actions și nu se comite niciodată.

## Ce intră

- schemele `runlift` și `public`: înscrieri, membri, plăți, prezențe, conturi, setări;
- conturile Supabase Auth (gym-app), fiindcă plățile și lista `gym_staff` trimit la ele.

Nu intră secretele funcțiilor Edge, cheile din Vault, programările `pg_cron` și codul. Cheile prin care se citesc ceasurile sunt criptate cu una din Vault: fără ea, sportivii își conectează ceasul din nou.

## O singură dată

1. `brew install postgresql@17`, apoi pune-l în PATH: `export PATH="$(brew --prefix postgresql@17)/bin:$PATH"`. Un `pg_dump` mai vechi decât serverul se oprește cu „server version mismatch”.
2. Alege o parolă lungă pentru copii și salveaz-o în managerul de parole. Fără ea, copia nu se mai deschide.
3. Din Supabase → **Connect** → **Session pooler**, ia adresa (`Host`) și utilizatorul (`User`).
4. Din Supabase → **Database** → **Settings** → **SSL Configuration**, descarcă certificatul și pune-l în `~/.postgresql/root.crt`. Fără el, conexiunea se oprește: așa se verifică faptul că parola ajunge chiar la Supabase.

## Copia

```bash
PGHOST=<Host> PGUSER=<User> scripts/copie-baza.sh
```

Scriptul cere cele două parole pe ecran (pe a copiei de două ori) și scrie în `~/Copii-RunLift`. Un fișier apare acolo numai dacă a ieșit întreg.

**Când:** o dată pe săptămână, înainte de fiecare migrare și înaintea unui eveniment.

**Cât se păstrează:** 30 de zile, cu cel puțin ultima copie păstrată mereu. Copiile mai vechi se șterg, altfel ar ține date pe care politica promite că le ștergem.

## Proba restaurării

O copie neîncercată nu e o copie. O dată la trei luni, într-un proiect Supabase nou și gol, niciodată în producție.

Proiectul nou are nevoie întâi de extensiile `pgcrypto` și `pg_net`. Completează cele șase valori de mai jos, apoi rulează:

```bash
export FISIER='<fișierul .enc>' REF_NOU='<ref-ul proiectului nou>' CHEIE_NOUA='<cheia publicabilă nouă>'
export PGHOST='<Host nou>' PGUSER='<User nou>' PGDATABASE=postgres PGSSLMODE=verify-full
deschide() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:COPIE_PAROLA -in "$FISIER" | gunzip; }

{ printf 'Parola copiei: '; read -rs COPIE_PAROLA; export COPIE_PAROLA; echo
printf 'Parola bazei noi: '; read -rs PGPASSWORD; export PGPASSWORD; echo
deschide | tail -1; }
```

Ultima comandă trebuie să scrie `-- COPIE COMPLETĂ`. Dacă nu, oprește-te: copia sau parola nu e bună.

```bash
case "$PGHOST$PGUSER$REF_NOU" in *whyndrjcezmtajbykeil*) echo 'STOP: e baza de producție';; *)
psql -q -v ON_ERROR_STOP=1 <<'SQL' &&
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
SQL
deschide | LC_ALL=C sed \
  -e '/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin /d' \
  -e "s/whyndrjcezmtajbykeil/$REF_NOU/g" \
  -e "s/sb_publishable_[A-Za-z0-9_-]*/$CHEIE_NOUA/g" | psql -q > /dev/null
;; esac
```

Primele trei comenzi contează: un proiect nou dă cheii publice drepturi pe tot ce se creează în `public`, iar copia nu le retrage. `sed` mută adresa funcțiilor pe proiectul nou, altfel baza restaurată ar trimite emailuri prin producție.

Mesajul că schema `public` există deja e normal. Orice altă eroare afișată se rezolvă înainte să te bazezi pe copie.

Verifică apoi:

- `select count(*) from runlift.registrations;` și `select count(*) from public.members;` dau aceleași valori ca în producție;
- `select count(*) from public.payments p left join auth.users u on u.id = p.recorded_by where p.recorded_by is not null and u.id is null;` dă 0;
- cheia publică nu citește membrii: `select has_table_privilege('anon', 'public.telegram_training_members', 'select');` dă `false`;
- numărul de funcții pe care le poate chema e cel din producție: `select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('anon', oid, 'execute');`.

La sfârșit, șterge proiectul de probă: conține date personale. Închide și terminalul, ca parolele să nu rămână în el.

## După un accident adevărat

1. Restaurează ca la probă, cu toate verificările.
2. Rulează `select runlift.sterge_la_termen();` dacă migrarea era aplicată, ca datele șterse între timp la termen să nu se întoarcă.
3. În Project Settings → API, expune schema `runlift`. Fără ea, site-ul nu citește nimic.
4. Pune la loc secretele funcțiilor Edge și cheia din Vault, apoi publică funcțiile.
5. Schimbă adresa și cheile Supabase la site, la bot și la gym-app.
6. La urmă, rearmează programările din `supabase/sql/supabase-cron-*-ARM.sql`, cu adresa proiectului nou.

Dezabonările făcute după copie s-au pierdut. Nu trimite un anunț până nu le compari cu cererile primite între timp.
