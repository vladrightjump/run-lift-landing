---
title: Siguranța botului de Telegram - Plan
type: feat
date: 2026-12-25
topic: bot-siguranta
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Siguranța botului de Telegram - Plan

## Goal Capsule

- **Obiectiv:** datele membrilor nu pot fi citite sau schimbate de cine nu trebuie, botul nu poate fi păcălit să execute de două ori sau în numele altcuiva, iar organizatorii află în câteva minute când Telegram nu mai livrează mesajele botului și în câteva ore când grupul tace după sondaj.
- **Autoritate:** Vlad (organizator, proprietarul repo-ului și al gym-app). Partea B, produsul botului pentru comunitate, nu e în acest plan. La conflict: Product Contract pentru comportament, KTD-urile pentru mecanism.
- **Profil de execuție:** un singur PR pe ramura `feat/bot-siguranta`. Cele două migrări intră în PR neaplicate; aplicarea în producție și pasul din Dashboard (R1) cer acordul lui Vlad, după merge sau înainte, în ordinea din `MIGRATIONS.md`.
- **Opriri:** se oprește și se întreabă dacă o schimbare ar atinge schema `runlift`, textele site-ului sau comportamentul botului pentru membri; sau dacă `npm run verify` nu poate trece fără a slăbi o regulă din `AGENTS.md`.
- **Cine termină:** `ce-work` implementează și verifică local, `ce-code-review` revizuiește; merge-ul și aplicarea migrărilor le face Vlad.
- **Blocaje deschise:** niciunul pentru implementare.

---

## Product Contract

Preservation: restructured, no scope change except R2 — changed: R2 — gym-app e abandonat (confirmat de Vlad pe 25 decembrie 2026), deci accesul autentificat se închide complet în loc să fie restrâns la conturile gym-app.

### Summary

Un pachet de întărire în două părți. Prima închide găurile dovedite: accesul utilizatorilor autentificați la membri și plăți, verificarea webhook-ului, coada de comenzi, erorile brute din jurnal și din mesaje, limita de trafic Telegram. A doua adaugă o alertă când botul tace în ziua cu sondaj și un ghid scurt pentru o cheie scursă. Ce văd membrii în bot nu se schimbă.

### Problem Frame

Botul ține date personale (nume, telefon, email, ID Telegram, prezențe, date de naștere) și scrie în grup în numele organizatorilor. Rulează cu cheia de service pe un proiect Supabase împărțit cu gym-app, deci ajunge la tot proiectul.

O analiză din 25 decembrie 2026 a găsit că politicile gym-app „Authenticated read/write members” și „Authenticated read/write payments” (`using (true)`) lasă orice utilizator autentificat să citească și să schimbe toți membrii și toate plățile. Riscul real depinde de faptul dacă proiectul mai acceptă înregistrări: azi sunt 4 conturi, toate cu email, ultimul din 11 octombrie 2026.

Tot atunci s-au găsit câteva locuri unde botul fie acceptă mai mult decât trebuie, fie eșuează fără să spună. Secretul webhook-ului e comparat cu `!==`. O comandă din coadă se poate executa de două ori dacă procesul cade între trimitere și salvarea stării. O eroare la citirea cozii trece fără urmă. Erori brute ajung în jurnal și în mesajele private ale organizatorilor. Pe 24-25 decembrie botul n-a primit niciun mesaj timp de peste 30 de ore. A fost liniștea normală, dar nimic n-ar fi deosebit-o de o defecțiune.

### Key Decisions

- **Direcția: închidem găurile găsite, plus alerta de liniște și ghidul de chei.** Fiecare cerință are o constatare în spate; cheile minime pentru bot rămân pas următor. (session-settled: user-approved — chosen over „cheile minime pentru bot” și „doar detectare și recuperare”: acoperă riscurile dovedite fără o rescriere.) Governs R1-R12.
- **Gym-app e abandonat, deci accesul lui autentificat se închide complet.** E starea finală pe care repo-ul o aștepta oricum la oprirea gym-app (U11 din planul botului și prezențelor) și deblochează activarea conturilor de membri. (session-settled: user-directed — chosen over „restrângere la cele 4 conturi gym-app, în repo-ul gym-app”: gym-app nu mai e folosit.) Governs R2.
- **Organizatorii primesc o explicație scurtă și un cod, nu textul erorii.** Detaliul rămâne în jurnalul structurat; se pierde puțin context direct în Telegram. Governs R8.
- **Ignorarea mesajelor repetate protejează comenzile, nu voturile.** Voturile se pot deja relua fără efect. Governs R5.

### Requirements

**Datele membrilor și plățile**

- R1. Niciun cont nou nu poate deveni utilizator autentificat în proiectul Supabase fără acțiunea unui organizator.
- R2. Rolurile autentificat și anonim nu mai pot citi sau schimba `members` și `payments` în niciun fel.
- R3. O verificare automată pică dacă un tabel din `public` folosit de bot are o politică deschisă oricărui utilizator autentificat sau anonim.

**Webhook-ul**

- R4. Webhook-ul verifică secretul în timp constant și înainte să citească corpul cererii, cu o limită explicită de mărime.
- R5. O comandă de organizator primită de două ori de la Telegram se execută o singură dată, inclusiv după o repornire a botului.

**Coada de comenzi**

- R6. O comandă din coadă se execută cel mult o dată, chiar dacă botul cade între trimitere și salvarea stării.
- R7. O eroare la citirea cozii apare în jurnal, iar dacă se repetă, organizatorii primesc o alertă.

**Erori și jurnal**

- R8. Nicio eroare brută nu ajunge în jurnal sau într-un mesaj Telegram. Organizatorii primesc o explicație scurtă și un cod care se regăsește în jurnal.
- R9. Când Telegram cere încetinire, botul așteaptă cât cere Telegram și reîncearcă de un număr limitat de ori. Regula stă într-un singur loc pentru toate apelurile.

**Detectare**

- R10. Dacă după trimiterea sondajului botul nu primește niciun mesaj de la Telegram un timp mai lung decât e normal, organizatorii primesc o alertă.
- R11. Alerta din R10 nu se repetă pentru aceeași zi.

**Recuperare**

- R12. Există un ghid de o pagină pentru o cheie scursă: tokenul botului, secretul webhook-ului, cheia de service Supabase și tokenul de monitorizare. Arată ordinea rotirii, unde se schimbă fiecare și cum se verifică după.

### Acceptance Examples

- AE1. **Covers R5.** **Given** un organizator apasă „Confirmă” pe o acțiune, **when** Telegram retrimite același mesaj după ce botul a repornit, **then** acțiunea nu se repetă, iar organizatorul nu primește un al doilea rezultat.
- AE2. **Covers R6.** **Given** o comandă de anunț în grup a fost trimisă, **when** procesul cade înainte să salveze starea, **then** la următorul minut anunțul nu pleacă a doua oară, iar după cel mult 5 minute comanda apare ca neconfirmată pentru organizatori.
- AE3. **Covers R10, R11.** **Given** sondajul a plecat luni la 11:40, **when** în următoarele 3 ore nu vine niciun vot și niciun alt mesaj, **then** organizatorii primesc o singură alertă pentru acel sondaj. **When** vin voturi normal, **then** nu primesc nimic.
- AE4. **Covers R8.** **Given** o comandă de organizator eșuează din cauza bazei de date, **when** organizatorul primește răspunsul, **then** vede „Nu s-a putut face acum” și un cod, nu mesajul tehnic, iar codul se găsește în jurnal.
- AE5. **Covers R4.** **Given** o cerere fără secret sau cu un corp foarte mare, **when** ajunge la webhook, **then** e respinsă fără să fie citită sau procesată.

### Success Criteria

- După aplicarea migrării, un utilizator autentificat oarecare nu poate citi niciun rând din `members` sau `payments`. Se verifică în producție cu `has_table_privilege`, fără date expuse.
- Testele botului acoperă secretul webhook-ului (azi nu există niciun test pentru el), mesajele repetate și coada după o cădere.

### Scope Boundaries

**Amânate**

- Cheile minime pentru bot: o identitate proprie în locul cheii de service.
- Oprirea de urgență completă. Comutatorul `bot_config.enabled` există, dar nu oprește coada de comenzi, mesajele de probă și răspunsurile la webhook.
- Ștergerea la termen a datelor botului (membri ieșiți, prezențe vechi, `telegram_unmatched`). E deja deschisă în `BACKLOG.md`.
- Contractele de prelucrare cu Railway (`BACKLOG.md`).
- Oprirea restului gym-app (proiectul Vercel, celelalte tabele din `public`) în afara celor două tabele din R2.

**În afara acestui plan**

- Limitarea pe IP la webhook. Secretul verificat corect ajunge, iar IP-ul real nu e disponibil pe Railway fără configurare.
- Partea B: funcții noi pentru membri și organizatori.
- Datele de sănătate. Botul nu le atinge azi și nu va începe să le atingă.
- Revocarea drepturilor `anon`/`authenticated` pe `bot_actions` și pe celelalte tabele ale botului. RLS fără politici le închide deja; R3 păzește să rămână așa. Ar deveni necesar doar dacă cineva adaugă o politică, iar R3 ar prinde asta.
- O alertă din interiorul botului când procesul însuși e oprit. Acest caz îl acoperă monitorizarea externă existentă (`/monitoring/status` cu Better Stack, în `bot/README.md`).
- Reluarea automată a unei comenzi neconfirmate. Un anunț dublat în grup e mai rău decât unul lipsă; organizatorul decide.

### Dependencies / Assumptions

- Gym-app nu mai scrie în `members` și `payments` prin rolul autentificat. Dacă o face totuși, după migrare va primi erori de permisiune, nu date greșite.
- Botul rulează într-o singură replică pe Railway. R5 și R6 țin oricum, pentru că preluarea se face în baza de date.
- Ziua cu sondaj și ora la care pleacă vin din setările botului, nu din cod.

### Sources / Research

- Webhook și tic: `bot/src/index.ts` (ruta webhook, verificarea săptămânală, trimiterea sondajului).
- Rutare și erori pentru organizatori: `bot/src/webhook.ts` (`organizerSafely`, la ~597 din 600 de linii de cod permise).
- Coada: `bot/src/jobs/process-commands.ts`; coloanele `public.bot_actions` în `supabase/schema/sala.sql`.
- Tipare de preluare de copiat: `public.trial_claim_messages` în `supabase/sql/supabase-migration-sala-probe.sql` (lease, `skip locked`, „ambiguous” după expirare); `public.bot_announcements` în `supabase/sql/supabase-migration-bot-anunturi.sql` (cheie inserată, `23505` = deja luată).
- Comparare în timp constant: `bot/src/lib/monitor-status.ts` (sha256 pe ambele părți, apoi `timingSafeEqual`), testată cu express pe `listen(0)` în `bot/test/monitor-status.test.ts`.
- Jurnalul cu listă de câmpuri: `bot/src/lib/log.ts`; test model `bot/test/log.test.ts`.
- Testul de drepturi de imitat: `tests/unit/sql/drepturi.test.ts` (interogarea pe `pg_policies`, azi doar pentru `runlift`).
- Fixture-ul SQL: `tests/unit/sql/db.ts` (simulează azi revocarea pe `members`/`payments` și spune că migrarea Run + Lift n-ar trebui s-o facă; se schimbă prin R2).
- Paza din `supabase/sql/supabase-migration-member-activation.sql`, care cere ca `anon`/`authenticated` să nu aibă niciun drept pe cele două tabele.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Ruta webhook devine o fabrică testabilă, separată de pornirea serverului.** Verifică antetul cu sha256 + `timingSafeEqual` (tiparul din `monitor-status.ts`), apoi aplică `express.json` cu limită explicită de 256 KB. Ordinea respectă R4; 256 KB lasă loc oricărui update Telegram fără să schimbe ce trece azi. Mutarea scoate ruta din `index.ts`, care pornește serverul la import și nu se poate testa.
- KTD2. **Mesajele repetate se recunosc după `update_id`, într-un tabel nou cu cheie inserată.** Tiparul `bot_announcements`: inserarea reușește = prima dată; `23505` = deja văzut, iar botul nu face nimic. Preluarea se face o singură dată pe update, doar când expeditorul e organizator (Governs R5 prin Key Decision). Un text privat trece prin `organizerSafely` de până la trei ori în același update (donații, control membri, comenzi), deci `webhook.ts` creează un mâner de preluare per update, iar fiecare apel al aceluiași update refolosește rezultatul primului. Tabelul are RLS activ și drepturi doar pentru `service_role`; ștergerea rândurilor vechi intră în punctul de ștergere la termen din `BACKLOG.md`. Tabelul lipsă înseamnă comportamentul de azi.
- KTD3. **Coada primește un marcaj de preluare, nu o stare nouă.** O funcție SQL preia rândurile `pending` nepreluate cu `for update skip locked` și le scrie ora preluării. Finalizarea scrie `done`/`failed` doar pe un rând preluat. Un rând preluat de peste 5 minute și încă `pending` devine `failed` cu rezultatul „neconfirmat”, fără reluare, și declanșează alerta existentă. Stările rămân `pending|done|failed`, deci adminul, deduplicarea din `admin_sala_comanda` și `queue_telegram_kick`, și închiderea din `inactivity_*` nu se schimbă. Funcțiile sunt `security definer set search_path=''`, cu `revoke all ... from public, anon, authenticated` și `grant execute ... to service_role`, ca în `supabase-migration-sala-probe.sql`. Funcția lipsă înseamnă citirea de azi.
- KTD4. **Eroarea primește un cod scurt, aleator, care e un câmp nou în jurnalul cu listă.** Același cod apare în mesajul către organizator. Alertele despre webhook spun categoria problemei (URL greșit, coadă la Telegram, eroare de livrare recentă) fără textul `last_error_message`.
- KTD5. **Limita de trafic se tratează în `call()` din `lib/telegram.ts`, iar botul nu retrimite niciodată mai devreme decât `retry_after`.** Când așteptarea încape în 10 secunde și în termenul apelantului, `call()` așteaptă și reîncearcă de cel mult 2 ori, cu un timeout nou de 10 s pentru fiecare încercare. Altfel întoarce imediat răspunsul 429, iar apelantul reîncearcă mai târziu (tic-ul următor, coada), ca azi în `event-post.ts`, `lib/membership.ts` și `jobs/trial-messages.ts`. Așa R9 ține și pe calea votului, care are un termen scurt.
- KTD6. **Detectarea are două semnale: starea webhook-ului la Telegram, des, și liniștea după sondaj.** La fiecare 10 minute, tic-ul cheamă `getWebhookInfo` și alertează (o dată pe zi) dacă URL-ul diferă de cel așteptat sau dacă există o eroare de livrare mai nouă de 15 minute cu update-uri în așteptare. Logica e cea a verificării săptămânale de azi, scoasă într-o funcție comună. Liniștea: dacă în 3 ore de la trimiterea sondajului nu vine niciun update, alertă o dată pentru acel sondaj. Ora trimiterii vine din înregistrarea durabilă (`poll_message_id` pe antrenamentul vizat, ca în `monitor-status.ts`) și din `poll_time`, deci supraviețuiește unei reporniri; ora ultimului update stă în memorie și e momentul pornirii după o repornire. Pragul de 3 ore vine din istoricul webhook-ului: cu sondajul la 11:40 (setarea live), în 21 și 23 decembrie au venit zeci de update-uri în primele 3 ore.
- KTD7. **R2 e o migrare neaplicată care înlocuiește simularea din fixture.** Șterge cele patru politici și revocă tot de la `anon` și `authenticated` pe `members` și `payments`. `tests/unit/sql/db.ts` încarcă migrarea în locul blocului care o simulează, iar comentariul care o interzicea se rescrie. Datele din `payments` nu se ating.
- KTD8. **R3 verifică toate tabelele încărcate în fixture, adică tabelele botului.** Fiecare trebuie să aibă RLS activ și nicio politică pentru `anon`, `authenticated` sau `public`. Instantaneul `sala.sql` conține doar tabelele alese de `scripts/schema-snapshot-sala.sql`, deci restul schemei `public` se verifică în producție cu o interogare citire-doar, trecută în pașii de verificare din `MIGRATIONS.md`; orice tabel găsit acolo se raportează lui Vlad, nu se repară în acest PR.
- KTD10. **R1 e o oprire temporară.** Contul de membru se creează singur prin cod pe email (`shouldCreateUser: true` în `src/shared/lib/member.ts`), deci activarea conturilor cere înregistrările pornite. Le repornește un organizator, după ce migrarea gym-app e aplicată și interogarea din KTD8 nu găsește nimic deschis în `public`. Governs R1.
- KTD9. **`organizerSafely` și ajutoarele lui se mută din `webhook.ts` într-un fișier propriu, într-un commit doar de mutare.** `webhook.ts` e la limita de 600 de linii de cod. `AGENTS.md` cere ca mutarea și schimbarea logicii să stea în commituri diferite.

### High-Level Technical Design

Coada după KTD3, ca stări ale unui rând din `bot_actions`:

```mermaid
stateDiagram-v2
  [*] --> pending: adminul inserează (fără oră de preluare)
  pending --> pending: botul preia (scrie ora de preluare)
  pending --> done: trimis și salvat
  pending --> failed: eșec raportat
  pending --> failed: preluat de peste 5 minute, rezultat „neconfirmat”, alertă, fără reluare
```

Calea unui update de organizator după KTD1, KTD2 și KTD4:

```mermaid
flowchart TB
  A[POST /telegram/webhook] --> B{secret corect, timp constant}
  B -->|nu| X[401, corpul necitit]
  B -->|da| C[citește JSON, limită 256 KB]
  C --> D[ora ultimului update = acum]
  D --> E{organizator?}
  E -->|nu| V[calea de azi: vot, membru]
  E -->|da| F{update_id deja văzut?}
  F -->|da| G[nimic]
  F -->|nu| H[execută]
  H -->|eroare| I[jurnal cu cod + mesaj scurt cu același cod]
```

### Assumptions

- Telegram trimite `update_id` pe fiecare update; dacă lipsește, calea de organizator merge ca azi, fără preluare.
- `retry_after` vine în `parameters.retry_after` al răspunsului Telegram.

### Deferred to Implementation

- Numele exacte ale tabelului, coloanei și funcțiilor SQL noi, în stilul migrărilor `sala-*`.
- Lungimea codului de eroare (6-8 caractere) și alfabetul lui.
- Forma mânerului de preluare per update din KTD2 (obiect transmis sau închidere).

---

## Implementation Units

### U1. Ruta webhook: secret în timp constant și limită explicită

**Goal:** webhook-ul respinge cererile fără secret valid înainte să le citească și limitează mărimea corpului.

**Requirements:** R4; AE5.

**Dependencies:** niciuna.

**Files:**
- `bot/src/webhook-route.ts` (nou)
- `bot/src/index.ts`
- `bot/test/webhook-route.test.ts` (nou)

**Approach:**
1. Fabrica primește secretul, funcția care tratează update-ul și un callback pentru „update primit” (folosit de U7). Comportamentul 200/401/500 de azi rămâne.
2. `index.ts` montează fabrica în locul rutei inline.

**Patterns to follow:** `monitorStatusRoute` din `bot/src/lib/monitor-status.ts` și testul lui pe express real.

**Test scenarios:**
- Covers AE5. Cerere fără antet → 401, tratarea nu e chemată.
- Antet greșit, de aceeași lungime și de altă lungime → 401.
- Covers AE5. Antet corect și corp peste 256 KB → 413, tratarea nu e chemată.
- Antet greșit și corp mare → 401, nu 413 (secretul se verifică primul).
- Antet corect, tratarea întoarce `true` → 200, iar callback-ul de update primit e chemat.
- Antet corect, tratarea întoarce `false` → 500, ca Telegram să retrimită.
- Secret neconfigurat în mediu → orice cerere primește 401.

Testul pe express real prinde ordinea middleware-urilor și codurile HTTP. Nu prinde comportamentul real al Telegram la retrimitere.

**Verification:** testele trec; `index.ts` nu mai conține comparația cu `!==`.

### U2. Mutarea căii de organizator din `webhook.ts`

**Goal:** loc sub limita de linii pentru U3 și U4, fără nicio schimbare de comportament.

**Requirements:** sprijină R5, R8 (KTD9).

**Dependencies:** niciuna.

**Files:**
- `bot/src/organizer-safely.ts` (nou)
- `bot/src/webhook.ts`

**Approach:** mută `organizerSafely`, `voteFailureAlert` și ajutoarele lor folosite doar de ele. Doar mutare și importuri.

**Test expectation:** none -- mutare pură; testele existente ale webhook-ului (`vote-webhook.test.ts`, `membership-webhook.test.ts`, `control.test.ts`) trebuie să treacă neschimbate.

**Verification:** testele botului trec, iar linterul nu mai semnalează `webhook.ts` aproape de limită.

### U3. Coduri de eroare în locul textului brut

**Goal:** niciun text de eroare brut în jurnal sau în Telegram; organizatorul primește un cod pe care îl găsește în jurnal.

**Requirements:** R8; AE4; KTD4.

**Dependencies:** U2.

**Files:**
- `bot/src/lib/log.ts`
- `bot/src/organizer-safely.ts`
- `bot/src/index.ts`
- `bot/src/jobs/process-commands.ts`
- `bot/src/jobs/day-ops.ts`
- `bot/src/control.ts`
- `bot/src/jobs/stale-polls.ts`
- `bot/test/log.test.ts`
- `bot/test/organizer-safely.test.ts` (nou)

**Approach:**
1. `log.ts` primește câmpul `ref` în lista permisă și un ajutor care generează codul și raportează eșecul cu el.
2. `organizerSafely` trimite „Nu s-a putut face acum (cod X). Încearcă din nou.”
3. Locurile cu `console.error(..., err)`, `${err}` în `alertAdmins`, `String(error)` și `failures.join` către organizator trec pe `botFailure`/cod. Lista completă e în dosarul de cercetare (secțiunea „Raw-error sites”).
4. Rezultatul salvat în `bot_actions.result` poate păstra descrierea Telegram (e afișat în admin, nu în jurnal); alerta și jurnalul folosesc categoria și codul.

**Patterns to follow:** `botFailure`/`errorFields` din `log.ts`.

**Test scenarios:**
- Covers AE4. O lucrare de organizator care aruncă o eroare cu text sensibil → mesajul trimis conține „cod” și nu conține textul erorii.
- Același caz → linia de jurnal conține același cod în câmpul `ref` și nu conține textul erorii.
- Două erori succesive → coduri diferite.
- `botEvent` cu un câmp nepermis → câmpul nu apare în linie (garda existentă rămâne).
- Rezumatul zilei cu eșecuri → mesajul către organizator nu conține textul excepțiilor.

**Verification:** o căutare în `bot/src` nu mai găsește `String(err)` trimis în Telegram sau `console.error` cu obiectul de eroare.

### U4. O comandă de organizator, o singură dată

**Goal:** un update de organizator retrimis de Telegram nu se execută a doua oară, nici după repornire.

**Requirements:** R5; AE1; KTD2.

**Dependencies:** U2, U3.

**Files:**
- `supabase/sql/supabase-migration-bot-siguranta.sql` (nou: antet, `begin`/`commit`, partea pentru update-uri)
- `bot/src/organizer-safely.ts`
- `bot/src/webhook.ts` (creează mânerul de preluare per update și îl transmite fiecărui apel de organizator)
- `bot/test/organizer-safely.test.ts`
- `tests/unit/sql/db.ts` (migrarea în `MIGRARI_NEAPLICATE`, tabelul în lista de golire)
- `tests/unit/sql/bot-siguranta.test.ts` (nou)

**Approach:**
1. Migrarea: tabel cu `update_id` ca cheie, RLS activ, `revoke all` de la `public`, `anon`, `authenticated`, drepturi doar pentru `service_role`.
2. Pe un update de la un organizator, primul apel `organizerSafely` face preluarea (KTD2); apelurile următoare din același update refolosesc rezultatul. Dacă update-ul e deja văzut, toate ies fără mesaj. Dacă tabelul sau `update_id` lipsește, merge ca azi.

**Patterns to follow:** `claim` din `bot/src/stats-features.ts` (`23505`, tabel lipsă tolerat).

**Test scenarios:**
- Covers AE1. Același `update_id` de două ori → lucrarea rulează o dată, iar organizatorul primește un singur răspuns.
- Un text privat de organizator care nu e despre donații (trece prin trei apeluri `organizerSafely`) → comanda lui rulează la prima livrare.
- Același text livrat a doua oară → niciunul dintre cele trei apeluri nu mai rulează.
- Un text privat de la un membru → nicio preluare, fluxul de membru ca azi.
- Două `update_id` diferite → ambele rulează.
- Tabelul lipsă (eroare `42P01`/`PGRST205`) → lucrarea rulează, fără eroare.
- `update_id` lipsă → lucrarea rulează.
- Preluarea eșuează din alt motiv (rețea) → lucrarea nu rulează, iar organizatorul primește mesajul cu cod.
- SQL: `anon` și `authenticated` nu pot citi sau insera în tabelul nou; `service_role` poate.

Testul botului cu `fetch` simulat prinde decizia de rulare. Nu prinde concurența reală din Postgres, pe care o acoperă cheia primară.

**Verification:** testele trec; migrarea se poate rula de două ori fără eroare.

### U5. Coada: cel mult o dată și erori vizibile

**Goal:** o comandă nu se execută de două ori după o cădere, iar citirea eșuată a cozii se vede.

**Requirements:** R6, R7; AE2; KTD3.

**Dependencies:** U3, U4.

**Files:**
- `supabase/sql/supabase-migration-bot-siguranta.sql` (partea pentru coadă, adăugată la fișierul din U4)
- `bot/src/jobs/process-commands.ts`
- `bot/test/process-commands.test.ts` (nou sau extins, după ce există)
- `tests/unit/sql/bot-siguranta.test.ts`

**Approach:**
1. Migrarea: coloana pentru ora preluării pe `bot_actions`, funcția de preluare (expiră întâi preluările vechi în `failed` „neconfirmat”, apoi preia cu `skip locked`) și funcția de finalizare care scrie doar pe un rând preluat.
2. Botul preia prin funcție. Dacă funcția lipsește, revine la citirea de azi.
3. O eroare la preluare sau citire se raportează cu `botFailure`. După 3 eșecuri consecutive, `alertAdmins` o dată, până la prima reușită.
4. Rândurile expirate în „neconfirmat” trec prin alerta existentă de comandă eșuată.

**Patterns to follow:** `trial_claim_messages` și `trial_complete_message` din `supabase-migration-sala-probe.sql`; partea de bot în `bot/src/jobs/trial-messages.ts`.

**Test scenarios:**
- Covers AE2. SQL: un rând preluat acum 6 minute și încă `pending` → la următoarea preluare devine `failed` cu rezultatul „neconfirmat” și nu e preluat din nou.
- SQL: două preluări simultane → fiecare rând e luat o singură dată.
- SQL: finalizarea pe un rând nepreluat nu schimbă nimic.
- SQL: deduplicarea din `admin_sala_comanda` încă vede un rând preluat ca `pending`.
- SQL: `anon` și `authenticated` nu pot executa funcțiile de preluare și finalizare; `service_role` poate.
- Bot: preluarea întoarce rânduri → fiecare e executat și finalizat.
- Bot: funcția de preluare lipsă → citirea de azi, comenzile rulează.
- Bot: 3 erori de citire consecutive → o singură alertă; a 4-a eroare nu mai alertează; după o reușită, alerta se poate repeta.
- Bot: o eroare de citire → linie de jurnal, fără text brut.

**Verification:** testele trec; închiderea din `inactivity_*` și ecranele de admin nu au nevoie de schimbări.

### U6. Limita de trafic Telegram, într-un singur loc

**Goal:** botul așteaptă cât cere Telegram și reîncearcă de puține ori, pentru toate apelurile.

**Requirements:** R9; KTD5.

**Dependencies:** niciuna.

**Files:**
- `bot/src/lib/telegram.ts`
- `bot/test/telegram.test.ts` (nou sau extins)

**Approach:** `TelegramResponse` primește `parameters.retry_after`. `call()` tratează 429 conform KTD5; așteptarea se poate injecta în test.

**Test scenarios:**
- 429 cu `retry_after: 1`, apoi succes → întoarce succesul, după o așteptare de 1 s.
- 429 cu `retry_after: 10` și timeout-ul implicit → reîncercarea pleacă cu un timeout nou, iar succesul ei e întors.
- 429 de trei ori → întoarce 429 după 2 reîncercări.
- 429 cu `retry_after: 30` → întoarce 429 fără să retrimită, ca apelantul să reîncerce mai târziu.
- 429 cu `retry_after: 5`, iar semnalul apelantului expiră în 2 s → întoarce 429 fără așteptare.
- 400 → întoarce imediat, fără reîncercare.
- Răspuns invalid → aruncă `SyntaxError` ca azi.

**Verification:** testele existente pentru `event-post`, `membership` și `trial-messages` trec neschimbate.

### U7. Alertele de livrare și de liniște

**Goal:** organizatorii află repede când Telegram nu mai livrează mesajele și când grupul tace după sondaj.

**Requirements:** R10, R11; AE3; KTD6.

**Dependencies:** U1, U3.

**Files:**
- `bot/src/lib/silence-alert.ts` (nou, logică pură pentru liniște)
- `bot/src/lib/webhook-health.ts` (nou: verificarea stării webhook-ului, scoasă din `index.ts`)
- `bot/src/index.ts`
- `bot/test/silence-alert.test.ts` (nou)
- `bot/test/webhook-health.test.ts` (nou)

**Approach:**
1. Verificarea săptămânală din `index.ts` devine o funcție comună care întoarce problemele găsite (URL, coadă, eroare de livrare recentă). Tic-ul o cheamă la 10 minute, cu gardă „o dată pe zi”; verificarea de luni rămâne.
2. Funcția pură de liniște primește ora ultimului update, ora trimiterii ultimului sondaj (sau lipsă) și sondajul deja alertat, și întoarce „alertează” sau „nu”.
3. `index.ts` ține ora ultimului update (din callback-ul din U1). Ora sondajului vine din `poll_message_id` pe antrenamentul vizat și din `poll_time`, nu din memorie.

**Patterns to follow:** verificarea săptămânală și `inactivityAlertedOn` din `bot/src/index.ts`; citirea sondajului în `bot/src/lib/monitor-status.ts`.

**Test scenarios:**
- Covers AE3. Sondaj la 11:40, niciun update, ora 14:41 → alertează.
- Covers AE3. Același caz, a doua verificare la 15:00 → nu mai alertează (același sondaj).
- Sondaj la 11:40, update la 12:30 → nu alertează.
- Niciun sondaj trimis → nu alertează, oricât ar fi tăcut.
- Sondaj la 20:00 (setarea implicită), niciun update, ora 23:01 → alertează.
- Repornire la 13:00 după un sondaj la 11:40, niciun update, ora 16:01 → alertează (ora sondajului vine din înregistrarea durabilă).
- Sondaj nou → poate alerta din nou.
- Webhook: eroare de livrare acum 5 minute, update-uri în așteptare → o alertă cu categoria, fără textul erorii.
- Webhook: eroare de acum 2 ore → nicio alertă de la verificarea la 10 minute.
- Webhook: URL diferit de cel așteptat → alertă.
- Webhook: a doua problemă în aceeași zi → nicio alertă nouă.

**Verification:** testele trec; ambele alerte folosesc `alertAdmins`.

### U8. Migrările: accesul gym-app închis și verificarea drepturilor

**Goal:** accesul autentificat pe `members` și `payments` se închide (neaplicat), iar un test păzește tabelele din `public`.

**Requirements:** R2, R3; KTD7, KTD8.

**Dependencies:** niciuna.

**Files:**
- `supabase/sql/supabase-migration-gym-app-acces-inchis.sql` (nou)
- `tests/unit/sql/db.ts`
- `tests/unit/sql/drepturi.test.ts`

**Approach:**
1. Migrarea gym-app: `drop policy if exists` pe cele patru politici și `revoke all` de la `anon` și `authenticated` pe cele două tabele. Antet în română: ce face, de ce (gym-app abandonat), ordinea (înregistrările oprite întâi, R1), întoarcerea.
2. `db.ts`: blocul care simulează revocarea dispare; migrarea intră în `MIGRARI_NEAPLICATE` înaintea `member-activation`, ca paza ei să treacă.
3. `drepturi.test.ts`: test nou pe tabelele din `public` încărcate în fixture, după KTD8, în stilul interogării pe `pg_policies` existente.

**Test scenarios:**
- După migrare, `has_table_privilege('authenticated','public.members','select')` și echivalentele pentru `payments`, insert, update, delete → `false`.
- După migrare, nu mai există politici pe `members` și `payments`.
- Migrarea rulată de două ori → fără eroare.
- R3: niciun tabel din `public` încărcat în fixture cu RLS dezactivat sau cu o politică pentru `anon`/`authenticated`/`public`.
- R3 pică dacă un test adaugă temporar o politică `to authenticated using (true)` pe `bot_actions` (verifică că testul chiar prinde).
- Migrarea `member-activation` se încarcă fără eroare după migrarea gym-app.

Testul PGlite prinde drepturile și politicile din fișiere. Nu prinde starea reală din producție, pe care o verifică pașii din `MIGRATIONS.md`.

**Verification:** `npm run verify` trece cu migrările încărcate.

### U9. Ghidul pentru chei scurse și documentația migrărilor

**Goal:** un operator știe ce face când o cheie scapă, și cum aplică migrările în siguranță.

**Requirements:** R12, R1.

**Dependencies:** U3, U4, U5, U7, U8.

**Files:**
- `CHEI-SCURSE.md` (nou, ghid de operator în rădăcină)
- `README.md` (lista ghidurilor)
- `bot/README.md` (secțiunea „La incident”: codurile de eroare, alerta de liniște, link spre ghid)
- `MIGRATIONS.md` (două intrări NEAPLICATĂ)
- `BACKLOG.md` (amânările din Scope Boundaries)
- `docs/plans/2026-12-25-1503-feat-bot-siguranta-plan.md` (șters la finalul PR-ului)

**Approach:**
1. `CHEI-SCURSE.md`: pentru fiecare cheie (token bot, secret webhook, cheie de service Supabase, token de monitorizare) unde se schimbă, ordinea și verificarea după. Secțiunea cheii de service numește toți consumatorii: botul pe Railway, funcțiile Edge (cheia injectată), secretul `RUNLIFT_SERVICE_KEY` al `send-email` și gym-app pe Vercel. Spune și dacă proiectul folosește chei `sb_secret` noi sau secretul JWT vechi, cu efectele fiecărei rotiri. Include pasul R1 și condiția de repornire din KTD10. Fără valori.
2. `MIGRATIONS.md`: o intrare pentru fiecare migrare, cu **Ordinea**, **Verificare după aplicare** și **Întoarcere**. Ordinea gym-app: R1 întâi, apoi migrarea; verificarea include interogarea citire-doar din KTD8 pe toată schema `public`. Ordinea bot-siguranta: oricând; botul o tolerează lipsă.
3. Amânările trec în `BACKLOG.md`; planul se șterge, iar orice mențiune a lui primește „(în istoricul git)”.

**Test expectation:** none -- documentație; `tests/unit/igiena.test.ts` păzește trimiterile la planul șters.

**Verification:** `npm run verify` trece, inclusiv testul de igienă.

---

## Verification Contract

| Ce | Comandă | Când |
|---|---|---|
| Testele botului | `npm test` în `bot/` | după U1-U7 |
| Build-ul botului | `npm run build` în `bot/` | după U1-U7 |
| Testele SQL și restul site-ului | `npm run test` (vitest) în rădăcină | după U4, U5, U8 |
| Tot ce cere `AGENTS.md` înainte de PR | `npm run verify` în rădăcină (lint cu limita de 600 de linii în `bot/`, deadcode pentru site și bot, typecheck, vitest cu acoperire, build, e2e) | la final |

Nicio verificare nu scrie în producție. Migrările nu se aplică.

---

## Definition of Done

- R1-R12 sunt acoperite de unitățile de mai sus; R1 și aplicarea migrărilor sunt pași de operator documentați, neexecutați.
- Fiecare unitate are testele ei trecute, iar `npm run verify` trece.
- `webhook.ts` și celelalte fișiere din `bot/` rămân sub limita de 600 de linii de cod.
- Nu rămâne cod mort sau cod din încercări abandonate; `npm run deadcode` trece.
- Mutarea din U2 e un commit separat de schimbările de logică.
- Planul e șters în PR, amânările sunt în `BACKLOG.md`, iar `MIGRATIONS.md` are ambele migrări marcate NEAPLICATĂ.
- `ce-code-review` a rulat pe diff, iar constatările acceptate sunt rezolvate.
