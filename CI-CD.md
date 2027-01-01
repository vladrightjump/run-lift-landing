# CI/CD — testare + deploy verificat pe live

Pipeline care, pe fiecare pull request spre `main`, rulează toate verificările (site +
bot), iar `main` nu primește merge-ul până nu sunt verzi. La fiecare push în `main`
(adică la merge) le rulează din nou și — doar dacă trec — declanșează deploy-ul
Vercel și confirmă pe LIVE că build-ul nou e chiar sus. Născut din incidentul din 4–5 aug 2026, când un push nu a declanșat build și
producția a rămas pe un commit vechi (înscrierile picau) fără ca nimeni să știe.

Workflow: `.github/workflows/ci-deploy.yml`.

## Fluxul

```
pull request spre main  sau  push main (= merge-ul unui PR)
   │
   ├─ doar pe push în main: „Refolosește verificările PR-ului"
   │    commit-ul de merge are același arbore ca ultimul commit din PR, iar
   │    poarta a fost verde pe el? → sare peste static/unitare/e2e (vezi mai jos)
   │
   │  în paralel, fiecare pe runner-ul lui:
   ├─ „Verificări — linter, cod mort, typecheck"
   ├─ „Verificări — teste unitare (1/4 … 4/4)" → „… (cu acoperire)": unește
   │    rapoartele și verifică pragurile de acoperire pe toată suita
   ├─ „Verificări — e2e (1/3, 2/3, 3/3)"  build (cu garda CSP↔config) + browserul,
   │    apoi o treime din Playwright, PE build
   ├─ „Verificări — e2e pe alte configurări"  build fără conturi + member-release,
   │    build cu Google simulat + google.spec
   ├─ „Botul de Telegram (teste + build)"  (rulează mereu, și pe main)
   │
   ├─ poarta „Verificări (typecheck + teste + build)": verde doar dacă toate
   │  verificările de site sunt verzi (sau, pe main, refolosite). Ea și „Botul de
   │  Telegram" sunt cele cerute de regula de pe main.
   │   (dacă PICĂ ceva → STOP: PR-ul nu intră, main nu se deployează)
   ▼
   └─ job „deploy": doar pe main, doar dacă poarta e verde. Pe un PR, „skipped".
        1. POST la Vercel Deploy Hook  →  Vercel face build + deploy
        2. poll pe https://runlift.md/version.json
             până commit == SHA-ul push-ului  (timeout 4 min → roșu)
        3. verifică CSP-ul live permite originul Supabase din vercel.json
             (exact regresia din 4 aug → roșu dacă e greșit)
```

Dacă build-ul nou nu apare live sau CSP-ul e desincronizat, pipeline-ul e **roșu** —
ai semnalul imediat, nu afli de la utilizatori.

### De ce e împărțit în job-uri paralele (4 oct 2026)

Până pe 4 oct, „Verificări" era un singur job, cu pașii la rând: ~3m40s, din care
testele unitare ~65s și e2e ~90s, adică aproape tot. Acum:

- static, unitare și e2e pornesc deodată, pe runnere separate;
- e2e e tăiat în bucăți (`--shard`), iar fiecare bucată folosește toate
  cele 4 nuclee ale runner-ului (`workers: '100%'` pe CI în `playwright.config.ts`;
  implicitul era jumătate);
- testele unitare `.ts` rulează în Node, nu în jsdom (vezi `vitest.config.ts`); jsdom
  se construia pentru fiecare fișier și mânca ~47s din timpul cumulat.

### A doua tăiere (19 dec 2026)

Suita crescuse: un PR ajunsese la ~2m50s, iar merge → live la ~4m. Drumul critic
erau testele unitare cu acoperire (~2m10s într-un singur job) și bucățile e2e
(~2m20s, din care ~20s erau build-ul și testul unei variante de configurare). Acum:

- **unitarele în patru bucăți** (Vitest le împarte după hash, nu după durată, iar testele SQL pe PGlite sunt grele; cu trei, o bucată ajungea la ~1m20s). Fiecare scrie un raport „blob" cu acoperirea ei,
  fără praguri. Job-ul „Verificări — teste unitare (cu acoperire)" le unește
  (`vitest --merge-reports --coverage`, ~1s) și abia acolo verifică pragurile, pe
  toată suita, exact ca înainte;
- **e2e în trei bucăți**, iar cele două variante de configurare (fără conturi, cu
  Google) au job-ul lor, în paralel, în loc să stea la coada bucăților;
- **browserul:** doar `chromium-headless-shell` (Chromium-ul complet nu era folosit),
  iar `install-deps` (apt, 9–26s) rulează doar dacă `ldd` găsește o bibliotecă lipsă
  pe runner. Pașii stau în `.github/actions/playwright-chromium`;
- **pe main nu se repetă verificările.** Regula cere PR-ul la zi cu main, deci
  commit-ul de merge are exact arborele de fișiere al ultimului commit din PR, pe
  care verificările tocmai au trecut. Job-ul `reuse` confirmă asta prin API (același
  arbore + poarta verde pe acel commit) și atunci static/unitare/e2e sunt „skipped",
  iar deploy-ul pornește imediat. Dacă ceva nu se potrivește (rulare manuală, arbori
  diferiți, o eroare de API), rulează totul, ca înainte. Botul rulează mereu: Railway
  îl așteaptă.

**Poarta.** Regula de pe `main` cere o verificare cu numele vechiului job,
„Verificări (typecheck + teste + build)". Acum e un job mic care așteaptă celelalte
și pică dacă vreunul n-a reușit. Are `if: always()` cu motiv: GitHub socotește o
verificare obligatorie **„skipped" ca trecută**, iar fără `always()` poarta ar fi
„skipped" exact când un job de dinainte pică. Nu scoate `always()` și nu înlocui
verificarea rezultatelor cu `success()`.

**Ce costă:** fiecare job își face `npm ci` (~5s, din cache) și pornirea runner-ului
(~15s); repo-ul e public, deci minutele de Actions sunt gratuite. Merită: drumul
critic e cel mai lung job, nu suma lor.

### De ce build-ul e ÎNAINTEA testelor e2e

Testele rulează pe `dist/`, servit de `vite preview`, nu pe dev server. Pe aceleași
două worker-e ale runner-ului, 2m01s → 58s: dev server-ul transformă modulele la
fiecare cerere, iar suita încarcă pagina de sute de ori. În plus, ce se verifică e
chiar bundle-ul care se deployează.

Local, `npm run test:e2e` rămâne pe dev server (cu HMR și reutilizarea unui server
deja pornit) — acolo vrei feedback rapid, nu fidelitate. `npm run verify` rulează
varianta de CI, deci reproduce exact ce se întâmplă în pipeline.

Comanda pe build e `npm run test:e2e:preview` și cere un `dist/` proaspăt: servește
ce găsește, deci construiește întâi.

## Regula pe `main` (ruleset)

Din 4 oct 2026, `main` are ruleset-ul „main: doar prin PR, cu verificările verzi"
(GitHub → repo → Settings → Rules → Rulesets). Fără nicio excepție, nici pentru admin:

- orice schimbare intră doar printr-un pull request; push-ul direct în `main` e refuzat;
- merge-ul cere verzi job-urile **„Verificări (typecheck + teste + build)"** și
  **„Botul de Telegram (teste + build)"**, rulate de GitHub Actions;
- PR-ul trebuie să fie la zi cu `main` înainte de merge (merge-ul e deploy-ul, deci
  se testează exact ce ajunge în producție). Butonul „Update branch" din PR îl aduce la zi;
- nu e nevoie de aprobare (un singur om lucrează în repo), dar nici de ocolire;
- `main` nu se poate șterge și nu primește force-push.

Un PR din alt branch decât `main` nu publică nimic: job-ul „deploy" rulează doar
pe `main`. La fel o rulare manuală (`workflow_dispatch`) pornită de pe alt branch.

**Dacă redenumești un job** din `ci-deploy.yml`, schimbă numele și în ruleset, în
același timp. Altfel ruleset-ul așteaptă o verificare care nu mai vine, iar
niciun PR nu mai intră. Ieșirea, pentru un admin: Settings → Rules → Rulesets →
ruleset-ul de mai sus → actualizează numele (sau „Disable", temporar).

Ruleset-ul se recreează din `scripts/ruleset-main.json`:

```bash
gh api -X POST repos/vladrightjump/run-lift-landing/rulesets --input scripts/ruleset-main.json
```

## Botul de Telegram (job-ul `bot`)

Al doilea job din `ci-deploy.yml`, independent de deploy-ul Vercel: instalează, testează și
construiește `bot/` pe Node-ul din `.nvmrc` (24, ca tot pipeline-ul), îl pornește o dată ca să
răspundă pe `/health` și compilează `.railway/railway.ts`. Railway nu ia singur codul nou:
serviciul `bot` are „Wait for CI", deci deploy-ul botului așteaptă ca TOATE job-urile de pe
commit să treacă. Un `bot`
roșu lasă botul pe versiunea de dinainte; nu-l oprește. Un commit care nu atinge `bot/` nu
creează deloc un deploy Railway (calea urmărită e `/bot/**`). Vezi `bot/README.md`.

## Cum știe că „build-ul nou e live"

La build, `scripts/write-version.ts` scrie `dist/version.json`:

```json
{ "commit": "<sha>", "builtAt": "<iso>" }
```

SHA-ul vine din `VERCEL_GIT_COMMIT_SHA` (env-ul de build Vercel). După deploy, CI
face poll pe `/version.json` și așteaptă până `commit` == commit-ul pe care tocmai
l-a push-uit. Așa distingem „chiar s-a deployat noul cod" de „a rămas build-ul vechi".

Excepție: un commit live **mai nou care îl conține** pe cel așteptat e tot un succes
(verificat cu compare API-ul GitHub). Deploy Hook-ul construiește `main` așa cum e când
pornește build-ul, deci la două merge-uri apropiate primul hook poate construi deja al
doilea commit. Înainte, asta dădea un roșu fals după 4 minute (19 dec 2026) și ținea
pe loc rularea următoare de pe main.

Verificarea live: `scripts/check-live-deploy.mjs` (Node pur, fără toolchain).

## Deploy DOAR via CI

Auto-deploy-ul git al Vercel e **dezactivat** din `vercel.json`:

```json
"git": { "deploymentEnabled": { "main": false } }
```

Astfel CI-ul e singura cale spre producție — fără dublu-deploy și fără cursele
care au ascuns incidentul. Deploy Hook-ul funcționează chiar cu auto-deploy-ul git
dezactivat.

## ⚙️ Setup (o singură dată — TU, în dashboard)

Pipeline-ul e **roșu până faci astea două**:

1. **Creează Deploy Hook în Vercel:**
   Vercel → proiectul `run-lift-landing` → Settings → Git → **Deploy Hooks** →
   creează unul: nume `ci-main`, branch `main`. Copiază URL-ul (formă
   `https://api.vercel.com/v1/integrations/deploy/prj_…/…`).

2. **Adaugă secretul în GitHub:**
   GitHub → repo `run-lift-landing` → Settings → Secrets and variables → Actions →
   **New repository secret**: nume `VERCEL_DEPLOY_HOOK_URL`, valoare = URL-ul de mai sus.

Gata. Următorul push în `main` (sau „Re-run" pe workflow) rulează tot lanțul.

## Dacă ai nevoie de un deploy manual (fallback)

Auto-deploy-ul git e oprit, deci un push singur nu mai publică. Pentru un deploy
manual de urgență (CLI autentificat, director linkat via `.vercel/`):

```bash
vercel --prod --yes
```

## Cum citești un pipeline roșu

- **job „test" roșu** → o verificare a picat (typecheck / test / e2e / garda CSP la
  build). Logul spune exact care. Nu s-a deployat nimic. Pe un PR, merge-ul rămâne
  blocat până trece.
- **„Declanșează deploy-ul" roșu** → lipsește `VERCEL_DEPLOY_HOOK_URL` (vezi Setup).
- **„Verifică pe live" roșu, „Build-ul nou NU e live"** → Vercel n-a terminat/n-a
  reușit build-ul în 4 min. Verifică deploy-ul în dashboard-ul Vercel (build logs).
- **„Verifică pe live" roșu, „CSP live nu permite …"** → `vercel.json` connect-src e
  desincronizat cu `SUPABASE.url` (vezi `ERROR-HANDLING.md`).

## Pragurile automate (linter, cod mort, acoperire)

De la 5 septembrie 2026, pipeline-ul include verificări de lint, cod nefolosit și
acoperire, completate cu verificarea structurii aplicației. Ele rulează
înaintea build-ului și a browserului, ca o încălcare să se vadă în câteva
secunde, nu după cinci minute.

| Comandă | Ce păzește | Cum e calibrată |
|---|---|---|
| `npm run lint` | `oxlint` — greșeli de React și de corectitudine | clichet: `--max-warnings=17` |
| `npm run lint:arch` | granițe de import și structura completă `src/app`, `features`, `shared` | zero toleranță |
| `npm run deadcode` | `knip` — fișiere, exporturi și dependențe nefolosite, în site și în bot | zero toleranță |
| `npm run test:coverage` | acoperirea testelor unitare | praguri în `vitest.config.ts` |

**Lint-ul și acoperirea au praguri de clichet; codul nefolosit și încălcările
structurii trebuie eliminate.**

### De ce `--max-warnings=17` și nu zero

Când `oxlint` a intrat în repo, a găsit 25 de semnalări preexistente — 14 dintre
ele reale (`set-state-in-effect`, `refs` citite în timpul randării,
`exhaustive-deps`), notate în `BACKLOG.md`. Nu sunt regresii și niciuna nu se
vede ruptă azi, dar repararea lor înseamnă schimbări de comportament, iar
refactor-ul care a adus linterul avea contractul opus.

Deci pragul e numărul de azi (17 la 1 ianuarie 2027): **o încălcare NOUĂ pică pipeline-ul**, cele vechi
sunt tolerate până le repară cineva. Când repari una, coboară numărul. Nu-l urca.

### Pragurile de acoperire

Pragurile și valorile măsurate pentru linii, instrucțiuni, funcții și ramuri sunt
în comentariul datat din `vitest.config.ts`. `npm run test:coverage` măsoară codul
web din `src/`, cu testele colocate excluse, și aplică toate cele patru praguri.

U13, finalul refactorului de structură, permite **o singură resetare deliberată**:
după eliminarea testelor duplicate, se măsoară arborele integrat și fiecare prag
se fixează imediat sub valoarea sa măsurată. Comentariul datat păstrează măsurarea
și motivul resetării. Această excepție nu permite coborâri ulterioare sau praguri
ajustate în tăcere pentru a trece un PR. După resetare, clichetul continuă să urce.

Resetarea a fost măsurată pe **13 octombrie 2026**, pe arborele final U13:

| Metrică | Măsurată | Prag |
|---|---:|---:|
| Linii | 84,56% | 84% |
| Instrucțiuni | 82,85% | 82% |
| Funcții | 80,08% | 80% |
| Ramuri | 77,93% | 77% |

Când adaugi teste și acoperirea urcă, **urcă și pragurile** — altfel clichetul
nu se strânge. Când un PR le pică, răspunsul implicit e „scrie testul", nu
„coboară pragul".

Punctele de intrare (`src/app/main.tsx`, `src/app/admin-preview.tsx`) și tipurile
ambientale (`src/app/vite-env.d.ts`) sunt excluse: montează arborele sau declară tipuri. `supabase/functions/` e exclus din toate trei —
e cod Deno, în afara lui `tsconfig.json`.
