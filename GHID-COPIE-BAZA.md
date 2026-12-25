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

## Copia

```bash
PGHOST=<Host> PGUSER=<User> scripts/copie-baza.sh
```

Scriptul cere cele două parole pe ecran și scrie în `~/Copii-RunLift`. Un fișier apare acolo numai dacă a ieșit întreg.

**Când:** o dată pe săptămână, înainte de fiecare migrare și înaintea unui eveniment.

**Cât se păstrează:** 30 de zile, cu cel puțin ultima copie păstrată mereu. Copiile mai vechi se șterg, altfel ar ține date pe care politica promite că le ștergem.

## Proba restaurării

O copie neîncercată nu e o copie. O dată la trei luni, într-un proiect Supabase nou și gol, niciodată în producție:

```bash
read -rs COPIE_PAROLA && export COPIE_PAROLA
deschide() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:COPIE_PAROLA -in <fișier> | gunzip; }
deschide | tail -1        # -- COPIE COMPLETĂ
deschide | PGHOST=<Host nou> PGUSER=<User nou> PGDATABASE=postgres psql -W -q > /dev/null
```

Proiectul de probă are nevoie întâi de extensiile `pgcrypto` și `pg_net`. Mesajul că schema `public` există deja e normal. Orice altă eroare afișată se rezolvă înainte să te bazezi pe copie.

Verifică apoi:

- `select count(*) from runlift.registrations;` și `select count(*) from public.members;` dau aceleași valori ca în producție;
- `select count(*) from public.payments p left join auth.users u on u.id = p.recorded_by where p.recorded_by is not null and u.id is null;` dă 0.

La sfârșit, șterge proiectul de probă: conține date personale.

## După un accident adevărat

1. Restaurează ca la probă.
2. Rulează `select runlift.sterge_la_termen();`, ca datele șterse între timp la termen să nu se întoarcă.
3. Rearmează programările din `supabase/sql/supabase-cron-*-ARM.sql`.
4. Pune la loc secretele funcțiilor Edge și cheia din Vault, apoi publică funcțiile.
