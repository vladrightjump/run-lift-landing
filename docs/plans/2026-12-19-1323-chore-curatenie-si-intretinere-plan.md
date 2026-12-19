---
title: Curățenia și întreținerea repo-ului - Plan
type: chore
date: 2026-12-19
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Curățenia și întreținerea repo-ului - Plan

## Goal Capsule

- **Objective:** cine deschide repo-ul, om sau agent, vede doar ce e actual și știe unde pune un lucru nou.
- **Means:** o curățenie fără schimbare de comportament, plus reguli scurte, două gărzi automate și o comandă de curățenie.
- **Product authority:** deciziile lui Vlad din 19 decembrie 2026. Împărțirea fișierelor mari nu face parte din lucrarea asta.
- **Open blockers:** niciunul.

## Product Contract

### Summary

Codul mort, planurile livrate și artefactele locale ies din `main`. Worktree-urile și ramurile integrate se șterg după o copie de siguranță. Regulile din `AGENTS.md`, gărzile din CI și `npm run curatenie` opresc adunarea lor la loc.

### Problem Frame

Codul era în stare bună: `knip` nu găsea fișiere nefolosite în site. Aglomerația era în jurul lui: 41 de planuri, dintre care 28 necitate de niciun ghid sau fișier de cod, peste 100 de ramuri și 12 worktree-uri uitate (circa 2,5 GB). Dosarul principal de lucru rămăsese la 424 de fișiere distanță de `main`. Curățenia din septembrie a pus o gardă doar pentru fișierele SQL din rădăcină, iar restul s-a adunat din nou.

### Requirements

**Curățenia**

- R1. Site-ul, adminul, botul și emailurile se comportă la fel ca înainte.
- R2. Dispar funcțiile și stilurile fără consumator în producție. Rămân cele făcute anume pentru teste.
- R3. Se șterg planurile livrate pe care nu le citează nimic și variantele HTML ale ideilor care există și ca `.md`.
- R4. Rămân planurile și ideile cu lucrări nelivrate.
- R5. Se șterg worktree-urile și ramurile ale căror commituri sunt în `main`, după o copie de siguranță a tuturor ramurilor.
- R6. Fișierele care există doar local nu se șterg.

**Întreținerea**

- R7. Un singur document spune unde stă fiecare lucru și când se șterge un plan.
- R8. CI pică la cod nefolosit în site sau în bot.
- R9. CI pică dacă un document, o migrare sau un comentariu trimite la un document care nu mai există.
- R10. O comandă arată ramurile, worktree-urile și planurile rămase în urmă. Șterge doar la cerere și doar ce e deja în `main`.

### Key Decisions

- KD1. Documentele necitate se șterg, nu se arhivează (session-settled: user-directed — chosen over mutarea în `docs/archive`: căutările ar fi găsit în continuare textul vechi, iar istoricul git îl păstrează oricum).
- KD2. Curățenie fără refactor (session-settled: user-directed — chosen over împărțirea fișierelor mari în aceeași lucrare: atinge codul de admin și email al evenimentelor live).
- KD3. Vechimea unui plan se raportează, nu pică CI-ul. O gardă pe dată ar opri un deploy fără legătură cu planul.

### Scope Boundaries

- Migrările SQL aplicate și baza de date live rămân neatinse.
- PR-ul #86 și ramura lui rămân.
- Amânat: împărțirea fișierelor mari (`send-email/index.ts`, `AdminEventTab.tsx`, `AdminDashboard.tsx`) și cele 5 blocuri duplicate.

## Implementation Units

| Unitate | Ce face | Acoperă | Verificare |
| --- | --- | --- | --- |
| U1. Cod mort | Scoate cinci funcții din admin, una din `youtube.ts`, două variabile CSS și `export`-urile inutile din bot | R1, R2 | typecheck, teste, e2e |
| U2. Documente | Șterge 26 de planuri și 4 fișiere HTML de idei, repară trimiterile, mută direcția de redesign în `docs/ideation` | R3, R4 | `igiena.test.ts` |
| U3. Gărzi | `knip` acoperă botul; testul trimiterilor din documente | R8, R9 | `npm run deadcode`, `igiena.test.ts` |
| U4. Reguli și comandă | `AGENTS.md`, `CLAUDE.md`, `npm run curatenie` | R7, R10 | rulare pe repo, fără ștergere |
| U5. Git și local | Copie de siguranță, apoi ștergerea worktree-urilor și ramurilor integrate | R5, R6 | `git bundle verify`, lista ramurilor rămase |

Două planuri necitate rămân pentru că au lucrări nelivrate: `2026-09-06-1604` (valurile 3 și 4) și `2026-09-16-1712` (armarea reminderelor automate).

## Definition of Done

- `npm run verify` și testele botului trec.
- `npm run curatenie` nu mai listează worktree-uri sau ramuri integrate.
- Planul ăsta se șterge după merge, conform regulii din `AGENTS.md`.
