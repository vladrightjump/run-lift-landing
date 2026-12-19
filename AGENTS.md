# Reguli de lucru în repo

Valabile pentru oricine scrie aici, om sau agent. Structura codului și regulile de import
sunt în [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Unde stă fiecare lucru

| Ce | Unde |
| --- | --- |
| Cod web | `src/app`, `src/features`, `src/shared` |
| Bot Telegram | `bot/` |
| Funcții Edge și migrări SQL | `supabase/functions`, `supabase/sql` (migrările aplicate nu se șterg) |
| Ghiduri pentru organizator și operator | `.md` în rădăcină, listate în README |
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

## Ramuri și worktree-uri

- O ramură pentru fiecare PR. După merge, ramura și worktree-ul ei se șterg.
- `npm run curatenie` arată ce a rămas în urmă, o dată pe lună sau când repo-ul pare încărcat.
  `npm run curatenie -- --sterge` scoate worktree-urile și ramurile locale deja integrate.
