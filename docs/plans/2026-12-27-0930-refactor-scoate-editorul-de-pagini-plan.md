---
title: Scoate editorul de pagini din admin - Plan
type: refactor
date: 2026-12-27
topic: scoate-editorul-de-pagini
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Scoate editorul de pagini din admin - Plan

## Goal Capsule

- **Objective:** editorul de pagini din blocuri (Site → Pagini) dispare din admin, împreună cu codul public care desena doar paginile compuse în el. Vizitatorul nu vede nicio diferență.
- **Authority:** cererea lui Vlad din 27 decembrie 2026: editorul de pagini iese sigur; Clipuri, Prelansare și Giveaway rămân.
- **Stop conditions:** dacă în `runlift.site_pages` apare un rând publicat înainte de merge, oprește-te: site-ul ar pierde o pagină vizibilă.
- **Open blockers:** niciunul.

## Product Contract

### Ce am găsit

- `runlift.site_pages` e gol în producție: nicio ciornă și nicio publicare, de la lansarea din 7 decembrie.
- Sub aceeași filă stau două lucruri folosite, care nu sunt editorul: setările paginii principale (texte, program, fotografii; salvate o dată) și importul programului HYROX (publicat, citit de sportivi).

### Cerințe

- R1. Fila „Pagini” dispare, cu selectorul de pagini, blocurile, previzualizarea, ciornele și vitrina cu prețuri.
- R2. „Pagina principală” e ecran propriu în Site: comutatorul grup/calendar curse și setările existente.
- R3. „Program online” e ecran propriu în Site, cu importul HYROX neschimbat.
- R4. Garda de modificări nesalvate rămâne pe ambele ecrane.
- R5. Paginile publice arată la fel ca astăzi: aceleași secțiuni, ordine, numere și texte.
- R6. Baza de date nu se atinge. Tabelul și cele două RPC-uri rămân, notate în `BACKLOG.md`.

## Planning Contract

- KTD1. `homepage_mode` se citește din `public_homepage()`, nu din `admin_read_site_page`, ca `AdminOrdineHomepage`.
- KTD2. Blocurile implicite devin JSX direct în fiecare pagină; ediția activă urmează doar `layout`.
- KTD3. `validPageHref` rămâne (îl folosesc setările paginii principale) și trece în `shared/content/groupHome.ts`.
- KTD4. Cheile noi sunt `pagina-principala` și `program-online`. `#pagini` cade pe Acum, ca orice cheie necunoscută.

### Unități

- U1. Admin: două ecrane noi în registru; se șterg `AdminPagesTab`, `AdminPagesCanvas`, `PageBlockInspector` și RPC-urile lor.
- U2. Public: se șterg `sitePages.ts`, `PublishedPageBlocks`, `EditorialPageBlock`, `OnlineTrainingSection` și ramurile care citeau `pages`.
- U3. Teste, date de previzualizare și documente.

## Definition of Done

- `npm run verify` trece, iar `npm run capturi` arată diferențe doar în Site din admin.
- Planul se șterge în același PR.
