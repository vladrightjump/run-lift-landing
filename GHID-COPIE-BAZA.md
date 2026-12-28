# Copia de siguranță a bazei

În fiecare duminică seara, GitHub face o copie criptată a bazei și o urcă în Cloudflare R2, într-un bucket privat din Uniunea Europeană. E mereu una singură: cea nouă o înlocuiește pe cea veche.

Repo-ul e public, deci copia se criptează înainte să iasă din rulare, nu devine niciodată artefact și nu se comite. GitHub are doar cheia publică, cu care copia se închide. Cheia care o deschide e numai la organizator. **Dacă se pierde, copiile nu se mai deschid.**

## Ce intră

- schemele `runlift` și `public`: înscrieri, membri, plăți, prezențe, conturi, setări;
- conturile Supabase Auth, fiindcă plățile și lista `gym_staff` trimit la ele.

Nu intră secretele funcțiilor Edge, cheile din Vault, programările `pg_cron` și codul. Cheile prin care se citesc ceasurile sunt criptate cu una din Vault: fără ea, sportivii își conectează ceasul din nou.

## Pregătirea, o singură dată

1. **Bucketul.** Cloudflare → R2 → **Create bucket**: numele `runlift-backup`, **Specify jurisdiction** → **European Union**. Nu pune reguli în **Bucket lock rules**: ar opri înlocuirea copiei.
2. **Cheia R2.** R2 → **Manage API tokens** → **Create API token**: dreptul **Object Read & Write**, numai pentru `runlift-backup`.
3. **Cheia copiei.** Pe calculator: `brew install age`, apoi `age-keygen -pq=false`. Fără `-pq=false`, cheia începe cu `age1pq1` și versiunea de `age` din GitHub n-o cunoaște. Rândul `AGE-SECRET-KEY-…` merge în managerul de parole și nicăieri altundeva. `age1…` e cheia publică.
4. **Utilizatorul bazei.** Poate doar să citească. În Supabase → SQL Editor, cu o parolă lungă, generată, fără apostrof:

   ```sql
   create role copie_saptamanala login password '<parola>' bypassrls;
   grant pg_read_all_data to copie_saptamanala;
   alter role copie_saptamanala set default_transaction_read_only = on;
   ```

5. **GitHub.** Settings → Environments → mediul `copie-baza`, cu **Deployment branches** → **Selected branches** → `main`. Apoi, în el:

   | Fel | Nume | Valoare |
   | --- | --- | --- |
   | Secret | `COPIE_PGPASSWORD` | parola de la pasul 4 |
   | Secret | `R2_ACCESS_KEY_ID` | Access Key ID de la pasul 2 |
   | Secret | `R2_SECRET_ACCESS_KEY` | Secret Access Key de la pasul 2 |
   | Variabilă | `COPIE_PGHOST` | Supabase → **Connect** → **Session pooler** → Host |
   | Variabilă | `COPIE_PGUSER` | `copie_saptamanala.whyndrjcezmtajbykeil` |
   | Variabilă | `COPIE_CHEIE` | cheia publică `age1…` |
   | Variabilă | `R2_CONT` | Account ID din Cloudflare |

6. **Alerta de cost.** Cloudflare → Manage Account → Billing → Billable Usage → **Create budget alert**, la 1 dolar.
7. Pornește prima copie de mână, ca mai jos.

## Copia

**De la sine:** duminică seara. După urcare, rularea descarcă fișierul și îl compară, apoi îl șterge pe cel vechi. Dacă pică înainte, copia veche rămâne. O copie de peste două ori mai mică decât cea din R2 e refuzată, fiindcă arată a date pierdute; dacă baza chiar s-a micșorat, șterge copia veche din R2 și pornește rularea din nou.

**Dacă observi date stricate sau șterse din greșeală,** descarcă imediat copia din R2: duminică o înlocuiește una făcută din baza stricată.

**Costul.** R2 e gratuit până la 10 GB, dar nu are o limită de cheltuieli. O pune rularea: un fișier peste 100 MB nu se urcă, iar în bucket rămâne unul singur. Alerta din Cloudflare acoperă cazul în care cineva ar folosi cheia R2 furată.

**De mână,** înainte de o migrare sau de un eveniment: GitHub → Actions → **Copia săptămânală a bazei** → **Run workflow**. Și ea o înlocuiește pe cea din R2.

**Când pică,** se deschide o problemă în GitHub, care ajunge pe email. În admin, ecranul Acum arată când s-a făcut ultima copie; dacă a picat sau întârzie, apare și în „De rezolvat”. GitHub oprește rulările programate dacă repo-ul nu are activitate 60 de zile: după o pauză lungă, uită-te în Actions.

**Pe calculator,** fără GitHub și R2, cu `pg_dump` 17 (`brew install postgresql@17`) și `age` în PATH. Copiile de aici se șterg de mână, după cel mult 30 de zile:

```bash
PGHOST=<Host> PGUSER=copie_saptamanala.whyndrjcezmtajbykeil COPIE_CHEIE=age1… scripts/copie-baza.sh
```

## Proba restaurării

O copie neîncercată nu e o copie. Descarcă copia din Cloudflare → R2 → `runlift-backup`. O dată la trei luni, într-un proiect Supabase nou și gol, niciodată în producție.

Proiectul nou are nevoie întâi de extensiile `pgcrypto` și `pg_net`. Completează cele șase valori de mai jos, apoi rulează:

```bash
export FISIER='<fișierul .age>' REF_NOU='<ref-ul proiectului nou>' CHEIE_NOUA='<cheia publicabilă nouă>'
export PGHOST='<Host nou>' PGUSER='<User nou>' PGDATABASE=postgres PGSSLMODE=verify-full PGSSLROOTCERT=supabase/prod-ca-2021.crt
deschide() { age -d -i - "$FISIER" <<<"$COPIE_SECRET" | gunzip; }

{ printf 'Cheia copiei (AGE-SECRET-KEY-…): '; read -rs COPIE_SECRET; echo
printf 'Parola bazei noi: '; read -rs PGPASSWORD; export PGPASSWORD; echo
deschide | tail -1; }
```

Ultima comandă trebuie să scrie `-- COPIE COMPLETĂ`. Dacă nu, oprește-te: copia sau cheia nu e bună.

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
5. Schimbă adresa și cheile Supabase la site și la bot.
6. La urmă, rearmează programările din `supabase/sql/supabase-cron-*-ARM.sql`, cu adresa proiectului nou.

Dezabonările făcute după copie s-au pierdut. Nu trimite un anunț până nu le compari cu cererile primite între timp.
