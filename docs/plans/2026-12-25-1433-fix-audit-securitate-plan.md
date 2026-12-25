---
title: Remedierea auditului de securitate - Plan
type: fix
date: 2026-12-25
topic: audit-securitate
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Remedierea auditului de securitate - Plan

## Goal Capsule

- **Objective:** Datele membrilor și ale participanților Run + Lift sunt accesibile numai celor numiți, se pot recupera după un accident și dispar la termenul promis în politica de confidențialitate.
- **Means:** listă explicită de conturi pentru gym-app (KTD1), copie criptată făcută local (KTD3), ștergere zilnică în baza de date (KTD4), dependențe actualizate și urmărite (KTD6).
- **Authority:** cererea organizatorului din 25 decembrie 2026, apoi `AGENTS.md`, apoi acest plan.
- **Execution profile:** un singur PR. Fiecare migrare are pornirea ei, separată de merge.
- **Stop conditions:** oprește-te dacă o schimbare ar bloca conturile de azi ale gym-app, ar șterge date reale de azi sau ar cere aplicarea în producție.
- **Tail ownership:** implementare, verificare locală și revizuire. Push-ul, PR-ul, merge-ul, migrările, DNS-ul și ștergerea ramurilor se fac numai cu acordul organizatorului.

---

## Product Contract

### Summary

Planul restrânge accesul la membri și plăți la conturile numite și adaugă o procedură de copie de siguranță.
Aplică termenele de păstrare pentru înscrieri și emailuri.
Aduce dependențele la versiuni fără vulnerabilități cunoscute și pune la zi catalogul migrărilor.

### Problem Frame

Auditul din 25 decembrie 2026 nu a găsit date expuse public, dar a găsit protecții care țin de o singură setare.
Orice cont din Supabase Auth poate citi și schimba `public.members` și `public.payments`; azi îl oprește doar înregistrarea închisă.
Nu există o copie de siguranță confirmată.
Politica promite ștergerea înscrierilor după 2 ani și a emailurilor după 1 an, iar nimic nu o face.

### Requirements

**Acces**

- R1. Un cont Supabase Auth care nu e numit explicit nu citește și nu schimbă nimic în `public.members` și `public.payments` prin accesul direct la bază.
- R2. Conturile existente la aplicare folosesc gym-app ca înainte.
- R3. Cheia publică nu are niciun privilegiu direct pe `members`, `payments` și `monthly_summary`.

**Păstrarea datelor**

- R4. Înscrierile, copia lor din `registrations_backup`, lista de așteptare și numele din jurnalul adminului se șterg la 2 ani după eveniment.
- R5. Rândurile din `email_log` se șterg la 1 an de la trimitere.
- R6. O ediție fără dată de eveniment cunoscută nu se șterge mai devreme decât promite politica.

**Recuperare**

- R7. Organizatorul poate face, cu o singură comandă, o copie criptată a schemelor `public` și `runlift` și a conturilor Auth la care trimit, fără ca parola bazei sau datele să ajungă în repo.
- R8. Ghidul arată cum se verifică restaurarea și cât se păstrează o copie.

**Dependențe și operare**

- R9. `npm audit` nu raportează vulnerabilități de nivel critic sau înalt în rădăcină și în `bot/`, nici în uneltele de dezvoltare.
- R10. Dependabot propune actualizări pentru toate pachetele npm și pentru acțiunile GitHub.
- R11. `MIGRATIONS.md` spune starea reală a migrărilor verificate live.
- R12. Un ghid spune cum trece DMARC de la observare la carantină.

### Scope Boundaries

Nu se schimbă codul gym-app, funcțiile Edge, textele site-ului sau autentificarea sportivilor.

Considerat și neconstruit:

- Copia de siguranță în GitHub Actions: repo-ul e public, deci artefactele ar expune date personale.
- Mediu de staging: cere un al doilea proiect Supabase. Se reia dacă o migrare strică producția.

#### Deferred to Follow-Up Work

- Verificarea `is_gym_staff()` în gym-app: ecranele lui care folosesc cheia de service ocolesc RLS. Cere o schimbare în repo-ul gym-app.
- Cererile „Anunță-mă” după dezabonare: rândul e și dovada refuzului, deci organizatorul alege între ștergere și textul politicii.
- Schemele vechi de copii din bază: se șterg după confirmarea organizatorului.
- Ștergerea prezențelor și a profilului la 1 an după ieșirea din grup: momentul ieșirii trebuie întâi definit.
- Ștergerea tabelului `launch_notifications_backup_20260718` (8 rânduri): cere confirmarea organizatorului.

---

## Planning Contract

### Key Technical Decisions

- KTD1. Accesul gym-app trece printr-un tabel `public.gym_staff` și o funcție `is_gym_staff()`, pe care o cheamă politicile RLS. Un rol în `app_metadata` ar cere reautentificare și nu s-ar vedea în schemă.
- KTD2. Migrarea trece în `gym_staff` conturile existente numai când creează tabelul. O rulare repetată nu readaugă pe nimeni.
- KTD3. Copia se face local cu `pg_dump` și se criptează cu `openssl` într-un singur flux. Datele necriptate nu ating discul.
- KTD4. O singură funcție SQL aplică R4, R5 și R6. Data evenimentului e cel mai târziu `start` din `event_config`; fără el, ultima înscriere a ediției plus 30 de zile.
- KTD5. Ștergerea zilnică se armează dintr-un fișier separat, după modelul `supabase/sql/supabase-cron-reminder-ARM.sql`. Aplicarea funcției nu șterge nimic.
- KTD6. Versiunile majore se schimbă doar unde nu există reparație compatibilă: `jsdom` și `node-cron`.

### Assumptions

- Cele 4 conturi din Supabase Auth aparțin gym-app. Organizatorul le verifică înainte de aplicare și le scoate pe cele nefolosite.
- Gym-app folosește pe `members` și `payments` și sesiunea utilizatorului, și cheia de service. Botul folosește numai cheia de service, care ocolește RLS.
- Oprirea gym-app, hotărâtă în octombrie 2026, nu s-a făcut: parkgym.fit răspunde încă.
- Primele emailuri ajung la termen în august 2027, primele înscrieri în iulie 2028, deci armarea nu șterge nimic azi.

### Risks

| Risc | Măsură |
|---|---|
| Un cont necesar gym-app rămâne afară | KTD2 păstrează toate conturile de azi; întoarcerea e scrisă în `MIGRATIONS.md` |
| Ștergerea unei înscrieri declanșează promovarea de pe lista de așteptare | Triggerul pornește numai la `UPDATE OF deleted_at`; un test verifică |
| `node-cron` 4 schimbă pornirea programului | Testele botului și pornirea reală pe `/health` |
| `pg_dump` local e mai vechi decât serverul (16 față de 17) | `pg_dump` se oprește singur, iar ghidul spune ce versiune se instalează |

---

## Implementation Units

### U1. Accesul la membri și plăți numai pentru conturile numite

- **Goal:** R1, R2, R3.
- **Files:** `supabase/sql/supabase-migration-gym-staff.sql`, `tests/unit/sql/gymStaff.test.ts`, `tests/unit/sql/db.ts`, `scripts/schema-snapshot-sala.sql`, `MIGRATIONS.md`
- **Approach:** KTD1, KTD2. Politicile vechi se înlocuiesc în aceeași tranzacție. Fixture-ul din `db.ts` simulează închiderea completă de la oprirea gym-app, cerută de `supabase-migration-member-activation.sql`, deci rămâne.
- **Execution note:** testele pornesc de la instantaneul de producție, fără simularea din fixture, ca să dovedească starea de dinainte.
- **Test scenarios:**
  - Înainte de migrare, un cont oarecare citește `members`.
  - După migrare, un cont existent citește, adaugă, schimbă și șterge în ambele tabele.
  - După migrare, un cont nou primește zero rânduri și nu poate insera.
  - `anon` primește „permission denied” pe `members`, `payments` și `monthly_summary`.
  - A doua rulare nu adaugă un cont creat între timp.
  - Un cont nu se poate adăuga singur în `gym_staff`.
- **Verification:** testele SQL trec, iar suita existentă rămâne verde.

### U2. Ștergerea la termen

- **Goal:** R4, R5, R6.
- **Files:** `supabase/sql/supabase-migration-termene-pastrare.sql`, `supabase/sql/supabase-cron-termene-ARM.sql`, `tests/unit/sql/termene.test.ts`, `tests/unit/sql/db.ts`, `MIGRATIONS.md`, `BACKLOG.md`
- **Approach:** KTD4, KTD5. Înscrierile se șterg înaintea copiei, fiindcă triggerul de copie atinge rândul la ștergere. Funcția întoarce numărul de rânduri șterse pe tabel.
- **Test scenarios:**
  - O înscriere cu evenimentul acum 2 ani și o zi dispare din ambele tabele; una cu o zi înainte de termen rămâne.
  - Un rând rămas numai în `registrations_backup` dispare la același termen.
  - Lista de așteptare urmează aceeași regulă.
  - Un email de 1 an și o zi dispare; unul de 364 de zile rămâne.
  - O ediție fără `event_config` se șterge abia la 2 ani și 30 de zile după ultima ei înscriere.
  - Ștergerea nu promovează pe nimeni și nu trimite emailuri.
  - `anon`, `authenticated` și `service_role` nu pot chema funcția.
- **Verification:** testele SQL trec.

### U3. Copia de siguranță

- **Goal:** R7, R8.
- **Files:** `scripts/copie-baza.sh`, `tests/unit/copieBaza.test.ts`, `GHID-COPIE-BAZA.md`, `README.md`
- **Approach:** KTD3. Adresa bazei vine numai din mediu. Destinația din interiorul repo-ului e refuzată.
- **Test scenarios** (cu un `pg_dump` fals în `PATH`):
  - Copia reușită se decriptează la conținutul inițial și are drepturi doar pentru proprietar.
  - Fără adresa bazei sau fără parolă, scriptul se oprește înainte de `pg_dump`.
  - Un `pg_dump` care pică la mijloc nu lasă un fișier care pare bun.
  - O destinație din repo e refuzată.
- **Verification:** testele trec; restaurarea reală o face organizatorul, fiindcă cere parola bazei.

### U4. Dependențe

- **Goal:** R9, R10.
- **Files:** `package.json`, `package-lock.json`, `bot/package.json`, `bot/package-lock.json`, `bot/src/index.ts`, `.github/dependabot.yml`
- **Approach:** KTD6. Actualizările minore Dependabot vin grupate, săptămânal.
- **Test expectation:** none -- comportamentul nu se schimbă; dovada sunt suitele existente, build-ul și pornirea botului construit, cu programatorul pornit.
- **Verification:** `npm audit` în rădăcină și în `bot/`, plus Verification Contract.

### U5. Catalogul migrărilor și ghidul DMARC

- **Goal:** R11, R12.
- **Files:** `MIGRATIONS.md`, `GHID-DOMENIU-EMAIL.md`, `README.md`
- **Approach:** se preia corectura din ramura locală `docs/migrari-stare-reala`, apoi se corectează orice altă stare contrazisă de lista live.
- **Test expectation:** none -- documentație; garda `tests/unit/igiena.test.ts` verifică trimiterile.
- **Verification:** fiecare stare schimbată are o verificare live.

---

## Verification Contract

- `npm run verify` în rădăcină.
- `npm test` și `npm run build` în `bot/`, apoi pornirea lui `dist/` pe `/health` fără chei reale, ca în CI.
- `npm audit` în rădăcină și în `bot/`.
- Revizuirea `ce-code-review` pe diferența față de `origin/main`.

## Definition of Done

- R1–R12 au dovada lor, iar suita completă trece.
- Fiecare migrare nouă are ordine, verificare și întoarcere în `MIGRATIONS.md` și e marcată neaplicată.
- Nu rămâne cod din încercări abandonate.
- Producția e neatinsă, iar pașii care cer acordul organizatorului sunt enumerați în raport.
