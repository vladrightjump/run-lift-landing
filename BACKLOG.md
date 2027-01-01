# BACKLOG — de făcut (Run + Lift)

Lucruri deschise care NU țin de infrastructura curentă. Consolidat din audit-urile din iulie
(funcțional/UX + securitate) și din refactor-ul SSOT. Prioritizat aproximativ după ROI/efort.

Ultima actualizare: 1 ianuarie 2027.

## Securitate / legal (înainte de creștere)
- [x] **Politică de confidențialitate** — pe site la `/confidentialitate`, cu link din subsoluri și din
      acordul pentru ceas. Textul stă în `src/features/confidentialitate`.
- [ ] **Ștergerea la termen, armarea** — funcția e scrisă (`supabase-migration-termene-pastrare.sql`), dar
      nu șterge nimic până la aplicare și armare (vezi `MIGRATIONS.md`). Primele emailuri ating termenul
      în august 2027, primele înscrieri în iulie 2028. La armare, politica trebuie să spună și că din
      dezabonare rămâne o amprentă a adresei.
- [ ] **Prezențele și profilul din grup, la 1 an după ieșire** — politica o promite, dar nimic nu ține
      minte când a ieșit cineva din grup.
- [ ] **Cererile „Anunță-mă” după dezabonare** — politica spune „până te dezabonezi”, dar rândul e și
      dovada că omul nu mai vrea emailuri. De ales: ștergem rândul sau schimbăm textul politicii.
- [ ] **Copiile vechi din bază** — `runlift_vechi_copie_20261130`, `sala_copie_20261003`,
      `launch_notifications_backup_20260718` și `member_access_backup_20261219`
      țin date personale în afara ștergerii la termen. De șters după confirmarea organizatorului.
- [ ] **gym-app verifică doar dacă ești logat** — ecranele și acțiunile lui care folosesc cheia de service
      ocolesc `gym_staff`. gym-app nu mai e folosit și e oprit din 25 decembrie 2026, deci verificarea nu mai
      trebuie. Rămâne din U11: închiderea accesului direct la `members` și `payments` și revocarea cheii vechi.
- [ ] **Contracte de prelucrare** — Railway și ImprovMX cer semnătura operatorului; planul Hobby de la
      Vercel nu include unul.
- [ ] **Link spre politică lângă formulare** — textul bifelor nu o amintește.
- [ ] **Pagină `/regulament`** — checkbox-ul de acord trimite la un regulament care nu există scris.
- [x] **Turnstile (captcha invizibil)** pe formularele de înscriere + „Anunță-mă" — făcut.
      Nu era suficient widgetul: insert-ul direct din browser a fost închis (RLS) și mutat în
      funcția Edge `submit-form`, care verifică token-ul la Cloudflare. Vezi **`ANTI-BOT.md`**.
- [x] **`npm audit`** periodic — Dependabot propune actualizările săptămânal (`.github/dependabot.yml`).
- [ ] **Botul cu cheile lui** — azi botul folosește cheia de service, care ajunge la tot proiectul
      Supabase. O identitate proprie, cu acces doar la tabelele și funcțiile botului, micșorează ce
      se pierde dacă scapă cheia. Mai simplu după oprirea completă a gym-app.
- [ ] **Oprire de urgență completă** — comutatorul din admin oprește sondajele și anunțurile, dar nu
      coada de comenzi, mesajele de probă și răspunsurile la webhook.
- [ ] **Ștergerea la termen în tabelele botului** — membri ieșiți, prezențe vechi,
      `telegram_unmatched` și `bot_seen_updates` (update-urile organizatorilor deja văzute).
- [ ] **Verifică protecțiile botului în producție** — după prima comandă a unui organizator,
      `select count(*) from public.bot_seen_updates;` trebuie să fie cel puțin 1, iar o comandă din
      admin trebuie să ajungă `done` cu `claimed_at` completat.
- [ ] **Anularea și reactivarea nu șterg o comandă preluată** — funcția admin care le împerechează
      șterge rândul opus din `bot_actions` cu `status = 'pending'`, fără `claimed_at is null`. Un rând
      deja preluat de bot poate dispărea, iar grupul rămâne cu anunțul vechi. De adăugat condiția
      într-o migrare nouă.
- [ ] **Alertele botului** — verificarea webhook-ului la 10 minute alertează o dată pe zi, deci o
      eroare scurtă dimineața poate ascunde o pană mai târziu.
- [ ] **Curățenie gym-app** — după închiderea completă, `public.is_gym_staff()` rămâne apelabilă de
      conturile autentificate (fără efect), iar tabelul `gym_staff` nu mai are rol. De retras
      într-o migrare.
- [x] **Teste pentru bot care lipsesc** — garda `status = 'pending'` din `bot_finish_action` e acoperită
      în `tests/unit/sql/bot-siguranta.test.ts`.

## Conversie (înainte de eveniment)
- [ ] **FAQ scurt pe pagină** (durată, nivel, preț, vreme, spectatori, parcare) — acordeon, ~30 min.
- [ ] **Preț explicit** — badge „Participare gratuită" (dacă e) lângă CTA.
- [ ] **Ce primești** — rând de beneficii (cronometrare, clasament, poze, apă la finish).
- [ ] **Poze reale** de la edițiile trecute în hero/Format.
- [ ] **„Adaugă în calendar"** (.ics / Google) în emailul de confirmare.
- [x] **Share după înscriere** — butonul „Distribuie” de pe ecranul de confirmare: meniul de partajare
      al telefonului sau WhatsApp, cu text pre-completat (`src/shared/lib/calendar.ts`).

## Ziua evenimentului / după
- [ ] **Pagină `/rezultate`** cu timpi + clasament (motivul nr. 1 de revenire la HYROX).
- [ ] **Email post-eveniment** (mulțumire + rezultate + poze + feedback) — doar un șablon nou.

## Creștere (ediția următoare)
- [ ] **Email „re-înscriere prioritară"** la 2–3 săpt. după eveniment (participanții recurenți = cel mai mare ROI).
- [ ] **Format pe echipe/perechi** (divizie Solo/Perechi) — vin împreună.
- [ ] **Istoric personal** (timpul de la ediția trecută) la ediția 3+.
- [ ] **Conturi la înscriere, ce a rămas** (bifa e livrată, vezi `docs/features/member-password.md`):
      - banner după înscriere pentru cine n-a bifat contul;
      - emailuri despre evenimentele viitoare, numai cu acord separat;
      - refuzul parolelor slabe sau apărute în scurgeri de date (azi se verifică doar lungimea, 12–128).
- [ ] **Grup WhatsApp/Telegram** al participanților (link în email) + **hashtag** (#runliftmd).

## Panoul din cont, versiunea 2
Lipsesc datele, deci nu apar în pagină (vezi `docs/features/panou-membru.md`):
- [ ] **Locuri la antrenament** (capacitate, „plin”, listă de așteptare): botul nu are o limită.
- [ ] **Antrenorul și tipul antrenamentului** în cardul mare: nu sunt salvate pe sesiune.
- [ ] **Anunțurile grupului**: `/mesaj` trimite în Telegram fără să păstreze textul.
- [ ] **Abonament și plăți**: datele din sală nu mai sunt la zi din iulie 2026.
- [ ] **Poză de profil**: azi apar inițialele.

## Mesaje cu membrii, ce a rămas
Livrat: conversația privată din Telegram și din cont (vezi `docs/features/mesaje.md`).
- [ ] **Poze și mesaje vocale**: azi merge doar textul.
- [ ] **Paginile vechi**: după ce toate au reîncărcat, dispar câmpurile goale `notes` din `admin_training_feedback` și `account_training_feedback`, împreună cu `p_note` din `save_training_answer` și `telegram_training_answer`.

## Datele de la ceas, ce a rămas
Livrat pentru COROS, închis până la lansare (vezi `docs/features/sanatate.md` și `MIGRATIONS.md`):
- [ ] **Suunto**: conectarea merge numai pentru probă. Rămân citirea datelor, după ce vedem uneltele serverului lui, și acordul Suunto înainte să se deschidă altor membri.
- [ ] **Garmin**: scris, neîncercat. Rămân acceptarea în programul lui, cheile, proba cu un ceas adevărat și deschiderea din `watch_brands` (vezi `MIGRATIONS.md`).

## Intrarea în cont din Telegram, ce a rămas
Livrat: `/cont`, postarea din grup, emailul adăugat ulterior (vezi `docs/features/panou-membru.md`).
- [ ] **Buton „Contul meu” sub sondajele săptămânale.**
- [ ] **Reminder automat** pentru cine nu și-a deschis încă contul.
- [ ] **Antrenamentul săptămânii** pe cardul următorului antrenament.
- [ ] **Gestionarea înscrierii la eveniment** din cont.
- [ ] **Unirea conturilor de către un organizator** și **anularea unei uniri**.

## Realizările, ce a rămas
- [ ] **Pragurile din bot** — `/eu` și numărul de praguri din rezumatul lunar folosesc lista lor (10, 25, 50…),
      nu cea aleasă în admin la Realizări.
- [ ] **Cine a obținut ceva luna asta** — o listă pentru organizatori, ca să poată felicita omul la antrenament.
- [ ] **Insigne pentru evenimente și recorduri**, din înscrierile și rezultatele legate de cont.
- [ ] **Istoricul mai vechi de 800 de zile** — adminul primește doar ultimele 800 de zile de antrenamente
      (`admin_sala_date`), contul le primește pe toate. Când grupul trece de ele, cifrele din profil rămân în urmă.
- [ ] **O imagine de distribuit** pentru o realizare, făcută la cererea omului.

## Rezumatul pe perioadă, ce a rămas
Livrat: cardul iulie–decembrie 2026 și imaginea lui (vezi `docs/features/panou-membru.md`).
- [ ] **Ediția ianuarie–decembrie 2027**, cu recorduri, dacă vor exista. Realizările pe total au nevoie de altă
      regulă: acum se numără doar antrenamentele perioadei.
- [ ] **„Cu cine ai venit cel mai des”**, dacă se găsește o regulă pentru egalități. Cere o migrare și prezențele altora.

## Obiectivele, ce a rămas
Livrat: lista din cont, răspunsul organizatorilor și „L-am atins” (vezi `docs/features/panou-membru.md`).
- [ ] **Întrebare lunară de la bot**: „cum merge cu obiectivul?”.
- [ ] **Obiective măsurate singure**, din prezențe și recorduri.
- [ ] **Obiectiv arătat grupului**, doar dacă alege membrul.

## După antrenament, ce a rămas
Livrat: întrebarea din grup, notele și răspunsurile (vezi `docs/features/dupa-antrenament.md`).
- [ ] Un semn pentru organizatori când cineva notează „Prea greu” de două ori la rând sau lipsește după două antrenamente la care venea de obicei.
- [x] Notele noi în clopoțelul din admin (`admin_noutati`) — ajung acolo ca mesaje de la membri
      (`supabase/sql/supabase-migration-mesaje.sql`).
- [ ] Ultimele notări și note în profilul membrului din admin.
- [ ] Niveluri la antrenamentul săptămânii (începător, mediu, avansat) și timpii la stațiile HYROX, ca notarea să spună ce a făcut fiecare, nu doar cât de greu a fost.

## Evenimentul în grup, ce a rămas
Livrat: postarea, „Vin / Nu pot” și înscrierea legată de cont (vezi `docs/features/eveniment-in-grup.md`).
- [ ] **Reminder privat** pentru cine a apăsat „Vin” și nu a trimis formularul.
- [ ] **Telefonul și data nașterii** completate automat la următoarea înscriere.

## Igienă / ops
- [ ] **Retragerea editorului de pagini din bază** — editorul a ieșit din admin pe 27 decembrie 2026.
      `runlift.site_pages` e gol, iar `admin_read_site_page` și `admin_write_site_page` nu mai au cine să le
      cheme. O migrare nouă le poate șterge și poate scoate `pages`, `pages_v2` și `legacy_pages` din
      `public_homepage()`, după ce nu mai sunt taburi deschise pe versiunea veche a site-ului.
- [x] **Reminder automat** (cron programat) în loc de broadcast manual — funcția
      `runlift.maybe_send_reminder()` (`supabase/sql/supabase-migration-reminder-orar-robust.sql`), chemată
      de cron-ul din `supabase/sql/supabase-cron-reminder-ARM.sql`. Vlad a confirmat pe 1 ianuarie 2027 că
      funcționează.
- [x] **Vercel Analytics** — pornit din `src/shared/lib/analytics.ts` (pachetul `@vercel/analytics`), nu
      din `index.html`: blocurile comentate de acolo au fost șterse, iar un test le ține șterse.
      Mai rămâne **o singură acțiune de operator**: activarea din dashboard-ul Vercel
      (Analytics → Enable), sau `vercel project web-analytics enable` dintr-un terminal
      interactiv — CLI-ul refuză să confirme non-interactiv.
      Până atunci nu se strică nimic: verificat pe live în 22 sept. 2026, ruta
      `/_vercel/insights/script.js` întoarce **200** (edge-ul o servește indiferent de comutator),
      iar `/_vercel/insights/view` întoarce 400 la un POST gol, deci există. Evenimentele pleacă,
      dar nu sunt reținute — API-ul de raportare răspunde `Web Analytics not found` până la
      activare. Fără erori în consolă și fără 404.
- [ ] **24 de avertismente de linter** — primele au ieșit la iveală când `oxlint` a intrat în repo
      (5 sep 2026). Nimic nu se vede rupt azi. Lista e cea din 28 dec 2026:
      - `set-state-in-effect` (13×) — `setState` sincron într-un efect, deci randări în cascadă:
        `useCountdown`, `useEventConfig`, `useSuccessRedirect`, `useRegistration`, `SignupBanner`,
        `AdminApp`, `AdminDashboard`, `AdminTemplatesTab`, `AnuntIstoric` (2×),
        `useCiornaEveniment`, `AdminClipuriTab`, `AdminComingSoonTab`.
      - alte reguli React (4×) — `exhaustive-effect-dependencies` în `AdminComingSoonTab`,
        `immutability` în `EcranPaginaPrincipala`, `iframe-missing-sandbox` în `VenueSection` și
        `DespreNoiPage`.
      - restul (7×) — `no-shadow` în `tests/e2e/admin.spec.ts` (2×) și
        `tests/unit/sql/memberPassword.test.ts`, `no-useless-concat` în `TrialSettings`,
        `no-underscore-dangle` în `vite-env.d.ts`, `preserve-caught-error` în
        `bot/src/donation-control.ts`, `no-unsafe-optional-chaining` în
        `bot/test/member-forms.test.ts`.
      Le vezi cu `npm run lint`. Refactor-ul din 5 sep le-a lăsat pe cele de atunci neatinse
      deliberat: contractul lui e păstrarea comportamentului, iar reparațiile îl pot schimba.

---

## Rezolvate (referință — din audit-urile din iulie + refactor)

- Migrare pe proiectul Supabase nou (`whyndrjcezmtajbykeil`, schema `runlift`) + CSP corectat +
  schema expusă în API.
- Emailuri **de-hardcodate** (DB-driven din `email_templates`, editabile din `/admin`).
- **Refactor SSOT** (`src/shared/content/edition.ts`) + meta din build + teste anti-drift.
- Securitate (audit 18 iul): lockout brute-force pe login admin, CORS restrâns la
  `parktraining.fit`, secret de broadcast rotit, cooldown la retrimiterea emailului, RLS verificat.
