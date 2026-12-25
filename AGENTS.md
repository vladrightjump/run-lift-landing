# Reguli de lucru în repo

Valabile pentru oricine scrie aici, om sau agent. Structura codului și regulile de import
sunt în [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), iar jetoanele și componentele comune în
[docs/DESIGN.md](docs/DESIGN.md).

## Unde stă fiecare lucru

| Ce | Unde |
| --- | --- |
| Cod web | `src/app`, `src/features`, `src/shared` |
| Bot Telegram | `bot/` |
| Funcții Edge și migrări SQL | `supabase/functions`, `supabase/sql` (migrările aplicate nu se șterg) |
| Ghiduri pentru organizator și operator | `.md` în rădăcină, listate în README |
| Jetoane și componente | `docs/DESIGN.md` |
| Cum funcționează o parte din produs | `docs/features` |
| Planuri în lucru | `docs/plans` |
| Idei nelivrate și direcții | `docs/ideation`, `IDEI.md`, `BACKLOG.md` |

Nu se comit exporturi de date, capturi de ecran, variante HTML ale unui `.md` și unelte locale.

## Un plan trăiește cât e util

- Planul livrat se șterge în PR-ul care îi termină lucrarea. Rămâne în istoricul git.
- Excepție: rămâne dacă un ghid, o migrare sau un comentariu din cod îl citează pentru o decizie.
- Ce nu s-a livrat din el trece în `BACKLOG.md` înainte de ștergere.
- Dacă alt document menționează un plan șters, scrie imediat după cale `(în istoricul git)`.
  Altfel pică `tests/unit/igiena.test.ts`.

## Cod

- Când dispare ultimul consumator, dispar și funcția, stilul și testul ei. O funcție chemată
  doar din teste e cod mort, cu excepția celor făcute anume pentru teste.
- `npm run deadcode` acoperă site-ul și botul, cu zero toleranță.
- Un fișier are un singur rol. Linterul pică peste 500 de linii de cod (600 în `bot/`), fără
  comentarii și fără teste. Când te apropii, scoate o responsabilitate, nu comentariile.
- Înainte de PR: `npm run verify`.

## Granițe

- O funcționalitate folosește `shared/` și, din altă funcționalitate, doar `index.ts`-ul ei.
  `shared/` nu importă funcționalități, iar `shared/lib` și `shared/content` nu importă `shared/ui`.
- Un buton, un câmp, o cutie sau un dialog vine din `shared/ui`. Culoarea, mărimea, spațiul și durata
  vin din jetoane. Excepțiile sunt numite în `tests/unit/jetoaneCss.test.ts`; nu adăuga una fără motiv.
- `data-css` e numele pe care îl caută testele. Se păstrează când schimbi stilul.
- Mutarea unui fișier și schimbarea logicii lui stau în commituri diferite.
- O schimbare vizuală se verifică cu `npm run capturi`, iar diferențele se scriu în PR.

## Site-ul e live

- Înscrierile sunt reale. Testele rulează pe răspunsuri simulate; nu scriu în producție și nu
  trimit emailuri.
- Schema, RLS, RPC-urile, funcțiile Edge, autentificarea, numele variabilelor de mediu, URL-urile
  publice și textele site-ului sau ale emailurilor se schimbă doar la cerere explicită.
- `RUNLIFT_SERVICE_KEY` rămâne: `send-email` scrie cu ea în `email_log`.
- Data, locul și textele unui eveniment se schimbă din admin, nu din cod.
- Proiectul Supabase e împărțit cu botul de Telegram, care folosește și schema `public`. Schema noastră e
  `runlift`; restul nu se atinge. gym-app (parkgym.fit) nu mai e folosit, oprit pe 25 decembrie 2026.
- Un bug găsit pe drum se raportează separat, nu se repară pe tăcute.

## Ramuri și worktree-uri

- O ramură pentru fiecare PR. După merge, ramura și worktree-ul ei se șterg.
- `npm run curatenie` arată ce a rămas în urmă, o dată pe lună sau când repo-ul pare încărcat.
  `npm run curatenie -- --sterge` scoate worktree-urile și ramurile locale deja integrate.
