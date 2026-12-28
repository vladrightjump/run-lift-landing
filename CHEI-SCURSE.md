# CHEI-SCURSE.md — ce faci când o cheie scapă

O pagină pentru operator. O cheie „scapă” când ajunge unde nu trebuie: un commit, o captură de ecran,
un mesaj, un jurnal sau un laptop pierdut. Nu încerca să afli întâi dacă a folosit-o cineva: rotește-o.
Valorile nu se scriu niciodată aici, în repo sau în chat.

Ordinea generală: **oprește ce poate face rău → rotește cheia → actualizează fiecare consumator →
verifică → notează în jurnalul de incidente**.

---

## Tokenul botului de Telegram (`TELEGRAM_BOT_TOKEN`)

Cine îl are poate scrie în grup și în privat în numele botului și poate muta webhook-ul.

1. În Telegram, la @BotFather: `/mybots` → botul → **API Token** → **Revoke current token**. Tokenul vechi
   nu mai merge din clipa asta, iar botul tace până la pasul 2.
2. În Railway → `parkgym-telegram-bot` → `bot` → Variables: înlocuiește `TELEGRAM_BOT_TOKEN`. Railway
   repornește serviciul.
3. Reînregistrează webhook-ul cu tokenul nou: `npm run set-webhook` din `bot/`, cu variabilele de
   producție (vezi `bot/README.md`, „Deploy”).
4. Verifică: trimite botului `/start` în privat; în jurnalele Railway apare o cerere pe
   `/telegram/webhook` cu răspuns 200.

## Secretul webhook-ului (`TELEGRAM_WEBHOOK_SECRET`)

Cine îl are poate trimite botului update-uri false (voturi, comenzi care par de la organizatori).

1. Generează o valoare aleatorie nouă (de exemplu `openssl rand -hex 32`).
2. Pune-o în Railway, în `TELEGRAM_WEBHOOK_SECRET`.
3. Rulează `npm run set-webhook` imediat după repornire: Telegram trimite secretul nou doar după
   reînregistrare. Între pași, update-urile primesc 401 și Telegram le reîncearcă singur.
4. Verifică la fel ca mai sus. Dacă după 10 minute vine alerta „Webhook Telegram: eroare de livrare
   recentă”, secretul din Railway și cel înregistrat diferă: repetă pasul 3.

## Cheile copiei săptămânale (mediul `copie-baza` din GitHub)

- **Parola bazei (`COPIE_PGPASSWORD`):** cine o are poate citi toată baza, dar nu o poate schimba. În Supabase → SQL
  Editor: `alter role copie_saptamanala password '<parola nouă>';`, apoi pune-o în secret.
- **Cheia R2:** cine o are poate descărca și urca fișiere criptate, dar nu șterge copiile mai noi de 21 de zile.
  Cloudflare → R2 → **Manage API tokens**: șterge-o, fă alta și pune ambele valori în secrete.
- **Cheia care deschide copiile (`AGE-SECRET-KEY-…`):** fă una nouă cu `age-keygen` și schimbă `COPIE_CHEIE`.
  Copiile vechi se deschid în continuare cu cea scăpată: șterge-le din R2 după ce există una nouă.

Verifică: Actions → **Copia săptămânală a bazei** → **Run workflow** iese verde. Pașii: `GHID-COPIE-BAZA.md`.

## Cheia de service Supabase

Cine o are citește și scrie tot proiectul `ironworks-gym`, ocolind RLS: membri, înscrieri, conturi,
datele de la ceas, plățile gym-app, utilizatorii din Auth. Este scurgerea cea mai gravă.

**Consumatorii — toți trebuie actualizați:**

| Unde | Variabila |
| --- | --- |
| Botul, Railway → `bot` | `SUPABASE_SERVICE_ROLE_KEY` |
| Funcțiile Edge (`google-signin`, `member-login`, `send-email`, `submit-form`, `unsubscribe`, `watch-coros`) | cheia injectată automat de Supabase (`SUPABASE_SERVICE_ROLE_KEY`) |
| `send-email` | secretul separat `RUNLIFT_SERVICE_KEY` (scrie în `email_log`) |
| Gym-app, Vercel | variabila lui de service, cât timp proiectul mai există |

**Mai întâi află ce tip de chei are proiectul:** Supabase Dashboard → Project Settings → API Keys.

- **Chei noi (`sb_secret_...`):** creează o cheie secretă nouă, actualizează consumatorii din tabel,
  apoi șterge-o pe cea veche. Cheia publică și sesiunile utilizatorilor nu sunt afectate.
- **Chei vechi JWT (`service_role`):** cheia nu se rotește singură; se rotește **secretul JWT** al
  proiectului. Asta invalidează și cheia publică `anon` și **toate sesiunile** (organizatorii și
  membrii trebuie să intre din nou), iar site-ul are nevoie de noua cheie publică la build (Vercel).
  Dacă se poate, treci întâi pe chei noi și abia apoi rotește.

**Verifică:** botul răspunde la `/start` și nu scrie `bot_operation_failed` cu `dependency: supabase`;
o înscriere de probă pe site trece; `/admin` se deschide.

## Tokenul de monitorizare (`BOT_MONITOR_TOKEN`)

Cine îl are vede doar starea botului (fără date ale membrilor), dar poate declanșa e-mailuri false.

1. Pune monitorul din Better Stack pe pauză.
2. Schimbă valoarea în Railway, apoi în antetul monitorului.
3. Reia monitorul după ce cererea autorizată pe `/monitoring/status` răspunde 200.

---

## Înregistrările noi în Supabase Auth

Utilizatorii autentificați au avut acces la `public.members` și `public.payments` prin politicile vechi
ale gym-app. Până se aplică migrarea `supabase-migration-gym-app-acces-inchis.sql` (vezi
`MIGRATIONS.md`), înregistrările noi rămân **oprite**: Dashboard → Authentication → Sign In / Providers →
„Allow new users to sign up” dezactivat.

Le repornește un organizator, pentru că activarea conturilor de membri creează contul singur cu cod pe
email, abia după ce:

1. migrarea gym-app e aplicată și verificată;
2. interogarea din `MIGRATIONS.md` (secțiunea migrării gym-app, „Verificare după aplicare”) nu găsește
   niciun tabel din `public` deschis rolurilor `anon` sau `authenticated`.
