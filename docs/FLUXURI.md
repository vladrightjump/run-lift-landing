# Fluxurile aplicației — client și admin

Harta tuturor lucrurilor pe care le poate face un om pe site: vizitatorul pe partea publică și
organizatorul în `/admin`. Pentru fiecare flux: ce vede, ce se întâmplă dedesubt, unde stă codul și
ce trebuie să atingi ca să-l schimbi.

> Diagramele sunt Mermaid — se randează direct pe GitHub și în preview-ul Markdown din VS Code.
> Documentul descrie codul de la commit-ul pe care a fost scris (19 sept 2026); secțiunile 3.1 și
> 4.11, despre grupul din parc, sînt din 3 oct 2026 (4.11 actualizată pe 7 oct 2026, cu ziua de
> antrenament din Telegram). Când schimbi un flux, actualizează secțiunea
> lui și tabelul „Unde schimbi ce" de la final.

**Cuprins**

1. [Harta mare](#1-harta-mare)
2. [Client — pagina publică](#2-client--pagina-publică)
   - [2.1 Rutele](#21-rutele)
   - [2.2 Ce ecran vede vizitatorul pe `/`](#22-ce-ecran-vede-vizitatorul-pe-)
   - [2.3 De unde vine configul](#23-de-unde-vine-configul)
   - [2.4 Înscrierea la eveniment](#24-înscrierea-la-eveniment)
   - [2.5 Trei uși spre același formular](#25-trei-uși-spre-același-formular)
   - [2.6 „Anunță-mă la lansare" + confirmarea din email](#26-anunță-mă-la-lansare--confirmarea-din-email)
   - [2.7 Linkurile din emailuri: `/renunt` și `/unsubscribe`](#27-linkurile-din-emailuri-renunt-și-unsubscribe)
3. [Automatizări (fără om la tastatură)](#3-automatizări-fără-om-la-tastatură)
   - [3.1 Botul de Telegram](#31-botul-de-telegram)
4. [Admin — `/admin`](#4-admin--admin)
   - [4.1 Autentificarea](#41-autentificarea)
   - [4.2 Structura ecranului](#42-structura-ecranului)
   - [4.3 Oameni → Participanți](#43-oameni--participanți)
   - [4.4 Oameni → Abonați la anunț](#44-oameni--abonați-la-anunț)
   - [4.5 Comunicare → Trimite emailuri](#45-comunicare--trimite-emailuri)
   - [4.6 Comunicare → Livrare](#46-comunicare--livrare)
   - [4.7 Comunicare → Șabloane](#47-comunicare--șabloane)
   - [4.8 Setup → Evenimentul](#48-setup--evenimentul)
   - [4.9 Setup → Coming Soon](#49-setup--coming-soon)
   - [4.9b Antrenamentul săptămânii (bloc, nu tab)](#49b-antrenamentul-săptămânii-bloc-nu-tab)
   - [4.10 Selectorul de ediție și „+ Ediție nouă"](#410-selectorul-de-ediție-și--ediție-nouă)
   - [4.11 Grupul din parc (botul de Telegram)](#411-grupul-din-parc-botul-de-telegram)
5. [Emailurile: cine le declanșează](#5-emailurile-cine-le-declanșează)
6. [Unde schimbi ce](#6-unde-schimbi-ce)
7. [Neconcordanțe găsite la documentare](#7-neconcordanțe-găsite-la-documentare)

---

## 1. Harta mare

Nu există server propriu. Browserul vorbește direct cu Supabase: citirile publice prin RPC-uri,
scrierile publice prin funcția Edge `submit-form`, adminul prin RPC-uri `admin_*` cu token.
Emailurile pleacă toate prin funcția Edge `send-email` (Resend).

```mermaid
flowchart LR
  subgraph Browser
    V["Vizitator<br/>/ · /inscriere · /despre-noi<br/>/confirmare · /renunt · /unsubscribe"]
    A["Organizator<br/>/admin"]
  end

  subgraph Supabase["Supabase · schema runlift"]
    SF["Edge: submit-form<br/>(Turnstile + validare)"]
    SE["Edge: send-email<br/>(Resend)"]
    RPC["RPC publice<br/>public_config · public_stats<br/>confirm_signup · decline_spot · unsubscribe"]
    ARPC["RPC admin_*<br/>(SECURITY DEFINER + token)"]
    DB[("Tabele<br/>registrations · event_waitlist<br/>launch_notifications · event_config<br/>email_templates · email_log<br/>app_config · admin_events")]
    TRG["Triggere<br/>guard · cap · auto-promote<br/>locuri epuizate"]
    CRON["pg_cron */15 min<br/>maybe_send_reminder()"]
  end

  CF["Cloudflare Turnstile"]
  RS["Resend"]
  OP["Emailul operatorului<br/>(alerte)"]

  V -- formular --> SF
  SF -- siteverify --> CF
  SF -- INSERT cu service key --> DB
  SF -. best-effort .-> SE
  V -- citiri + linkuri din email --> RPC
  RPC --> DB
  A -- token --> ARPC
  ARPC --> DB
  A -- trimiteri, preview, replay --> SE
  DB --- TRG
  TRG -. pg_net .-> SE
  CRON -. pg_net .-> SE
  SE --> RS
  SE -. alert .-> OP
  SE -- log_emails --> DB
```

**Regula de aur:** sursa de adevăr pentru ediție e rândul `published` din `runlift.event_config`.
`src/shared/content/edition.ts` e doar instantaneul de build (primul cadru).

**Grupul din parc** stă alături, nu în harta de mai sus: tabelele lui sînt în schema `public`, iar
singurul „server" din repo e botul de Telegram, pe Railway (`bot/`). Harta lui e în 4.11.

---

## 2. Client — pagina publică

### 2.1 Rutele

`src/app/router.tsx` (TanStack Router) alege componenta după `pathname`; rutele stau în `src/features/*/route.tsx`:

| Cale | Componentă | Ce face | Primește config live? |
|---|---|---|---|
| `/` (orice altceva) | `App` → `ComingSoon` / `Landing` | Pagina principală, cu faze pe ceas (vezi 2.2) | da |
| `/inscriere` | `Inscriere` | Doar formularul — linkul din bio/story/WhatsApp | da |
| `/despre-noi` | `DespreNoi` | Prezentare + formular „anunță-mă" | **nu** (deliberat: zero request-uri la Supabase la încărcare) |
| `/confirmare?token=` | `Confirmare` | Double opt-in pentru lista „anunță-mă" | da |
| `/renunt?token=` | `Renunt` | „Nu mai pot veni" — eliberează locul | da |
| `/unsubscribe?token=` | `Unsubscribe` | Dezabonare de la emailurile în masă | da |
| `/antrenament` | `Antrenament` | Antrenamentul săptămânii + programul Săptămâna 1…N (linkul din cardul „Până atunci", pe ecranul „Ne vedem curând") | **nu** (nu ține de nicio ediție; își cere singur datele) |
| `/admin` | `AdminApp` | Backoffice | da |

`/antrenament` e singura rută cu **shell propriu de build** (`antrenament.html`, rutat din
`vercel.json`). Meta de share se injectează la build, deci un card per pagină cere un fișier per
pagină — altfel linkul antrenamentului ar arăta cardul paginii principale.

Înainte de orice randare, `redirectCanonic` mută vizitatorii de pe `*.vercel.app` (producție) pe
`runlift.md`, cu tot cu cale și parametri.

### 2.2 Ce ecran vede vizitatorul pe `/`

Totul e pe ceas, fără redeploy. Momentele vin din configul publicat
(`useEditionDates` → `src/shared/lib/config.ts`).

```mermaid
stateDiagram-v2
  direction LR
  [*] --> ComingSoon: showComingSoon = true<br/>și acum < launchAt
  [*] --> Landing: showComingSoon = false<br/>sau launchAt a trecut
  ComingSoon --> Landing: ceasul trece de launchAt
  Landing --> CineVine: start − leaderboardLeadHours
  CineVine --> UrmatorulAntrenament: finalul cursei<br/>(start + durata)

  state "Coming Soon<br/>countdown + „Anunță-mă”" as ComingSoon
  state "Landing complet<br/>(înscriere deschisă)" as Landing
  state "Landing „cine vine”<br/>fără formular, participanții sus" as CineVine
  state "Coming Soon „Ne vedem curând”<br/>countdown spre nextEditionAt" as UrmatorulAntrenament
```

- Precedența (`src/features/landing/pages/LandingPage.tsx`): poarta de lansare bate fazele zilei cursei.
- Fazele zilei: `src/shared/lib/usePagePhase.ts` (`pre` → `leaderboard` → `next`).
- În faza „cine vine" aranjarea secțiunilor e fixă (Participanți, Format, Locație), nu din config.
- În faza „landing complet", ordinea și vizibilitatea secțiunilor vin din `config.layout`;
  numerotarea (01, 02…) se derivă din poziție. Secțiunea „Instagram" dispare dacă n-are clipuri.

**Previzualizări prin URL** (se pot combina):

| Parametru | Efect |
|---|---|
| `?preview=soon` | forțează Coming Soon |
| `?preview=landing` | forțează landing-ul complet |
| `?preview=leaderboard` | forțează faza „cine vine" |
| `?preview=next` | forțează „următorul antrenament" |
| `?config=draft` | randează ciorna în locul configului publicat — doar dacă ai token de admin în `localStorage` |

### 2.3 De unde vine configul

```mermaid
sequenceDiagram
  participant P as Pagina
  participant C as EventConfigProvider
  participant S as Supabase

  P->>C: montare
  C-->>P: SNAPSHOT_CONFIG (din build) — primul cadru, fără loading
  loop la 15s + la revenirea pe tab
    alt ?config=draft și token de admin
      C->>S: admin_get_event_config → rândul „draft"
    else normal
      C->>S: rpc public_config()
    end
    S-->>C: document
    C-->>P: re-randare cu configul live (dacă e valid)
  end
  Note over C: Backend căzut → rămâne pe ultimul config bun.<br/>`settled` = primul răspuns a venit (sau a eșuat).
```

Consecință practică: o publicare din admin ajunge în taburile deja deschise în ≤15 secunde, fără
reload. Acțiunile ireversibile (redirectul de pe `/inscriere`) așteaptă `settled`, ca să nu decidă
pe un instantaneu de build vechi.

Cod: `src/shared/lib/useEventConfig.tsx`, `src/shared/content/eventConfig.ts` (forma + parsarea documentului).

### 2.4 Înscrierea la eveniment

Aceeași logică pentru toate cele trei uși (2.5): `src/features/inscriere/hooks/useRegistration.ts`.

**Ce vede omul** — stările panoului de înscriere:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Inchis: cursa s-a terminat<br/>sau deadline trecut<br/>sau locuri + așteptare pline
  [*] --> Formular
  Formular --> Formular: validare client eșuată<br/>(toast + focus pe câmp)
  Formular --> Incarcare: submit valid
  Incarcare --> Succes
  Incarcare --> Eroare
  Incarcare --> Formular: lista de așteptare<br/>tocmai s-a umplut
  Eroare --> Formular: „Reîncearcă”
  Succes --> Formular: „Mai înscrie pe cineva”

  state "Formular<br/>(normal sau „listă de așteptare”)" as Formular
  state "Închis<br/>(ended / reg / full)" as Inchis
```

Modul „listă de așteptare" se activează singur când `locuri rămase ≤ 0` și lista mai are loc.
Locurile vin din `public_stats` (poll periodic, `src/features/inscriere/hooks/useStats.ts`).

**Ce se întâmplă la submit:**

```mermaid
flowchart TD
  S([Submit]) --> V{validate<br/>client}
  V -- invalid --> VE[toast + focus pe primul câmp greșit]
  V -- ok --> AB[antiBot.collect<br/>token Turnstile nou + honeypot + timp pe formular]
  AB -- script blocat / eșec --> E1[Eroare: mesaj anti-bot]
  AB -- ok --> M{locuri<br/>epuizate?}
  M -- nu --> R[submit-form mode=registration]
  M -- da --> W[submit-form mode=waitlist]

  R -- 200 --> OK[Succes: „Te-ai înregistrat”<br/>+ reține numele în localStorage pt. badge „Nou”]
  R -- event_full --> W2[retry automat pe waitlist<br/>cu token Turnstile NOU]
  R -- registration_closed --> E2[Eroare: „Înscrierile s-au închis”]
  R -- 409 --> E3[Eroare: „Există deja o înscriere cu acest email”]
  R -- captcha / rețea / timeout 15s --> E4[Eroare cu mesaj specific]

  W -- 200 --> OKW[Succes: „Ești pe lista de așteptare”]
  W -- waitlist_full --> WF[înapoi la formular<br/>„Lista tocmai s-a umplut”]
  W2 -- 200 --> OKW
  W2 -- waitlist_full --> WF2[înapoi la formular<br/>„Locurile și lista s-au ocupat”]
```

**Ce face serverul** (`supabase/functions/submit-form/index.ts`):

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as submit-form
  participant CF as Cloudflare
  participant DB as Postgres
  participant E as send-email

  B->>F: POST {mode, token, hp, elapsed, data}
  F->>F: mode cunoscut? honeypot gol? elapsed ≥ 3s?
  F->>CF: siteverify(token)
  Note right of CF: token lipsă/invalid → 403<br/>Cloudflare căzut (5xx/429/timeout) → fail-open
  CF-->>F: ok
  F->>F: validare câmpuri (înlocuiește WITH CHECK din RLS)
  F->>DB: INSERT cu service key (fără `editie`)
  Note right of DB: triggere BEFORE INSERT:<br/>forteaza_editia_curenta<br/>registrations_guard → registration_closed / event_full / duplicate_email*<br/>event_waitlist_cap → duplicate_email* / waitlist_full<br/>index unic (email, ediție) → 409<br/>* de la migrarea loc_deja_luat (aplicată la 1 ianuarie 2027), vezi MIGRATIONS.md. De la o_singura_lista (neaplicată), pe o listă plină cine e deja pe ea primește 409, nu waitlist_full
  DB-->>F: rezultat
  F-->>B: status + corp PostgREST propagate neschimbate
  F--)E: registration → {mode: confirm, id}<br/>launch → {mode: info, email}<br/>(fără await, best-effort)
```

După insert, triggerul `semnaleaza_locuri_epuizate` trimite o alertă operatorului când s-a ocupat
ultimul loc (vezi 3).

Detalii anti-bot: `ANTI-BOT.md`. Mesajele de eroare: `mesajPentru()` din `useRegistration.ts`.

### 2.5 Trei uși spre același formular

| Ușa | Unde | După succes |
|---|---|---|
| Secțiunea „Înscriere" | în landing, `RegistrationSection.tsx` | rămâi pe loc, panou de succes |
| Overlay | CTA-urile din `TopBar`/`Hero` → `RegistrationOverlay.tsx` | se închide singur după 3s (orice interacțiune oprește închiderea) |
| Pagina `/inscriere` | `Inscriere.tsx` + `RegistrationForm.tsx` | redirect după 3s spre `/#participanti`, cu banner „Ești înscris — locul X/Y" |

```mermaid
flowchart LR
  subgraph Landing["/ (landing complet)"]
    CTA[CTA „Înscrie-te”] --> OV["Overlay<br/>URL devine /inscriere (pushState)<br/>Back / Esc / fundal = închide"]
    SEC[Secțiunea Înscriere]
  end
  IG[Link din Instagram / WhatsApp] --> INS["/inscriere"]
  INS -- „Coming Soon” activ<br/>sau cursa s-a terminat --> HOME["redirect /"]
  INS -- succes --> RD["3s countdown<br/>(anulat de orice atingere)"]
  RD --> PART["/#participanti<br/>+ SignupBanner (sessionStorage, o singură dată)"]
```

Notă: `/inscriere` **nu** se închide în faza „cine vine" (o oră înainte de start) — rămâne linkul de
dat la fața locului până la deadline-ul real. O închide `useRegistration`, pe deadline.

### 2.6 „Anunță-mă la lansare" + confirmarea din email

Formularul din `ComingSoon` (modal), din `/despre-noi` (inline) și cel scurt de pe homepage
(`EventNotify`), care apare când nu e niciun eveniment anunțat și cere doar prenumele și emailul. Logica comună:
`src/features/inscriere/hooks/useLaunchForm.ts` + `src/features/inscriere/lib/launchForm.ts`. Câmpul `sursa` spune de unde a venit
(`lansare` / `despre-noi`); cel de pe homepage trimite `lansare`.

```mermaid
sequenceDiagram
  actor U as Vizitator
  participant P as ComingSoon / DespreNoi / EventNotify
  participant F as submit-form
  participant DB as launch_notifications
  participant E as send-email (mode=info)
  participant C as /confirmare

  U->>P: nume, prenume, email, telefon (pe homepage doar prenume, email)
  P->>F: mode=launch (+ Turnstile)
  F->>DB: INSERT (ediția = current_launch_edition)
  alt email deja pe listă (409)
    F-->>P: 409
    P-->>U: „Ești deja pe listă” (tratat ca succes)
  else nou
    F-->>P: 200
    P-->>U: „Gata! Verifică emailul”
    F--)E: {mode: info, email}
    E->>E: cooldown 10 min / adresă
    E-->>U: email „confirmare” cu {{link}}
    U->>C: click pe link
    C->>DB: rpc confirm_signup(token)
    C-->>U: confirmat / deja_confirmat / invalid
  end
```

Șablonul folosit e `confirmare` (cu `{{acolade duble}}`). Fără `{{link}}` în text, oamenii n-au cum
confirma.

### 2.7 Linkurile din emailuri: `/renunt` și `/unsubscribe`

Două pagini cu comportament **opus**, deliberat:

```mermaid
flowchart TB
  subgraph R["/renunt?token= — ireversibil"]
    R1[încărcare] --> R2["Pagina de confirmare<br/>(nimic nu se atinge la deschidere —<br/>scanerele de linkuri nu eliberează locuri)"]
    R2 -- „Nu, rămân înscris” --> R0["/"]
    R2 -- „Da, eliberează-mi locul” --> R3[rpc decline_spot]
    R3 --> R4{rezultat}
    R4 -- renuntat --> R5["soft-delete înscriere<br/>→ trigger auto-promote (vezi 3)"]
    R4 -- deja_renuntat / prea_tarziu / invalid --> R6[mesaj corespunzător]
  end
  subgraph U["/unsubscribe?token= — reversibil"]
    U1[încărcare] --> U2[rpc unsubscribe imediat]
    U2 --> U3["dezabonat_la = now()<br/>pe TOATE rândurile cu acea adresă<br/>(registrations + launch_notifications)"]
  end
```

- `prea_tarziu` = ediția nu mai e curentă sau cursa a început.
- Dezabonarea oprește doar emailurile în masă; confirmările tranzacționale pot ajunge în
  continuare.
- Linkul `{link_renunt}` există doar în emailurile către participanți (confirmare, reminder,
  promovare). Paragraful care îl conține se filtrează pentru cine n-are token.

---

## 3. Automatizări (fără om la tastatură)

Lucrurile care se întâmplă singure. Toate trec prin `send-email` și lasă urme în `email_log` și
`admin_events` (tabul „Participanți" → Activitate).

```mermaid
flowchart TD
  subgraph Timp["Pe ceas"]
    CR["pg_cron `runlift_reminder`<br/>*/15 min"] --> MSR["maybe_send_reminder()"]
    MSR --> RS{"pentru fiecare rând din<br/>app_config.reminder_schedule:<br/>activ? în fereastra<br/>[start − offset, +2h]?"}
    RS -- da --> ONCE{"broadcast_once<br/>reminder_ed{N}_h{offset}"}
    ONCE -- prima dată --> BC["send-email mode=broadcast<br/>către toți participanții ediției"]
    ONCE -- deja trimis --> SKIP[nimic]
  end

  subgraph Loc["Când se eliberează un loc"]
    DEL["deleted_at setat<br/>(admin șterge / /renunt)"] --> OUT["rândul lui de pe listă, dacă are, e scos<br/>(migrarea o_singura_lista, neaplicată)"]
    OUT --> AP["trigger auto_promote_from_waitlist"]
    AP --> AP2{"sub capacitate și<br/>cineva pe listă?"}
    AP2 -- da --> AP3["mută primul (FIFO) în registrations<br/>+ admin_events auto_promote"]
    AP3 --> PR["send-email mode=promoted<br/>(șablon bulk_waitlist_promovare)"]
    AP3 --> AL1["alertă operator: promovare"]
    NOU["cineva primește un loc<br/>(site / admin)"] --> OUT2["rândul lui de pe listă e scos<br/>+ admin_events scos_din_asteptare<br/>(aceeași migrare)"]
    COR["admin corectează emailul<br/>unei înscrieri"] --> BACK["rândul scos de editarea greșită se întoarce<br/>dacă lista nu e plină și doar așteaptă (nu promovează)<br/>+ admin_events readus / nereadus"]
  end

  subgraph Alerte["Alerte către operator — escaladeaza()"]
    X1[s-a ocupat ultimul loc] --> AL
    X2[confirmarea n-a plecat] --> AL
    X3[emailul de promovare n-a plecat] --> AL
    AL1 --> AL
    AL["send-email mode=alert<br/>(o singură dată per ediție+tip+cheie)"]
  end
```

Două limite, odată cu migrarea `o_singura_lista` (neaplicată):

- **Locul liber care așteaptă.** Un rând întors după o corectură de email nu promovează pe nimeni.
  O cedare urcă un singur om, deci locul în plus rămâne până la „Promovează” ori până îl ia o
  înscriere de pe site, care trece înaintea listei.
- **Două schimbări de adresă pe aceeași înscriere** arată ca o corectură: rândul vechi de pe listă se
  întoarce, deși poate e același om. La fel cu o greșeală de scriere corectată, urmată de încă o
  schimbare de adresă.

- Orarul reminderelor se editează din admin (4.8 → Remindere). Publicarea scrie orarul în
  `app_config.reminder_schedule`, pe care îl citește cron-ul.
- Pentru a opri **un** reminder: debifează-l în admin și publică. `cron.unschedule` le oprește pe
  toate, ale tuturor edițiilor.
- Armare / inspecție cron: `supabase/sql/supabase-cron-reminder-ARM.sql`. Verificat live
  (18 sept 2026): jobul e activ, `*/15 * * * *`.

### 3.1 Botul de Telegram

Botul (`bot/`, pe Railway) are un tic pe minut (`node-cron`, la Chișinău) și un webhook. La fiecare
tic citește `public.bot_config` — deci o setare salvată din admin intră în vigoare în cel mult un
minut, fără redeploy — și:

```mermaid
flowchart TD
  T["Tic, la fiecare minut"] --> Q["golește public.bot_actions<br/>(comenzile din admin, și cu botul oprit)"]
  T --> C{"bot_config.enabled?"}
  C -- da --> P{"zi + oră de sondaj?"}
  P -- da --> SP["sondajul pentru mâine<br/>(creează rândul din training_sessions)"]
  C -- da --> R{"zi + oră de rezumat?"}
  R -- da --> MS["rezumatul, în privat, la admini"]
  C -- da --> AR{"reminder automat pornit,<br/>cu 2h înainte, sub prag?"}
  AR -- da --> RM["reminderul în grup"]
  W["Webhook Telegram"] --> V["vot → attendance + attendance_log<br/>(cont necunoscut → membru nou)"]
  W --> J["cineva intră în grup → telegram_unmatched"]
  W --> S["/start în privat → membru nou"]
```

Pentru o zi anulată botul nu trimite sondaj. Zilnic, de la 09:00, trimite organizatorilor câte o
alertă cu butoane (Scoate / Amână / Nu scoate) pentru fiecare membru fără „Da” în 3 săptămâni cu
antrenamente; lunea la 09:05 verifică webhook-ul. Detaliile serviciului: `bot/README.md`.

---

## 4. Admin — `/admin`

### 4.1 Autentificarea

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Verificare: există token în localStorage
  [*] --> Login: fără token
  Verificare --> Dashboard: admin_check_token = true
  Verificare --> Login: token invalid (se șterge)<br/>sau API indisponibil (se păstrează)
  Login --> Dashboard: admin_login(user, parolă) → token
  Login --> Login: greșit → mesaj + „shake”
  Dashboard --> Login: „Ieși din cont” (admin_logout)<br/>sau orice RPC → InvalidTokenError
```

Cont unic în `admin_users` (bcrypt), sesiuni în `admin_sessions`. Tokenul stă în `localStorage` pe
aceeași origine — de asta `/?config=draft` știe că ești admin.
Cod: `AdminApp.tsx`, `AdminLogin.tsx`, `adminSession.tsx` (contextul `token` + `onAuthError` +
`showToast` pentru toate taburile).

### 4.2 Structura ecranului

```mermaid
flowchart TB
  TOP["Antet: faza de pe site acum (link spre /) · countdown spre anunț · Ieși din cont"]
  ED["Selector de ediție (curentă / arhivă) · + Ediție nouă"]
  LINIE["Linia de timp a ediției: anunț → înscrieri → remindere → start →<br/>după cursă → ediția următoare. Fiecare nod își spune starea în cuvinte<br/>și poartă acțiunea care-i aparține. Semnalele de atenție dedesubt."]
  SAPT["„În fiecare săptămână”: antrenamentul — pornit/oprit + titlul curent<br/>+ cardul „Grupul din parc” (4.11)"]
  NAV["Navigare pe 3 grupuri (al doilea nivel)"]
  TOP --> ED --> LINIE --> SAPT --> NAV
  NAV --> O["Oameni — „Cine vine?”"]
  NAV --> C["Comunicare — „Ce le scriu?”"]
  NAV --> S["Setup — „Cum arată pagina?”"]
  O --> O1[Participanți]
  O --> O2[Abonați la anunț]
  C --> C1[Trimite emailuri]
  C --> C2["Livrare (badge roșu = nelivrate)"]
  C --> C3[Șabloane]
  S --> S1[Evenimentul]
  S --> S2[Coming Soon]
  NAV --> G["Grupul din parc — „Cine vine la antrenament?”"]
  G --> G1[Prezențe]
  G --> G2[Membrii grupului]
  G --> G3[Analiza prezențelor]
  G --> G4[Botul de Telegram]
```

- Datele (înscrieri, așteptare, jurnal email, activitate) se reîmprospătează periodic:
  `useAdminPolling.ts`. La prima încărcare a activității nu se afișează toast-uri; apoi fiecare
  `auto_promote` sau `scos_din_asteptare` nou aduce un toast (nu și o ieșire prin cedarea locului,
  ca să nu acopere „Anulează” sau anunțul celui care a urcat).
- **Ediție de arhivă** = orice ediție selectată care nu e cea curentă. Butoanele de scriere se
  ascund, iar serverul refuză oricum (`edition_archived`).
- Grupurile și taburile: `src/features/admin/navigatie/adminNavigatie.ts`. Nodurile liniei de timp:
  `src/features/admin/zones/evenimente/reperele.ts` — **singura** listă de repere; faza și semnalele de atenție rămân în
  `src/features/admin/data/stareCurenta.ts`. Randarea: `src/features/admin/components/LiniaDeTimp.tsx`.
- **De ce linia de timp și nu meniul.** Desfășurarea în timp e forma pe care organizatorul o are
  oricum în cap; meniul îl obliga s-o traducă în taburi — reminderele sunt un grup din
  „Evenimentul", lista de înscriși e alt tab, ediția următoare un dialog în al treilea. Panoul
  „Acum" răspundea la aceeași întrebare, dar în două propoziții: restul rămânea de reconstruit.
- **Antrenamentul stă în AFARA liniei**, într-un bloc propriu: nu aparține niciunei ediții, iar pe
  linie ar fi părut un reper al ediției curente și ar fi dispărut odată cu ea. Împărțirea de nivel
  întâi a backoffice-ului e episodic (ediția) față de recurent (săptămâna).

### 4.3 Oameni → Participanți

Codul: `participanti/useParticipanti.ts` (handlerele), `AdminRandAdaugare.tsx`, `AdminAsteptare.tsx`,
`AdminActivitate.tsx`, `DialogPrezenta.tsx`, `AdminCifre.tsx`.

| Acțiune | RPC | Observații |
|---|---|---|
| Caută | — (filtru local) | după nume, telefon, email |
| Adaugă manual | `admin_add_registration` | validare client + garda de capacitate pe server (`event_full`) |
| Editează | `admin_update_registration` | 409 = email duplicat |
| Șterge (cu dialog) → Undo 6s | `admin_delete_registration` → `admin_undelete_registration` | soft-delete; undo readuce **același** rând (aceeași poziție) |
| Prezență (venit / număr / timp) | `admin_set_prezenta` | refuzuri: număr duplicat, număr invalid, timp invalid |
| Export CSV | — (local) | coloanele de prezență la coadă; celulă goală = „nu se știe" |
| Promovează din așteptare | `admin_promote_waitlist` + `send-email mode=confirm` | trimite șablonul „Confirmare (participanți)", **nu** pe cel de promovare automată |
| Șterge din așteptare → Undo | `admin_delete_waitlist` → `admin_undelete_waitlist` | ordinea FIFO se păstrează |

```mermaid
sequenceDiagram
  actor O as Organizator
  participant D as Dashboard
  participant DB as Postgres
  participant E as send-email

  O->>D: Șterge participant (confirmă în dialog)
  D->>D: scoate rândul din listă imediat (optimist)
  D->>DB: admin_delete_registration → deleted_at = now()
  DB->>DB: trigger auto_promote_from_waitlist
  opt există cineva pe listă
    DB--)E: mode=promoted pentru primul din listă
  end
  D-->>O: toast „X a fost șters” + buton Undo (6s)
  opt Undo
    O->>D: Undo
    D->>DB: admin_undelete_registration
    DB-->>D: ok / refuz (ex. locul a fost deja luat)
  end
```

Atenție la combinația „șterge + undo" când lista de așteptare nu e goală: ștergerea a promovat deja
pe cineva, deci undo poate fi refuzat pe capacitate (mesajul vine din `motivUndoEsuat`).

### 4.4 Oameni → Abonați la anunț

Doar citire: lista `launch_notifications` (`admin_list_launch_notifications`), filtrabilă după
ediția de lansare, sursă (`lansare` / `despre-noi`) și text, cu export CSV.
Cod: `AdminLaunchTab.tsx`.

### 4.5 Comunicare → Trimite emailuri

Cod: `AdminEmailTab.tsx` (audiențele din ediția deschisă), `AnuntIstoric.tsx` (anunțul către toți),
`CompunereEmail.tsx` (editorul și previzualizarea, comune celor două),
`emailAudience.ts`, `sendLock.ts`, `anunt.ts`.

```mermaid
flowchart TD
  T[Tabul „Trimite emailuri”] --> AUD{Audiența}
  AUD --> P["Participanți<br/>(ediția selectată)"]
  AUD --> W[Listă de așteptare]
  AUD --> L[Abonați „anunță-mă”]
  AUD --> ALL["Toți de până acum<br/>(anunț ediție nouă)"]
  AUD --> H[Istoric]

  P & W & L --> COMP["alegi șablonul · editezi subiect/text<br/>inserezi variabile · bifezi destinatari<br/>(dezabonații nu se pot bifa)"]
  COMP --> SEND["sendBulkEmail → send-email mode=admin<br/>mesajele gata compuse în client"]
  SEND --> LOCK{"broadcast_once<br/>(ediție + audiență + subiect normalizat)"}
  LOCK -- prima dată --> OUT[trimite + scrie email_log]
  LOCK -- deja trimis --> REF["refuzat: „Difuzarea a plecat deja”<br/>→ „Trimite oricum” emite un jeton nou"]

  ALL --> AN1["previewAnunt: lista o rezolvă SERVERUL<br/>(anunt_recipients, toate edițiile, dedup pe adresă)"]
  AN1 --> AN2[debifezi pe cine să scoți · trimiți un test]
  AN2 --> AN3["trimiteAnunt → send-email mode=anunt<br/>compunere pe server + link de dezabonare per persoană"]
```

Reminderele **nu** se trimit de aici: le trimite cron-ul (3). Butonul manual lângă cron-ul armat ar
fi dus la reminder dublu.

### 4.6 Comunicare → Livrare

Jurnalul `email_log` pentru ediția selectată: fișa per participant (ce comunicare a ajuns, ce nu),
plus lista trimiterilor eșuate.

| Acțiune | Pentru ce | Cum |
|---|---|---|
| Retrimite eșuatele | doar emailurile trimise manual din backoffice | `send-email mode=admin` cu același text |
| Rejoacă prin fluxul lui | confirmări, promovări, anunțuri eșuate | `send-email mode=replay` — reconstruiește mesajul din șablon, nu din jurnal |
| Trimite confirmarea | după ce ai corectat un email greșit | `mode=admin`, șablonul de confirmare, la adresa curentă |

Nicio acțiune de trimitere pe o ediție de arhivă. Cod: `AdminDeliveryTab.tsx`, `deliveryLog.ts`.

### 4.7 Comunicare → Șabloane

Editezi subiectul și textul fiecărui șablon din `email_templates` (`admin_save_email_template`) și
vezi preview-ul HTML randat de server (`send-email mode=preview`). Avertizează (nu blochează) dacă
un reminder n-are `{link_renunt}`. Lista completă, cu cine le declanșează: secțiunea 5.
Cod: `AdminTemplatesTab.tsx`.

### 4.8 Setup → Evenimentul

Ciclul de viață al configului unei ediții. Cod: `AdminEventTab.tsx`, starea
ciornei din `eventTab/useCiornaEveniment.ts`, grupurile din
`src/features/admin/zones/evenimente/eventTab/grupuri/`, validarea din `eventConfigForm.ts`.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Ciorna: „+ Ciornă pentru ediția N+1”<br/>(DialogEditieNoua: 3 câmpuri → mută toate reperele)
  [*] --> Ciorna: „Pornește din publicat” (editează tot)
  Ciorna --> Ciorna: „Salvează” → admin_save_event_config_draft
  Ciorna --> Preview: „Previzualizează” → /?config=draft
  Preview --> Ciorna
  Ciorna --> Publicat: „Publică” = salvează + admin_publish_event_config
  Publicat --> Inlocuit: altă publicare / revenire / Coming Soon
  Inlocuit --> Publicat: „Versiuni anterioare” → admin_restore_event_config

  state "draft" as Ciorna
  state "published" as Publicat
  state "superseded" as Inlocuit
```

Grupurile formularului: **Ediția** (numere, nume, concept) · **Când** (start, deadline, lansare,
următorul antrenament, check-in, durată, „cine vine" cu X ore înainte) · **Unde** (loc, oraș,
coordonate) · **Locuri** (total, listă de așteptare) · **Remindere** (orarul: avans în ore +
șablon + activ) · **Ce arată** (ordinea și vizibilitatea secțiunilor) · **Instagram** (titlul și textul
secțiunii; clipurile au tabul lor, „Clipuri", fiindcă nu țin de ediție).

**Ce face „Publică" pe server** (o singură tranzacție):

```mermaid
flowchart LR
  PUB[admin_publish_event_config] --> V1[event_config_validate]
  V1 --> V2{"secțiunea Înscriere ascunsă<br/>dar deadline-ul în viitor?"}
  V2 -- da --> NO[refuz: registration_hidden_while_open]
  V2 -- nu --> ST["vechiul published → superseded<br/>ciorna → published"]
  ST --> SC["scrie_scalarele_editiei → app_config:<br/>current_event_edition · current_launch_edition<br/>event_capacity · waitlist_capacity<br/>registration_deadline · event_start · reminder_schedule"]
  SC --> LOG[admin_events: config_publish]
```

Din acel moment: site-ul (≤15s), triggerele de capacitate/deadline și cron-ul de remindere citesc
valorile noi. Nimic nu cere deploy: meta de share, injectată la build, nu numește ediția.

Salvarea și publicarea nu sunt o tranzacție comună: dacă publicarea e refuzată, rămâi cu ciorna
salvată și site-ul pe configul vechi. Mesajul spune la ce pas a picat (`refuzCuPas`).

### 4.9 Setup → Coming Soon

Singurul tab cu efect **imediat**, fără ciornă: comutatorul `showComingSoon`, momentul lansării
(`launchAt`, cu presetări „Mâine la 12:00", „Peste o săptămână", „Acum") și ținta
`nextEditionAt`.

```mermaid
sequenceDiagram
  actor O as Organizator
  participant T as AdminComingSoonTab
  participant DB as event_config

  O->>T: comutator + momente
  T->>DB: admin_set_coming_soon(show, launchAt, nextAt)
  DB->>DB: peticește documentul PUBLICAT → event_config_validate
  DB->>DB: vechiul → superseded · INSERT rând nou „published”
  DB-->>T: id nou
  Note over O,DB: Se poate întoarce din „Versiuni anterioare” (4.8)
```

Cod: `AdminComingSoonTab.tsx`.

### 4.9b Programul antrenamentelor (bloc, nu tab)

Se deschide din blocul „în fiecare săptămână", de sub linia de timp — **nu e un tab**, fiindcă nu
e o setare a ediției. Efect **imediat**, fără ciornă.

Ecranul are două jumătăți: **lista programului** (Săptămâna 1…N, cu ↑ ↓, Ascunde/Arată, Șterge)
și **editorul** săptămânii deschise (titlu, text liber, vizibilitate). Butonul de adăugare poartă
numărul deja calculat — „+ Săptămâna 10" — deci numărul nu se tastează nicăieri.

Nu ține de nicio ediție — se editează și între ediții, iar ediția de arhivă nu-l blochează.
Cod: `AdminAntrenamentTab.tsx`; tabelul și RPC-urile:
`supabase/sql/supabase-migration-program-antrenamente.sql`.

Patru reguli le impune **serverul**, nu formularul, fiindcă formularul nu e singura cale spre tabel:

| Regulă | De ce acolo |
|---|---|
| Săptămână vizibilă + corp gol → `workout_empty` | O scriere directă ar fi produs o săptămână goală la un URL tocmai trimis |
| Salvarea care schimbă doar vizibilitatea peticește rândul publicat, nu scrie versiune | Altfel o ascundere-arătare dublă ar fi îngropat editarea reală sub rânduri identice |
| Numărul următor se calculează la server (`max(numar) + 1`) | Două ecrane deschise ar fi putut trimite același număr |
| Mutarea și ștergerea renumerotează, prin interval-tampon | Indexul unic e *parțial*, deci neamânabil: un schimb dintr-un singur `update` pică cu `duplicate key` |

**Numărul e poziția în program, nu un identificator etern.** Mutarea și ștergerea renumerotează,
ca programul să rămână 1…N fără goluri — un program căruia îi lipsește Săptămâna 2 e un program
stricat. Consecința asumată: un `#s5` trimis luna trecută poate să nu mai însemne același lucru.

**Ascunderea NU renumerotează.** Cu Săptămâna 3 ascunsă, publicul vede 1, 2, 4. Numerele
recalculate peste cele vizibile ar fi mutat numărul săptămânii curente la fiecare ascundere.

Versiunile anterioare rămân (`superseded`), poartă numărul săptămânii lor — deci lista e **per
săptămână** — și se pot republica din același ecran. Fără nicio săptămână vizibilă, URL-ul
**răspunde** și spune că nu e nimic publicat — nu dă 404, ca linkurile deja trimise să nu se rupă.

Pe partea publică, `/antrenament` arată în prim-plan săptămâna curentă (cea mai mare vizibilă) și,
sub ea, un `<select>` nativ cu tot programul. Alegerea schimbă cardul pe loc și scrie fragmentul
(`/antrenament#s1`), fără să mai ceară nimic de la server: tot programul vine într-un singur
răspuns (`public_weekly_workouts`). Un fragment care nu corespunde niciunei săptămâni vizibile e
ignorat, iar pagina deschide săptămâna curentă.

### 4.10 Selectorul de ediție și „+ Ediție nouă"

Două lucruri diferite care se confundă ușor:

| | „+ Ediție nouă" (selector, sus) | „+ Ciornă pentru ediția N+1" (tabul Evenimentul) |
|---|---|---|
| RPC | `admin_create_edition` | `admin_save_event_config_draft` + publicare |
| Ce schimbă | `current_event_edition` / `current_launch_edition` = max + 1; **șterge** `registration_deadline` și `event_start` | întregul document al ediției (dată, loc, locuri, secțiuni, remindere) |
| Efect pe site | înscrierile noi intră pe ediția nouă, goală | site-ul trece pe ediția nouă după „Publică" |

Ordinea obișnuită e cea din `GHID-EDITIE-NOUA.md` (ciorna + publicarea). Publicarea scrie oricum
numărul ediției în `app_config`.

### 4.11 Grupul din parc (botul de Telegram)

Fostul gym-app, adus în admin: prezențele, membrii, analiza și botul. Ghidul de folosire, pentru
organizator: **`GHID-GRUPUL-DIN-PARC.md`**. Aici: cum e făcut. Planul și deciziile (KTD1–KTD13):
`docs/plans/2026-10-03-1107-feat-botul-si-prezentele-in-admin-plan.md`.

```mermaid
flowchart LR
  A["Adminul Run + Lift<br/>(aplicație statică, Vercel)"] -- "RPC cu token<br/>Content-Profile: runlift" --> F["runlift.admin_sala_*<br/>(SECURITY DEFINER)"]
  F -- citește și scrie --> T[("public: members · training_sessions<br/>attendance · attendance_log · bot_config<br/>bot_actions · telegram_unmatched")]
  F -- "urma fiecărei scrieri (sala_*)" --> E[("runlift.admin_events")]
  B["Botul<br/>(Railway, bot/, cheie de service)"] -- "tic: orar, coadă, voturi" --> T
  TG["Telegram"] -- webhook --> B
  B -- "sondaje · mesaje · scoateri" --> TG
```

**Datele rămân pe loc.** Nu există o schemă nouă și nici o copie: adminul ajunge la tabelele din
`public` prin funcții `runlift.admin_sala_*`, exact cum ajunge la ale lui din `runlift` (KTD1).
Browserul n-are cheia de service; fiecare funcție începe cu `admin_check_token`. Plățile
(`public.payments`) nu apar în nicio citire.

**Citirile — două, ambele în bloc (KTD2).**

- `admin_sala_date`: tot ce le trebuie celor patru ecrane, dintr-o cerere — setările, membrii (fără
  telefon și email), antrenamentele și răspunsurile din ultimele 800 de zile, conturile nelegate,
  ultimele 30 de comenzi și, separat, ultima scoatere a fiecărui membru (`scoateri`, oricât de
  veche, ca o scoatere eșuată să rămână reîncercabilă). Analiza se calculează în browser (`src/features/admin/zones/antrenamente/statistici.ts`, portat
  din gym-app cu testele lui). Ecranele o reîmprospătează la 15 secunde (`useSala.ts`).
- `admin_sala_rezumat`: doar cât îi trebuie cardului de pe pornire (antrenamentul următor, cu
  `poll_sent`, câți vin și câți nu, plus orarul sondajului).

**Scrierile — câte o funcție îngustă pe acțiune (KTD3).** Fiecare lasă în `runlift.admin_events` un
rând `sala_*` cu numele adminului (`sala_jurnal`). `admin_list_events` nu le întoarce, ca să nu
împingă evenimentele edițiilor afară din „Activitate recentă".

| Funcția | Ce face | Urma |
|---|---|---|
| `admin_sala_set_prezenta` | `yes` / `no` / `clear` pe un antrenament; jurnalul primește sursa `manual` | `sala_prezenta` |
| `admin_sala_seteaza_antrenament` | anulează (creează rândul, cu ora și locul din setări) sau reactivează o zi; cu sondajul în grup și starea schimbată, pune în coadă `cancel_session` / `reactivate_session` (motivul opțional, adminul), ca botul să anunțe grupul (`sala_06`) | `sala_anulare` / `sala_reactivare` |
| `admin_sala_salveaza_config` | orarul, locul, reminderul, textul sondajului; **nu** atinge `enabled` pe un rând existent | `sala_config` |
| `admin_sala_porneste_bot` | comutatorul pornit/oprit (creează rândul de setări dacă lipsește) | `sala_pornire` |
| `admin_sala_comanda` | pune în `bot_actions` o comandă „acum": `send_poll`, `send_summary`, `send_reminder`, `send_message` | `sala_comanda` |
| `admin_sala_scoate_din_grup` | membrul → `cancelled` + comanda `kick_member` | `sala_scoatere` |
| `admin_sala_salveaza_membru` | numele, contul de Telegram, starea, „admin" | `sala_membru` |
| `admin_sala_leaga_cont` / `admin_sala_membru_din_cont` | un cont din `telegram_unmatched` → membru existent / membru nou | `sala_legare` / `sala_membru_nou` |
| `admin_sala_uneste` | delegă la `public.merge_members` (închisă pentru cheia publică) | `sala_unire` |

**Regulile stau pe server**, fiindcă formularul nu e singura cale spre funcții. Clientul le
oglindește doar ca să spună motivul înainte de apăsare (`configBot.ts`, `DialogScoatere.tsx`).

| Regula | Refuzul (`raise exception`) |
|---|---|
| Ore `HH:MM`, zile 0–6 fără dubluri, loc 1–120 caractere, prag 0–999 | `ora_invalida`, `zi_invalida`, `loc_invalid`, `prag_invalid` |
| Titlul sondajului ≤ 80, butoanele ≤ 32 (spațiile albe din jur nu contează; gol = textul de azi) | `text_prea_lung` |
| Adminii grupului și membrii fără Telegram nu se scot | `membru_admin`, `fara_telegram` |
| Un cont de Telegram la un singur membru | `telegram_deja_legat` |
| Sondaj sau reminder „acum" pentru un mâine anulat | `antrenament_anulat` |
| O comandă la fel care încă așteaptă nu se mai pune în coadă (întoarce comanda existentă) | — |
| Mesajul liber: nevid, cel mult 4096 de caractere (limita Telegram) | `mesaj_gol`, `mesaj_prea_lung` |

Fiecare cod are un mesaj în `REFUZURI_SALA` / `MESAJE_REFUZ` (`src/features/admin/zones/antrenamente/api.ts`); un test pică
dacă apare în SQL un cod pe care clientul nu-l știe. O eroare pe care serverul n-o numește ajunge
în monitorizare (`logClientError`), iar la una de rețea toastul spune să verifici înainte să
reîncerci.

**O comandă, de la buton la rezultat (KTD12):**

```mermaid
sequenceDiagram
  participant Adm as Adminul
  participant Fn as admin_sala_comanda
  participant Q as public.bot_actions
  participant Bot as Botul (tic de 1 min)
  participant Tg as Telegram
  Adm->>Fn: cerere cu token
  Fn->>Fn: token, lista închisă, mâine anulat?, una la fel în așteptare?
  Fn->>Q: rând nou, pending
  Fn-->>Adm: id-ul comenzii
  Bot->>Q: la următorul tic citește pending
  Bot->>Tg: execută
  Bot->>Q: done / failed + motivul
  Adm->>Fn: reîmprospătarea (15 s) arată rezultatul
```

**Starea botului** (`stareBot.ts`) se citește din coadă, fără niciun semnal din bot: o comandă în
așteptare de peste 3 minute înseamnă că botul nu rulează. Cu coada goală, ecranul spune doar
„nicio comandă blocată" și ora ultimei comenzi executate.

**Textul sondajului (KTD6).** Coloanele `bot_config.poll_title` / `poll_yes_label` / `poll_no_label`
și `training_sessions.poll_wording` există din `sala_02`. Botul pune textul cu care a plecat
sondajul în `poll_wording` (`{title, yes, no}`) și redesenează din el. Previzualizarea din admin
(`sondaj.ts`) produce textul botului caracter cu caracter; `tests/unit/salaSondajParitate.test.ts`
compară cele două implementări. Titlul din setări e pentru sondajul din ziua dinainte; un sondaj
postat în aceeași zi spune „Antrenament azi", unul postat mai devreme „Antrenament".

**Ziua de antrenament din Telegram** (`docs/plans/2026-10-06-2353-feat-ziua-de-antrenament-din-telegram-plan.md`).
Organizatorii (`TELEGRAM_ADMIN_CHAT_IDS`) dau comenzi în privat; anularea din admin ajunge la
același executor, prin coadă:

```mermaid
flowchart TB
  O["Organizator, chat privat"] -->|"comandă sau buton c:"| C["bot/src/control.ts<br/>card, întrebări, ciornă în memorie"]
  C -->|"Confirmă"| D["bot/src/lib/day-actions.ts<br/>decizia, pură"]
  D --> E["bot/src/jobs/day-ops.ts<br/>executorul"]
  A["Adminul"] -->|"admin_sala_seteaza_antrenament"| Q[("bot_actions<br/>cancel_session / reactivate_session")]
  Q -->|"tic, cel mult un minut"| E
  E --> T[("training_sessions")]
  E --> G["grupul: sondaj redesenat, anunț cu pomeniri"]
  E -->|"rând done / failed, cu organizatorul"| Q
```

Executorul scrie întâi rândul, apoi sondajul, apoi anunțul; un eșec de Telegram nu întoarce
rândul, ci ajunge la organizator și în jurnal (`failed`). Acțiunile din Telegram nu trec prin
coadă: se execută pe loc și lasă în `bot_actions` un rând `cancel_session`, `reactivate_session`,
`move_session`, `add_session`, `send_poll` sau `send_reminder`, cu `payload.sursa = "telegram"`.
Un antrenament mutat își păstrează voturile; votul pe unul anulat e refuzat. Reminderul automat și
rezumatul urmează antrenamentul zilei (`reminderDue`, `summaryDue` în `bot/src/lib/schedule.ts`).

**Unde stă codul.**

| Ce | Unde |
|---|---|
| Ecranele și cardul | `src/features/admin/zones/antrenamente/Ecran*.tsx`; registrul: `adminNavigatie.ts` (grupul `grup`) |
| Logica fără React | `src/features/admin/zones/antrenamente/*.ts` (`model`, `statistici`, `analiza`, `sondaj`, `stareBot`, `configBot`, `mesaj`) |
| Clientul | `src/features/admin/zones/antrenamente/api.ts` (refolosește `rpc` din `src/shared/lib/rpc.ts`) |
| Funcțiile SQL | `supabase/sql/supabase-migration-sala-*.sql`; instantaneele `supabase/schema/runlift.sql` + `sala.sql` |
| Teste | `tests/unit/sala*.test.ts(x)`, `tests/unit/sql/sala.test.ts` (PGlite, pe instantaneu), `tests/e2e/sala.spec.ts` (e2e) |
| Botul | `bot/` (cod), `.railway/railway.ts` (serviciul Railway), job-ul `bot` din `ci-deploy.yml` |
| Ziua de antrenament din Telegram | `bot/src/control.ts`, `bot/src/lib/{sessions,command-parse,day-actions,drafts,organizers}.ts`, `bot/src/jobs/day-ops.ts`; teste în `bot/test/` |

---

## 5. Emailurile: cine le declanșează

Toate șabloanele stau în `runlift.email_templates` și se editează din 4.7.
Variabilele cu **o acoladă** (`{prenume}`, `{data_cursei}`…) sunt ale trimiterilor în masă;
șablonul `confirmare` folosește **două** (`{{link}}`).

| Cheie șablon | Declanșat de | Mod `send-email` | Către |
|---|---|---|---|
| `confirmare` | înscriere „anunță-mă" (submit-form) | `info` | abonatul nou (double opt-in) |
| `bulk_participant_confirmare` | înscriere la eveniment (submit-form); promovare manuală; „Trimite confirmarea" din Livrare | `confirm` / `admin` | participantul |
| `bulk_waitlist_promovare` | trigger auto-promote | `promoted` | cine a urcat de pe listă |
| `bulk_participant_reminder` | cron, după orar | `broadcast` | toți participanții ediției |
| `bulk_participant_reminder_final` | cron, dacă e ales pe un rând din orar | `broadcast` | idem |
| `bulk_participant_reminder_binar` | cron, dacă e ales pe un rând din orar | `broadcast` | idem |
| `bulk_waitlist_anunt` | organizatorul, tabul Emailuri → Listă de așteptare | `admin` | lista de așteptare |
| `bulk_participant_anunt` | organizatorul, tabul Emailuri → Toți de până acum | `anunt` | toți participanții din toate edițiile |
| `event_badge` | capul fiecărui email | — | — |
| `info` | nefolosit (înlocuit de `confirmare`) | — | — |
| — (text fix) | `escaladeaza()` din DB / send-email | `alert` | operatorul (`operator_email()`) |

Fiecare încercare lasă un rând în `email_log` (`log_emails`), vizibil în 4.6.

---

## 6. Unde schimbi ce

| Vrei să schimbi… | Unde | Deploy? |
|---|---|---|
| Data, locul, locurile, secțiunile, orarul reminderelor | `/admin` → Evenimentul → ciornă → Publică | nu |
| Coming Soon on/off, momentul anunțului | `/admin` → Coming Soon | nu |
| Antrenamentul săptămânii, ordinea programului, ce se vede | `/admin` → blocul „în fiecare săptămână” | nu |
| Textul oricărui email | `/admin` → Șabloane | nu |
| Titlul/textul secțiunii Instagram | `/admin` → Evenimentul → Instagram | nu |
| Ordinea/legenda/vizibilitatea unui clip | `/admin` → Clipuri | nu |
| Un clip nou în bandă | `/admin` → Clipuri (link YouTube lipit) | nu |
| Titlul din Google și meta de share (text/imagine WhatsApp/Facebook) | `src/shared/content/meta.ts`, `public/og.png` → build | **da** |
| Proza statică a paginii (texte care nu țin de ediție) | componentele din `src/features/*/components/` | da |
| Ordinea fazelor / când comută pagina | `src/features/landing/pages/LandingPage.tsx`, `src/shared/lib/usePagePhase.ts`, derivatele din `src/shared/lib/config.ts` | da |
| Validarea formularului | `src/shared/lib/validation.ts` **și** `validateEventRow` / `validateLaunchRow` din `submit-form` | da + deploy manual al funcției Edge |
| Mesajele de eroare la înscriere | `mesajPentru()` în `src/features/inscriere/hooks/useRegistration.ts` | da |
| Reguli anti-bot (timp minim, honeypot, fail-open) | `supabase/functions/submit-form/index.ts`, `src/features/inscriere/lib/antiBot.ts` | deploy manual Edge |
| Capacitate / deadline pe server | triggerele `registrations_guard`, `event_waitlist_cap` (citesc `app_config`) | migrare SQL |
| Regula de promovare automată | `auto_promote_from_waitlist()` | migrare SQL |
| Frecvența cron-ului / fereastra de 2h | `supabase-cron-reminder-ARM.sql` / `maybe_send_reminder()` | SQL |
| Un tab nou în admin | `adminNavigatie.ts` (grup + tab), `TabAdmin` din `stareCurenta.ts`, randarea în `AdminDashboard.tsx` | da |
| O acțiune nouă în admin | RPC `admin_*` nou (SQL, cu `admin_check_token`) + wrapper în `src/features/admin/zones/<zona>/api.ts` | da + migrare |
| Un mod nou de formular public | `TABLE` + `validate*` în `submit-form` (altfel slăbești validarea) + `postForm` în `src/features/inscriere/data/api.ts` | da + Edge |
| Orarul, locul, reminderul sau textul sondajului din grup | `/admin` → Botul de Telegram | nu |
| Anularea, mutarea sau un antrenament extra, pentru o singură zi | chatul privat cu botul (`/antrenament`); anularea și din `/admin` → Prezențe | nu |
| O comandă nouă a organizatorilor în Telegram | `bot/src/lib/command-parse.ts` (scurtătura), `bot/src/lib/day-actions.ts` (decizia), `bot/src/control.ts` (cardul) | bot |
| O acțiune nouă pe grupul din parc | funcție `runlift.admin_sala_*` (migrare, cu `admin_check_token` + `sala_jurnal`) + wrapper în `src/features/admin/zones/antrenamente/api.ts` + codul de refuz în `REFUZURI_SALA` (testul pică dacă uiți) | da + migrare |
| Comportamentul botului în Telegram | `bot/src/` → merge în `main`; Railway îl ia după CI verde | da (Railway) |
| Setările serviciului Railway (sursă, cale urmărită, `/health`) | `.railway/railway.ts` → `railway config plan` / `apply` | CLI Railway |
| Versiunea de Node (local, CI, Vercel, Railway) | `.nvmrc` + `engines` din `package.json` și `bot/package.json` | da |
| Un șablon nou pentru reminder | rândul în `email_templates` + `REMINDER_TEMPLATE_KEYS` din `src/shared/content/eventConfig.ts` **+ `TEMPLATES_PERMISE` din `send-email`** (testul pică dacă uiți) | da + Edge + SQL |

Amintiri de proces (din `CI-CD.md` și `MIGRATIONS.md`): merge în `main` = deploy Vercel;
funcțiile Edge **nu** se deployează din CI (`supabase functions deploy … --no-verify-jwt`);
migrările SQL se aplică manual și se notează în `MIGRATIONS.md`.

---

## 7. Neconcordanțe găsite la documentare

Găsite la scrierea documentului și reparate pe 18 septembrie 2026:

1. **Reminderul binar pleca pe textul greșit.** `bulk_participant_reminder_binar` se putea alege
   pe un rând din orar, dar modul `broadcast` din `send-email` nu-l avea în `TEMPLATES_PERMISE`,
   deci trimitea tăcut reminderul obișnuit. În plus, șablonul nici nu exista în producție
   (migrarea `supabase-migration-reminder-binar.sql` era neaplicată). Acum: cheia e permisă,
   șablonul e în DB, iar un test din `tests/unit/edge/sendEmail.test.ts` verifică faptul că
   fiecare cheie din `REMINDER_TEMPLATE_KEYS` pleacă cu textul ei.
2. **Toastul de după „+ Ediție nouă"** cerea editarea lui `edition.ts` și un redeploy, contrazicând
   dialogul de confirmare. Acum trimite spre Setup → Evenimentul.
