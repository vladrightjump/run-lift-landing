---
title: Program HYROX online Run + Lift - Plan
type: feat
date: 2026-12-11
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Program HYROX online Run + Lift - Plan

## Goal Capsule

**Obiectiv.** Organizatorii pot pregăti și publica un program de 12 săptămâni. Sportivii pot găsi rapid ziua de antrenament, urma indicațiile și reveni la progresul lor.

**Abordare.** Vitrină cu linkuri de cumpărare, document de program cu versiune publicată și interfață pentru sportivi, conform KTD1–KTD4.

**Autoritate și predare.** Cererea curentă și clarificarea privind acordul de republicare definesc conținutul și ordinea. Implementarea și verificarea preced navigarea la 7 septembrie 2026. Importul pregătit rămâne ciornă până când organizatorii aleg să-l publice. Lansarea migrărilor și a codului live se fac prin fluxul repository-ului.

---

## Product Contract

### Summary

Run + Lift are un editor săptămânal pentru grup și o vitrină online în dezvoltare. Adăugăm o experiență pentru un program de pregătire cu zile distincte, pe baza fluxului observat în WodUp. Păstrăm separat programul sportivului, detaliile comerciale și programul curent al grupului.

### Problem Frame

Sportivul are nevoie să identifice sesiunea corectă și să vadă seturi, efort, intervale și pauze pe telefon. Organizatorul are nevoie să importe și să verifice programul complet înainte să-l afișeze pe site.

### Requirements

- **R1.** Backoffice-ul permite încărcarea documentului, previzualizarea în interfața sportivului, salvarea ciornei, publicarea explicită și retragerea programului.
- **R2.** Vitrina afișează doar intrările publicate ale vitrinei, cu nume, descriere, preț și link extern de plată. Versiunea publicată a programului se schimbă doar la publicare sau retragere.
- **R3.** Sportivul poate alege săptămâna și ziua, poate seta prima zi a ciclului și poate reveni la sesiunea de azi. Zilele de odihnă și zilele din afara ciclului au stări distincte.
- **R4.** Interfața afișează blocurile și instrucțiunile în ordinea sursei, cu seturi, repetiții, durate, distanțe, pauze, variante, note și demonstrații atunci când sunt disponibile. Pe telefon, sesiunea se citește fără derulare orizontală.
- **R5.** Sportivul poate marca o zi ca terminată, nota rezultatul și evalua efortul. Progresul persistă în browserul folosit.
- **R6.** După verificarea codului, cartografiem cele 12 săptămâni din Training Think Tank începând cu 7 septembrie 2026. Păstrăm datele, sesiunile, odihna și variantele, credităm sursa și semnalăm orice element la care interfața sursă nu dă acces.
- **R7.** Pagina și linkurile antrenamentelor de grup continuă să funcționeze. Interfața nouă folosește identitatea Run + Lift.

### Scope Boundaries

Plata și livrarea comercială folosesc furnizorul configurat în vitrină. Publicarea cititorului web îl face vizibil oricărui vizitator. Conturile sportivilor, sincronizarea jurnalului între dispozitive, accesul automat după plată și funcțiile sociale cer un flux separat. Pentru demonstrațiile autorizate folosim identificatori YouTube validați. Instrucțiunile importate se afișează ca text.

### Sources

- WodUp autentificat și observațiile interne despre calendar, blocuri, demonstrații și jurnal.
- [WodUp pentru sportivi](https://support.wodup.com/en/collections/113149-wodup-for-athletes)
- [WodUp pentru programarea antrenamentelor](https://support.wodup.com/en/collections/113126-programming)
- Implementarea paginii de grup și a editorului în zonele `src/features/antrenament` și `src/features/admin/zones/site`.
- Confirmarea utilizatorului din 11 decembrie 2026 pentru import integral și acord de republicare.

---

## Planning Contract

### Key Technical Decisions

- **KTD1.** Un program are săptămâni ordonate, fiecare cu zile numerotate, iar fiecare zi de lucru are blocuri ordonate. Formatul JSON versionat validează limitele și ordinea. Pentru prescripții complexe păstrează liniile sursă, inclusiv unitățile și variantele. Numărul zilei rămâne relativ la începutul ciclului. Data originală rămâne disponibilă pentru reconcilierea importului. Guvernează R3, R4, R6.
- **KTD2.** Folosim un document Supabase separat de vitrină, cu ciornă, publicare, revizie optimistă și citire publică doar a publicării. În backoffice reutilizăm mecanismul de sesiune, confirmare și previzualizare. Cititorul public și previzualizarea admin folosesc aceeași componentă. Guvernează R1, R2, R7.
- **KTD3.** Ruta independentă a sportivului păstrează programul grupului pe ruta existentă. Calendarul folosește zile civile și o dată de start editabilă. Jurnalul local se raportează la program, dată de start, săptămână și zi. O amprentă a sesiunii împiedică atribuirea unui rezultat vechi unei sesiuni înlocuite prin republicare. Guvernează R3, R5, R7.
- **KTD4.** Catalogul păstrează linkul de plată. Cititorul are o intrare proprie, condiționată de publicarea programului. După implementare și verificare, importul se pregătește ca fișier validabil și poate fi încărcat în ciornă când backendul acceptă noul document. Guvernează R1, R2, R6.

### High-Level Technical Design

```text
Editor → validare → ciornă cu revizie → confirmare → versiune publicată → cititor
                             └──────────────────→ previzualizare în backoffice
Vitrină → link de plată extern                 Cititor → jurnal în acest browser
```

---

## Implementation Units

### U1. Definirea contractului și accesului la program

**Requirements.** R1, R2, R4, R6.

**Files.** `src/shared/content/onlineProgram.ts`, migrarea programului din `supabase/sql`, `tests/unit/sql/db.ts`, testele de contract și acces.

**Approach.** Modelează programul, zilele de odihnă și blocurile. Validează documentul înainte de salvare și la citire. Preia modelul de autentificare, revizie și filtrare din `sitePages.test.ts`. Scrierea și retragerea au rezultate atomice.

**Test Scenarios.** Document cu 12 săptămâni, dată imposibilă sau ordine greșită, ciornă invizibilă public, publicare, editare, conflict, retragere, token invalid.

**Verification.** Testele contractului TypeScript și testele SQL execută fluxurile cu date de test.

### U2. Cititorul pentru sportiv și jurnalul

**Requirements.** R3, R4, R5, R7. **Dependencies.** U1.

**Files.** `src/features/antrenament`, `src/app/routes.ts`, `vercel.json`, componenta de citire partajată de previzualizare.

**Approach.** Adaugă ruta și stările de încărcare, indisponibilitate și eroare. Afișează selecția săptămânii, zilele, blocurile și jurnalul. Folosește culorile și tipografia Run + Lift. Jurnalul local validează datele restaurate și raportează salvarea indisponibilă.

**Test Scenarios.** Săptămâna 1 și 12, odihnă, schimbare de start, revenire la azi, detalii vizibile în ordine, rezultat păstrat la reîncărcare, erori de rețea și lipsa derulării orizontale pe telefon.

**Verification.** Testele de interfață, ale rutelor și proba de browser cu date de test.

### U3. Conectarea backoffice-ului și a vitrinei

**Requirements.** R1, R2, R7. **Dependencies.** U1, U2.

**Files.** `src/features/admin/zones/site`, `src/features/landing/components/CommunityHome.tsx`, `MIGRATIONS.md`.

**Approach.** Din `Site → Pagini → Antrenamente online`, separă controalele documentului sportiv de lista de produse. Editorul acceptă fișier și previzualizează importul, cu mesaj clar la intrări invalide și conflict de revizie. Butoanele de publicare și retragere cer confirmare.

**Test Scenarios.** Import valid și invalid, ciornă salvată, previzualizare fără acces public, publicare și retragere, compatibilitate cu ciorna vitrinei și cu antrenamentul de grup.

**Verification.** Interfață și RPC verificate împreună, build și testele existente ale paginilor.

### U4. Maparea programului de 12 săptămâni

**Requirements.** R6. **Dependencies.** U1–U3 verificate.

**Approach.** Deschide 7 septembrie în WodUp. Parcurge toate cele 84 de date, reconciliază în WodUp limitele programului, marchează separat antrenamentul, odihna confirmată și zilele neverificate și extrage conținutul extins pe blocuri. Un document cu zile neverificate rămâne ciornă. Validează schema, ordinea, numărul de săptămâni și proveniența. Verifică manual zilele reprezentative din început, mijloc și final. Încarcă în ciornă dacă funcția este instalată sau livrează fișierul de import.

**Verification.** Raport cu numărul sesiunilor și al zilelor de odihnă, plus orice lipsă exactă din sursă. Verificarea importului în același cititor folosit de sportiv.

---

## Verification Contract

- `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`, `npm run lint:arch`, `npm test` și buildul Vite.
- Test SQL pentru separarea ciornei și a versiunii publice, autentificare, conflicte și retragere.
- Teste ale cititorului și backoffice-ului. Urmărește fluxul de browser desktop și mobil cu date de test.
- După extragere, validatorul verifică programul complet și raportul identifică fiecare dată nelămurită.

## Definition of Done

- Sportivul poate naviga prin 12 săptămâni, vede detaliile sesiunii și păstrează progresul pe dispozitiv.
- Organizatorul schimbă explicit starea publică. Nu se trimit ciorne prin citirea publică.
- Programul sursă este mapat în ordinea cerută, cu atribuția și golurile documentate.
- Verificările reușite și cele blocate de mediu sunt raportate separat. Codul temporar și datele demonstrative rămân în testare.
