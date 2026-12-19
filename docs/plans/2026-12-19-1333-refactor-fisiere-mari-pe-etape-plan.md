---
title: Fișierele mari și codul duplicat, pe etape - Plan
type: refactor
date: 2026-12-19
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Fișierele mari și codul duplicat, pe etape - Plan

## Goal Capsule

- **Objective:** o schimbare în admin sau în emailuri se face într-un fișier scurt, cu un singur rol, iar site-ul, adminul și emailurile se comportă exact ca înainte.
- **Means:** șase etape, fiecare un PR, în care codul se mută după responsabilitate și blocurile duplicate rămân într-un singur loc (KTD1).
- **Authority:** cerințele de mai jos decid comportamentul. `AGENTS.md` și `docs/ARCHITECTURE.md` decid unde stă codul.
- **Stop conditions:** un test de comportament trebuie schimbat ca să treacă, sau mutarea cere o schimbare de SQL. În ambele cazuri lucrarea se oprește și se discută.
- **Execution profile:** șase PR-uri. Merge-ul în `main` publică site-ul, deci fiecare etapă ajunge singură în producție și se verifică acolo.
- **Finish:** agentul deschide PR-ul fiecărei etape. Vlad aprobă merge-ul și deploy-ul funcției Edge.

---

## Product Contract

### Summary

Patru fișiere au peste 600 de linii de cod efectiv și amestecă mai multe roluri. Planul le împarte pe rând, de la cel modificat cel mai des, și scoate blocurile copiate. Fiecare etapă pornește de la teste care descriu comportamentul de azi.

### Problem Frame

Curățenia din 19 decembrie 2026 a scos codul mort și a amânat fișierele mari. Ele sunt și locurile în care se lucrează cel mai des: `AdminDashboard.tsx` a fost atins de 12 commituri din octombrie încoace. Cine schimbă un buton din tabelul de participanți citește și navigarea a peste douăzeci de ecrane.

| Fișier | Linii | Fără comentarii | Ce amestecă |
| --- | --- | --- | --- |
| `src/features/admin/pages/AdminDashboard.tsx` | 878 | 734 | alegerea ecranului și tot ecranul Participanți |
| `supabase/functions/send-email/index.ts` | 985 | 657 | transport, HTML-ul emailului și zece moduri de trimitere |
| `src/features/admin/zones/evenimente/AdminEventTab.tsx` | 917 | 621 | starea ciornei, salvarea, publicarea și afișarea |
| `src/features/admin/zones/antrenamente/EcranMembri.tsx` | 659 | 604 | lista de membri și trei formulare |

Detectorul de duplicate găsește 21 de blocuri, 0,57% din cod. Contează cele în care o corectură făcută într-un loc se uită în celălalt: validarea unui participant, ștergerea cu anulare, compunerea emailului și apelul către `send-email`.

### Requirements

**Comportament**

- R1. Site-ul, adminul, botul și emailurile se comportă la fel înainte și după fiecare etapă.
- R2. Ce ai tastat în ecranul Participanți (căutarea, rândul început) rămâne acolo când treci pe alt ecran și revii.
- R3. Textele, clasele CSS și atributele `data-css` rămân aceleași.

**Organizare**

- R4. Fiecare fișier mare rămâne cu un singur rol, iar restul se mută în funcționalitatea care îl deține.
- R5. Fiecare regulă copiată rămâne scrisă o singură dată.
- R6. CI pică atunci când un fișier din site, admin sau bot depășește limita de mărime.

### Success Criteria

- După ultima etapă, niciun fișier din `src/` nu are peste 500 de linii de cod.
- Niciun test de comportament existent nu se modifică în afara căilor de import.

### Scope Boundaries

- Baza de date, RPC-urile și migrările rămân neatinse.
- Testele lungi rămân întregi: se citesc pe blocuri și nu se schimbă des.
- Cele două perechi de blocuri CSS asemănătoare rămân: fiecare pagină își deține stilul.
- Considerat și neconstruit: o gardă care numără duplicatele în CI. La 0,57% ar pica pe asemănări întâmplătoare. Se reia dacă procentul trece de 2%.

#### Deferred to Follow-Up Work

- Textele emailurilor și șabloanele implicite rămân unde sunt. Orice rescriere a lor e altă lucrare.

---

## Planning Contract

### Key Technical Decisions

- KTD1. Fiecare etapă e un PR separat. Merge-ul în `main` e deploy, iar funcția Edge se publică manual, deci o problemă se vede și se repară pe o singură zonă.
- KTD2. Starea ecranului Participanți stă într-un hook chemat din dashboard, nu în componenta ecranului. Componenta se demontează la schimbarea ecranului și ar pierde ce cere R2.
- KTD3. Testele care descriu comportamentul de azi se scriu înaintea mutării, pe codul vechi. Adăugarea, editarea și prezența din Participanți nu au acum niciunul.
- KTD4. Limita de mărime e regula `max-lines` din `oxlint`, fără comentarii și rânduri goale. Comentariile din repo explică decizii și nu trebuie tăiate ca să treacă o gardă. Pornește de la 650 și coboară la 500 în etapa 5.
- KTD5. Modulele lui `send-email` rămân în dosarul funcției. `supabase functions deploy` împachetează importurile relative, cum o face deja cu `anunt.ts` și `eventVars.ts`.

### Assumptions

- Ordinea urmează frecvența modificărilor și riscul. `send-email` vine după cele două etape de admin, pentru că de acolo pleacă toate emailurile.

### Risks & Dependencies

- PR-ul #86 (`feat/programare-stage-1`) modifică și el `AdminDashboard.tsx` și testul lui. Adaugă un ecran nou, deci conflictul e mic și se rezolvă la actualizarea acelui PR.
- O versiune de `send-email` publicată doar pe jumătate oprește confirmările. U7 cere o trimitere de probă imediat după deploy.

---

## Implementation Units

### Etapa 1 (PR 1): ecranul Participanți

**Stare:** livrată (#138).

**Waits on:** nimic.

### U1. Testele comportamentului de azi

- **Goal:** adăugarea, editarea, prezența și păstrarea stării au teste înainte de mutare.
- **Requirements:** R1, R2; KTD3
- **Dependencies:** niciuna
- **Files:** `src/features/admin/pages/AdminDashboard.participanti.test.tsx`
- **Execution note:** testele trec întâi pe codul nemodificat.
- **Test scenarios:**
  - Un nume dintr-un singur cuvânt, un telefon greșit și un email greșit sunt refuzate fiecare cu mesajul lui, fără cerere la server.
  - O adăugare validă trimite datele curățate, închide rândul și confirmă.
  - O adăugare refuzată cu `event_full` spune că ediția e plină.
  - Editarea pornește cu datele rândului și trimite id-ul lui.
  - Salvarea prezenței refuzată pentru număr duplicat spune de ce și lasă dialogul deschis.
  - Căutarea și rândul început rămân după o trecere pe alt ecran.
- **Verification:** toate trec pe `main` și rămân neschimbate după U2.

### U2. Ecranul și acțiunile lui

- **Goal:** dashboardul alege ecranul, iar Participanți își deține tabelul, acțiunile și dialogurile.
- **Requirements:** R1–R5; KTD2
- **Dependencies:** U1
- **Files:**
  - `src/features/admin/pages/AdminDashboard.tsx`
  - `src/features/admin/pages/AdminDashboard.module.css`
  - `src/features/admin/zones/evenimente/participanti/useParticipanti.ts`
  - `src/features/admin/zones/evenimente/participanti/EcranParticipanti.tsx`
  - `src/features/admin/zones/evenimente/participanti/EcranParticipanti.module.css`
  - `src/features/admin/zones/evenimente/participanti/dateParticipant.ts` și `dateParticipant.test.ts`
- **Approach:**
  1. Validarea și coloanele CSV devin funcții pure.
  2. Ștergerea cu anulare devine o singură funcție pentru participanți și lista de așteptare.
  3. Tabelul și dialogurile se mută în componente care primesc hook-ul.
- **Patterns to follow:** `useDashboardData.ts` pentru hook, `dashboardRezumate.ts` pentru funcțiile pure.
- **Test scenarios:**
  - Validarea întoarce primul câmp greșit, în ordinea nume, telefon, email.
  - Datele valide ies cu spațiile tăiate și telefonul normalizat.
  - În CSV, prezența necompletată e celulă goală, diferită de „nu”.
- **Verification:** testele din `AdminDashboard.test.tsx` și U1 trec fără modificări.

### U3. Limita de mărime

- **Goal:** un fișier nou nu mai poate crește neobservat.
- **Requirements:** R6; KTD4
- **Dependencies:** U2
- **Files:** `.oxlintrc.json`, `AGENTS.md`, `docs/plans/`
- **Approach:** regula e eroare, cu testele exceptate. Tot aici se șterge planul livrat al curățeniei din 19 decembrie.
- **Test expectation:** none -- configurare. Se verifică rulând linterul cu o limită coborâtă temporar.
- **Verification:** `npm run lint` trece, iar sub o limită de 600 pică pe `AdminEventTab.tsx` și `EcranMembri.tsx`.

Limita nu acoperă `supabase/`, pe care linterul îl ignoră. Funcția de email se măsoară separat, în Etapa 4.

### Etapa 2 (PR 2): emailurile din admin

**Stare:** livrată în PR-ul care adaugă această notă.

PR separat: merge-ul etapei 1 trebuie văzut în producție înainte ca ecranul din care se trimit emailuri să se schimbe.

**Waits on:** PR 1, doar ordinea de merge.

### U4. Un singur apel și un singur editor de mesaj

- **Goal:** cele patru apeluri către `send-email` din `api.ts` și cele două editoare de mesaj folosesc același cod.
- **Requirements:** R1, R3, R5
- **Dependencies:** niciuna
- **Files:**
  - `src/features/admin/zones/evenimente/api.ts`
  - `src/features/admin/zones/evenimente/AdminEmailTab.tsx`
  - `src/features/admin/zones/evenimente/AnuntIstoric.tsx`
  - `src/features/admin/zones/evenimente/CompunereEmail.tsx` și `CompunereEmail.test.tsx`
- **Approach:** componenta comună ține subiectul, textul, câmpurile inserabile și previzualizarea. Audiența, blocarea dublei trimiteri și confirmarea rămân în ecranele lor.
- **Test scenarios:**
  - Inserarea unui câmp îl pune la cursor, nu la final.
  - Previzualizarea se oprește la primul și la ultimul destinatar.
  - Fără destinatari apare mesajul propriu fiecărui ecran.
  - Un răspuns 401 la oricare dintre cele patru apeluri închide sesiunea.
- **Verification:** `AdminEmailTab.test.tsx` și `AnuntIstoric.test.tsx` trec fără modificări.

### Etapa 3 (PR 3): editorul evenimentului

**Stare:** livrată în PR-ul care adaugă această notă.

PR separat: publică ediția de pe site, deci ajunge în producție singur, cu o publicare de probă.

**Waits on:** PR 1, doar ordinea de merge.

### U5. Ciclul ciornei într-un hook

- **Goal:** încărcarea, salvarea, publicarea, revenirea și gărzile de ieșire stau într-un hook, separat de afișare.
- **Requirements:** R1, R4
- **Dependencies:** niciuna
- **Files:**
  - `src/features/admin/zones/evenimente/AdminEventTab.tsx`
  - `src/features/admin/zones/evenimente/eventTab/useCiornaEveniment.ts`
- **Approach:** fereastra de previzualizare se deschide tot sincron, pe click. Altfel o blochează browserul.
- **Test scenarios:** cele 12 fișiere `AdminEventTab.*.test.tsx` acoperă ciclul; nu se adaugă altele fără o lipsă găsită la mutare.
- **Verification:** testele existente trec fără modificări.

### U6. Blocurile de afișare

- **Goal:** rezumatul ediției publicate, avertismentele despre ciorne și lista versiunilor sunt componente proprii.
- **Requirements:** R3, R4
- **Dependencies:** U5
- **Files:** `src/features/admin/zones/evenimente/AdminEventTab.tsx`, `src/features/admin/zones/evenimente/eventTab/`
- **Test expectation:** none -- mutare fără comportament nou, acoperită de aceleași teste.
- **Verification:** `AdminEventTab.tsx` coboară sub 400 de linii de cod.

### Etapa 4 (PR 4): funcția de email

**Stare:** livrată în PR-ul care adaugă această notă. Funcția se publică manual după merge.

PR separat: funcția Edge se publică manual, după merge, nu odată cu site-ul.

**Waits on:** PR 1, doar ordinea de merge.

### U7. Module pe responsabilitate

- **Goal:** `index.ts` verifică cererea și alege modul, iar fiecare mod stă în fișierul lui.
- **Requirements:** R1, R4, R5; KTD5
- **Dependencies:** niciuna
- **Files:**
  - `supabase/functions/send-email/index.ts`
  - `supabase/functions/send-email/baza.ts`, `mesaj.ts`, `trimitere.ts`
  - `supabase/functions/send-email/moduri/`
  - `tests/unit/edge/sendEmail.test.ts`
- **Approach:**
  1. `baza.ts` ține mediul, RPC-ul, jurnalul și escaladarea.
  2. `mesaj.ts` ține șabloanele, variabilele și HTML-ul.
  3. `confirm` și `promoted` folosesc aceeași cale, cu șablonul și refuzurile lor.
- **Test scenarios:**
  - Testele existente trec pe toate modurile.
  - HTML-ul pentru același subiect, text și ediție e identic, octet cu octet, înainte și după.
- **Verification:** după deploy, o previzualizare din admin și un email de probă ajung corect.

### Etapa 5 (PR 5): grupul din parc

**Stare:** livrată în PR-ul care adaugă această notă.

PR separat: ecranele se folosesc în fiecare zi de antrenament, deci se schimbă într-o zi liberă.

**Waits on:** PR 3, doar ordinea de merge, ca limita să poată coborî.

### U8. Formularele ies din ecrane

- **Goal:** formularele din `EcranMembri.tsx` au fișierele lor, iar validarea repetată rămâne una.
- **Requirements:** R3, R4, R5
- **Dependencies:** niciuna
- **Files:** `src/features/admin/zones/antrenamente/EcranMembri.tsx`, `ContNelegat.tsx`, `DialogMembru.tsx`, `DialogUnire.tsx`
- **Test expectation:** none -- mutare acoperită de `EcranMembri.test.tsx`.
- **Verification:** testele existente trec fără modificări.

### U9. Limita coboară la 500

- **Goal:** limita din CI ajunge la ținta din Success Criteria pentru `src/`.
- **Requirements:** R6; KTD4
- **Dependencies:** U6, U8
- **Files:** `.oxlintrc.json`, `AGENTS.md`, `src/features/admin/zones/acum/EcranAcum.tsx`
- **Approach:** `EcranAcum.tsx` are 501 linii și își mută întâi o secțiune. Botul rămâne la 600: `bot/src/webhook.ts` are 567 și un singur rol, dirijarea mesajelor Telegram.
- **Test expectation:** none -- configurare.
- **Verification:** `npm run lint` trece cu 500, fără excepții în `src/`.

### Etapa 6 (PR 6): paginile publice

**Stare:** livrată în PR-ul care adaugă această notă.

PR separat: atinge formularul de înscriere, deci ajunge în producție doar când nu sunt înscrieri deschise sau cu o înscriere de probă.

**Waits on:** PR 1, doar ordinea de merge.

### U10. Înscrierea și citirile publice

- **Goal:** cele două formulare de înscriere împart aceeași logică, iar citirile publice același apel.
- **Requirements:** R1, R5
- **Dependencies:** niciuna
- **Files:**
  - `src/features/inscriere/components/RegistrationForm.tsx`, `RegistrationSection.tsx`
  - `src/features/antrenament/data/api.ts`, `src/features/reels/data/api.ts`, `src/shared/lib/publicConfig.ts`
- **Test scenarios:**
  - Ambele formulare refuză aceleași date greșite cu aceleași mesaje.
  - Un apel public picat păstrează pe fiecare pagină starea de eroare de azi.
- **Verification:** testele de înscriere, unitare și e2e, trec fără modificări.

---

## Verification Contract

| Poartă | Când | Comandă |
| --- | --- | --- |
| Toate verificările | fiecare PR | `npm run verify` |
| Funcția de email | etapa 4 | `npx vitest run tests/unit/edge` |
| Deploy-ul site-ului | după fiecare merge | `/version.json` arată commitul nou |
| Deploy-ul funcției | după etapa 4 | `supabase functions deploy send-email --no-verify-jwt`, apoi emailul de probă |

## Definition of Done

- Cerințele R1–R6 sunt îndeplinite, iar criteriile de succes se verifică pe `main`.
- Testele scrise înaintea mutării rămân neschimbate după ea.
- Codul încercat și abandonat nu rămâne în PR.
- `docs/ARCHITECTURE.md` descrie dosarele noi acolo unde harta se schimbă.
- Planul se șterge în PR-ul ultimei etape.
