# Botul de Telegram al grupului din parc

Botul de prezențe al grupului de antrenament din parc: postează sondajul „vii mâine?" în
grupul de Telegram, scrie fiecare vot în Supabase, trimite adminilor rezumatul de dimineață
și execută comenzile cerute din adminul Run + Lift (sondaj acum, reminder, mesaj în grup,
scoatere din grup).

Rulează pe **Railway**, ca serviciu permanent (webhook + un tic pe minut). Datele stau în
proiectul Supabase `ironworks-gym`, în tabelele grupului din schema `public` — aceleași pe
care le citește și le scrie adminul Run + Lift prin funcțiile `runlift.admin_sala_*`.

```
Adminul Run + Lift ──RPC cu token──▶ runlift.admin_sala_* ──▶ tabelele grupului (public)
                                                                  ▲
Telegram ◀──webhook / sondaje / mesaje──▶ botul (Railway, cheie de service)
```

## De unde vine codul

Mutat **neschimbat** din repo-ul `vladrightjump/parkgym-telegram-bot`, de la commitul
`3c26eb686fa6161a196f1e17956b78371358492d` (23 iulie 2026, „comanda send_message"), cel
deployat atunci pe Railway. Istoria dinainte rămâne în repo-ul acela, care se arhivează la
oprirea gym-app. Planul mutării: `docs/plans/2026-10-03-1107-feat-botul-si-prezentele-in-admin-plan.md`
(U9, KTD4, KTD5).

## Ce face, singur

Un tic pe minut (`node-cron`, la Chișinău) citește setările din `public.bot_config` — editabile
din admin → „Botul de Telegram" — și:

- trimite sondajul în zilele și la ora din setări, pentru antrenamentul de a doua zi;
- trimite rezumatul de dimineață adminilor, în privat;
- trimite reminderul automat cu două ore înainte de antrenament, dacă au confirmat mai puțini
  decât pragul;
- caută zilnic, de la 09:00, membrii fără niciun „Da” în 3 săptămâni cu antrenamente și trimite
  organizatorilor câte o alertă cu butoane (vezi „Alerta de inactivitate”); lunea la 09:05 verifică webhook-ul;
- pe 1 ale lunii, de la 10:00, postează rezumatul lunii trecute (`stats-features.ts`; o singură dată,
  prin `public.bot_announcements`, migrarea `supabase-migration-bot-anunturi.sql`);
- îi întreabă în privat cum a fost pe oamenii aleși din admin, după antrenament, și duce notele
  la organizatori și răspunsurile la membri ([docs/features/dupa-antrenament.md](../docs/features/dupa-antrenament.md));
- golește coada de comenzi (`public.bot_actions`) venite din admin.

Sondajul, rezumatul, reminderul și verificarea de luni judecă ora după minutul în care a pornit
ticul: un tic lent le rulează totuși, o dată și pentru ziua lui, deci pot pleca după minutul lor.
Dacă în minutul acela nu pornește niciun tic (`node-cron` îl sare când întârzie cu 2 secunde sau mai
mult), nu se recuperează.

Un job din cele patru ajuns la decizie la mai mult de 10 minute după pornirea ticului se sare.
Rezumatul și reminderul se sar și când antrenamentul a început cât aștepta ticul; un antrenament
început dinainte de pornirea lui nu le oprește. Fiecare job sărit lasă o linie în jurnal
(`scheduled_job_skipped`) și o alertă organizatorilor.

Când setările nu pot fi citite, cele patru, verificarea de inactivitate și alerta de liniște merg
după ultimele citite de la pornire, comutatorul general inclus. O citire a setărilor care nu
răspunde în 30 de secunde se socotește eșuată, ca să nu țină pe loc citirea zilei și alerta ei. Dacă nu s-a citit nimic de la
pornire, ele nu pleacă (cu ele așteaptă și urările, rezumatul lunar, donațiile, mesajele private
de antrenament, evenimentul și feedbackul), iar organizatorii primesc o singură alertă; nici
sondajul cerut de un organizator nu pleacă atunci. Un job din cele patru al cărui minut trece între
timp nu se mai trimite în ziua aceea. Valorile de rezervă din `lib/config.ts` rămân numai pentru cardul din
Telegram, cât nu s-a citit nimic.

Când baza nu poate fi citită, botul nu presupune nimic despre zi. Rezumatul care nu-și poate citi
datele nu pleacă și organizatorii află că n-a putut fi citit; reminderul (automat sau cerut din
admin) nu trimite nimic în grup. Ticul folosește ultima citire a zilei, dacă există. Ce s-a citit
ultima oară, când a pornit citirea, minutele ratate și șirul de citiri eșuate stau într-un singur
loc, `lib/last-read.ts`; o citire care răspunde târziu nu șterge nimic din ce a venit după ea. Când citirile
antrenamentului de azi eșuează de 5 minute la rând, organizatorii află, o dată pe zi, iar o pană
care trece peste miezul nopții e o singură alertă; una sau câteva cereri pierdute nu trimit nimic.
Dacă un reminder sau un rezumat (și cel pentru un antrenament extra) era de trimis într-un minut în
care ziua nu s-a putut citi, organizatorii află la prima citire reușită din ziua aceea; un restart
sau o zi în care citirile nu-și mai revin pierde mesajul acesta. Verificarea de liniște care nu
poate citi sondajele lasă doar o linie în jurnal și reîncearcă peste 10 minute.

Reminderul automat hotărăște pe citirea lui, făcută atunci, că e momentul: un antrenament mutat cât
ticul nu-l putea citi nu primește reminderul la ora veche, iar la cea nouă îl primește o dată, dacă
ziua se poate citi atunci (altfel află organizatorii). Mai verifică o dată după citirea voturilor,
pe cea mai nouă citire a zilei, așa că două rulări suprapuse trimit un singur reminder. Dacă
Telegram refuză reminderul, organizatorii află o dată și botul nu îl mai trimite singur.

Reminderul și „sondajul acum” cerute din admin sunt pentru antrenamentul care era „mâine” la
momentul cererii, oricât de târziu se citește coada; dacă ziua aceea a trecut sau antrenamentul a
început, nu pleacă, nu se creează nimic și comanda spune de ce.

Pentru o zi pleacă un singur sondaj odată (`jobs/send-poll.ts`). Cine mai cere unul cât primul e pe
drum așteaptă ce se alege de el și nu trimite altul dacă a ajuns sau poate să fi ajuns. Un sondaj
ajuns în grup după ce a fost cerut altul nu e urmat de al doilea; o repetare cerută când sondajul era
deja în grup pleacă, iar cel vechi rămâne. Răspunsul lui Telegram e așteptat 60 de secunde, cu tot cu
pauzele cerute de un 429, și abia atunci cel care a cerut sondajul află ce s-a ales. Ticul așteaptă o
comandă din coadă numai 10 secunde: dacă sondajul tot nu e lămurit, comanda rămâne în așteptare și se
închide când vine răspunsul, așa că adminul nu oferă „Reîncearcă” pentru un sondaj care poate ajunge.
Un 5xx sau niciun răspuns înseamnă „livrare neconfirmată”: organizatorul verifică grupul, sondajul
programat nu reîncearcă, iar o cerere nouă pleacă, deci dacă primul ajunsese în grup sunt două. Un id
pe care baza nu l-a primit e salvat din nou la fiecare tic, numai peste un id mai vechi; după 5
încercări eșuate organizatorii află o dată. Toate se țin minte numai cât rulează procesul.

O comandă din coadă a cărei închidere cade e închisă din nou la ticurile următoare. Dacă rămâne
preluată peste 5 minute („neconfirmat”, de exemplu după o repornire), un „sondaj acum” al cărui
antrenament are id-ul sondajului salvat e închis ca făcut, deci adminul nu oferă „Reîncearcă”, care
ar pune al doilea fără avertisment; „Trimite sondajul acum” poate trimite încă unul, după
avertismentul că primul e în grup.

Botul ține minte ce arată un sondaj din grup (ANULAT sau deschis, ora, locul) numai când Telegram a
primit trimiterea sau editarea. Ticul redesenează sondajul care arată altceva decât ziua, așa că o
anulare sau o mutare făcută cât sondajul se trimitea ajunge și ea în el. O editare refuzată sau
rămasă fără răspuns se reia la ticurile următoare, după `retry_after` când Telegram îl cere; după
trei refuzuri care s-ar repeta (mesaj șters, bot scos din grup) se mai încearcă din jumătate în
jumătate de oră. O copie veche a sondajului, redesenată ANULAT, revine la forma deschisă când ziua e
din nou programată, și când a devenit copie cât editarea ei era pe drum. Se reia și o redesenare ale cărei citiri au eșuat. O editare pornită înaintea
alteia, dar primită de Telegram după ea (cu voturi, oră sau loc mai vechi), se corectează la ticul
următor.

Reminderul automat și rezumatul urmează antrenamentul zilei (ora lui, chiar mutat; și un extra),
nu orarul global. Coada primește și `cancel_session` / `reactivate_session` puse de admin: botul
anunță grupul dacă sondajul zilei e în grup și ziua e încă în starea aceea. Adminul pune comanda în
coadă numai pentru un sondaj cu id salvat, așa că, atât cât un sondaj e pe drum, e în grup fără id
sau a rămas neconfirmat, botul se uită la zi la fiecare tic și anunță singur anularea, apoi și
reactivarea dacă a anunțat anularea, câte o dată (`jobs/day-ops.ts`); `/anuleaza` și `/reactiveaza`
trec prin aceeași cale. `/muta` trimite și el anunțul într-un asemenea caz, numai din comanda
confirmată: baza nu păstrează nimic din care ticul să-l reia, așa că, dacă nu pleacă, organizatorul
citește asta; dacă grupul citise ultima dată „Anulat”, reactivarea pleacă înaintea mutării. După
ce așteaptă sondajul, o comandă confirmată se uită iar la zi: schimbată între timp, nu anunță
nimic și organizatorul citește de ce. Pentru un sondaj neconfirmat, reactivarea spune ziua, ora și
locul, fără să trimită la un mesaj. Un anunț care nu pleacă nu se repetă: rămâne eșuat în jurnal și organizatorii
află. Un motiv scris în admin nu ajunge în anunțul dat așa.
Dacă salvarea id-ului nu răspunde cu un rând, botul recitește ziua; o comandă deja pusă în coadă
rămâne a cozii. Grupul nu primește un al doilea „Anulat” fără un „Reactivat” între ele.
Toate astea stau în memoria procesului. Pentru o zi al cărei rând nu l-a creat el de la pornire și
care n-are sondaj salvat, botul nu spune „n-a plecat”, ci că nu știe (`unsavedPoll` în
`jobs/send-poll.ts`).

O anulare și o
reactivare făcute înainte ca botul să le preia nu lasă nimic în coadă; dacă un vot dintre ele a
redesenat sondajul, ticul următor îl readuce la starea zilei (`jobs/stale-polls.ts`, ținut minte
numai cât rulează procesul).

Webhook-ul (`POST /telegram/webhook`, verificat cu secretul) înregistrează voturile — un cont
necunoscut care votează devine membru pe loc, cu numele din Telegram; un vot pe un antrenament
anulat e refuzat, iar sondajul apăsat se redesenează ca ANULAT (o copie care nu e sondajul salvat își
păstrează butoanele, ca să meargă și după o repornire) —, pune în `telegram_unmatched` pe cine intră în grup fără să fie legat de un
membru și răspunde la `/start`.

## Ce face, la cererea organizatorilor

În conversația privată cu botul, organizatorii (conturile din `TELEGRAM_ADMIN_CHAT_IDS`) conduc ziua
de antrenament: cardul (`/antrenament`), cine vine, anularea, reactivarea, mutarea, antrenamentul
extra, sondajul și reminderul. Fiecare schimbare arată o previzualizare și pleacă după „Confirmă";
rezultatul ajunge în grup, iar acțiunea rămâne în `bot_actions` cu organizatorul. Ghidul de folosire:
`GHID-GRUPUL-DIN-PARC.md`, „Din Telegram". Planul: `docs/plans/2026-10-06-2353-feat-ziua-de-antrenament-din-telegram-plan.md`.

```
chat privat ──▶ webhook ──▶ control.ts (card, întrebări, ciornă) ──▶ day-actions.ts (decizia, pură)
                                                                          │
/admin ──RPC──▶ bot_actions (pending) ──tic──▶ process-commands ──┐       ▼
                                                                  └──▶ day-ops.ts (executorul)
                                                                          ├─▶ training_sessions
                                                                          ├─▶ grupul: sondaj, anunț
                                                                          └─▶ bot_actions (jurnal)
```

**O singură replică.** Previzualizările neconfirmate (ciornele) stau în memoria procesului, 15
minute. Un deploy le pierde (organizatorul apasă din nou); o a doua replică le-ar împărți între
procese și ar cere ciorne în bază.

**Meniul de comenzi** se înregistrează la pornire pentru fiecare organizator și la `/start`-ul lui.
Un organizator nou: id-ul lui intră în `TELEGRAM_ADMIN_CHAT_IDS` pe Railway, apoi apasă `/start`.

## Deploy (Railway)

Merge-ul în `main` e deploy-ul, ca la site — dar doar dacă trec verificările. Serviciul e
descris în cod, în **`.railway/railway.ts`** (Infrastructure as Code, la rădăcina repo-ului):

- serviciul `bot` din proiectul Railway `parkgym-telegram-bot` construiește din
  `vladrightjump/run-lift-landing`, branch `main`, **directorul rădăcină** `/bot`;
- **calea urmărită** `/bot/**`: un commit care atinge doar site-ul nu repornește botul;
- **Wait for CI** (`checkSuites`): deploy-ul așteaptă toate job-urile din
  `.github/workflows/ci-deploy.yml` — pentru bot: teste, build, o pornire reală a `dist/` care
  trebuie să răspundă pe `/health` și compilarea lui `.railway/`;
- builderul `RAILPACK`, cu Node din `engines` (`24.x`, LTS-ul din `.nvmrc`);
- **verificarea de sănătate** `/health`: un deploy care nu pornește nu-l înlocuiește pe cel care merge.
- **`npm start`** pornește Node cu `--network-family-autoselection-attempt-timeout=1000`: implicit,
  Node renunță la o încercare de conectare IPv4/IPv6 după 250 ms, iar de pe Railway (SFO) până la
  Telegram (Amsterdam) conexiunea durează uneori mai mult — de aici veneau erorile `ETIMEDOUT` la ~255 ms.

Fișierul NU e citit la deploy: îl aplică CLI-ul Railway, explicit. Orice schimbare în el
trece prin `railway config plan` (doar citește și arată diferențele) și apoi
`railway config apply`. „Config as Code" (`railway.json`) nu mai e folosit: Railway nu-l mai
citește după 1 decembrie 2026, iar un serviciu nu poate fi condus de ambele.

**Mutarea (U9) e făcută pe 7 octombrie 2026**, cu botul oprit din admin (nicio sarcină programată
nu pleca), prin `railway config apply`. Pașii, pentru o refacere:

**Mutarea (U9), într-o fereastră fără sondaj (vineri–duminică):**

```bash
brew install railway          # CLI ≥ 5.42.1 (motorul IaC e în CLI)
railway login                 # o dată, în browser
railway link                  # proiectul parkgym-telegram-bot, mediul production
railway config plan           # din rădăcina repo-ului
```

Planul trebuie să arate doar schimbările de mai sus pe `service.bot`: sursa (repo, `/bot`,
`checkSuites`), builderul, comenzile, calea urmărită și `/health`. **Nicio ștergere** — nici de
serviciu, nici de variabilă (valorile din Railway sînt `preserve()`). Dacă CLI-ul spune că serviciul e încă
condus de `railway.json` (repo-ul vechi îl are la rădăcină), schimbă întâi sursa din panou
(Settings → Source: acest repo, `main`, rădăcina `/bot`, câmpul „Railway Config File" gol),
apoi rulează din nou `plan`. Când planul e curat: `railway config apply`, apoi verifică
`/health`, jurnalele (planificatorul pornit) și webhook-ul (`getWebhookInfo`). În detaliile
deploy-ului: builder Railpack, Node 24.

Variabile de mediu (pe serviciu, nu în repo): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`,
`TELEGRAM_GROUP_CHAT_ID`, `TELEGRAM_ADMIN_CHAT_IDS`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `TZ=Europe/Chisinau`, `PUBLIC_URL`. `NIXPACKS_NODE_VERSION` nu mai
e citit de Railpack, dar rămâne până la U11: întoarcerea pe repo-ul vechi (al cărui
`railway.json` cere NIXPACKS) are nevoie de el.

**Întoarcere:** sursa serviciului se repune pe `vladrightjump/parkgym-telegram-bot`, `main`,
rădăcina goală (din panou). Domeniul, variabilele și webhook-ul sînt ale serviciului, deci rămân.

**Token nou:** după schimbarea `TELEGRAM_BOT_TOKEN`, webhook-ul se reînregistrează o dată
(`npm run set-webhook`, cu `.env` completat), apoi se verifică cu `getWebhookInfo`.

## Lansarea zilei de antrenament din Telegram (după U9)

Codul e în `main`, dar pleacă împreună cu migrarea `sala_06_ziua_din_telegram`
(`supabase/sql/supabase-migration-sala-ziua-din-telegram.sql`). Aplicată înaintea botului nou,
fiecare anulare din admin ar pune în coadă o comandă pe care botul vechi o raportează ca eșuată.

1. U9 făcut: serviciul construiește din acest repo, iar un ciclu de sondaj a trecut pe el.
2. Repetiția, înaintea merge-ului: botul pornit local cu un token de test, un grup de test și
   `BOT_SCHEDULER=off` (fără planificator și fără coadă: altfel ar goli coada producției), expus
   printr-un tunel HTTPS temporar cu webhook-ul botului de test pe el. Doar pe o dată din 2027:
   cardul, Extra, Mută, Anulează, Reactivează, Renunță. Rândul de test din `training_sessions` se
   șterge apoi, cu acordul lui Vlad.
3. Merge, deploy pe Railway după CI verde, `/health`, `getWebhookInfo`. Adminul nou ajunge pe
   Vercel odată cu merge-ul.
4. **Imediat după**, migrarea prin MCP `apply_migration`, `get_advisors`, instantaneele regenerate,
   migrarea scoasă din `MIGRARI_NEAPLICATE` (`tests/unit/sql/db.ts`) și mutată în tabelul din
   `MIGRATIONS.md` (un PR mic). Între 3 și 4 nu anula nimic din `/admin`: o anulare cu motiv e
   refuzată (funcția live n-are încă `p_motiv`), iar jurnalul acțiunilor din Telegram nu se scrie
   (constrângerea veche; botul doar loghează). În ordinea inversă, botul vechi ar marca eșuat
   fiecare anunț de anulare pus în coadă.
5. Id-ul lui Roma în `TELEGRAM_ADMIN_CHAT_IDS`; Roma apasă `/start`.
6. În producție, fără să atingi grupul: cardul, `/maine`, o previzualizare cu „Renunță", un cont
   care nu e organizator e ignorat; a doua zi, rezumatul are butoane.

## Local

Cu Node 24, din `.nvmrc` (`fnm use` / `nvm use` la rădăcina repo-ului). Pe Node 20, testul
`smoke.test.ts` pică exact cum ar pica botul pe Railway.

```bash
cd bot
npm ci
npm test          # node:test
npm run build     # tsc -> dist/
npm run dev       # tsx watch: webhook pe :3000 + planificatorul
```

Pe baza reală, pornește-l doar cu `BOT_SCHEDULER=off` (vezi „Lansarea", pasul 2).

## Alerta de inactivitate

Zilnic, la primul tic de după 09:00 (ora sălii, sub comutatorul botului), botul caută membrii activi
din grup fără niciun „Da” în ultimele **3 săptămâni care au avut antrenamente** — o pauză nu se
numără. Referința e cea mai recentă dintre ultimul „Da”, intrarea în grup și ultima decizie
„Nu scoate”. Fiecare persoană primește un mesaj propriu, trimis fiecărui organizator, cu trei butoane:

- **Scoate din grup** — trece prin coada obișnuită de scoatere (`kick_member`); rezultatul real apare
  în alertă după executare. Refuzat dacă persoana a confirmat între timp un antrenament sau a ieșit.
- **Amână 1 săptămână** — alerta revine peste 7 zile dacă persoana tot n-a confirmat nimic.
- **Nu scoate** — numărătoarea pornește din nou de la decizie.

Prima decizie câștigă: ambele copii se editează cu decizia și cine a luat-o, iar butoanele dispar.
Administratorii Telegram ai grupului (verificați live) și organizatorii nu primesc alertă. Ciclurile
stau în `public.inactivity_reviews` (migrarea `sala_07_inactivitate`); raportul de luni a dispărut.
Planul: `docs/plans/2026-10-11-2142-feat-alerta-inactivitate-si-istoric-probe-plan.md`.

## Apartenența la grup și scoaterea din chatul privat

`/scoate Nume` caută contul și cere alegere + confirmare, numai organizatorilor.
Observațiile `chat_member` și verificările periodice `getChatMember` alimentează filtrele
„În grup / Ieșiți / Neverificați” din dashboard. Ghidul și ordinea obligatorie de activare
(migrare, bot, UI, webhook): [`docs/features/telegram-membri-reali.md`](../docs/features/telegram-membri-reali.md).

## Antrenamente de probă — activare separată

Fluxul nou rămâne dezactivat implicit. `/start trial_home`, `/start trial_share` și
`/start trial_instagram` deschid conversația privată; persoanele noi sunt salvate în
`trial_prospects`, nu în `members`. `/stop` oprește automatizările pentru prospect,
iar `/start` le reia. Accesul în grup cere **prezență confirmată + răspuns explicit
„Da, vreau să continui”**; numele, rezervarea și confirmarea condițiilor nu acordă acces.

Ordine de livrare (fără activare automată la deploy):

1. Aplică în ordine migrările `sala-probe`, `trial-messages` și `trial-review-fixes` din `supabase/sql/supabase-migration-*.sql` și păstrează `enabled=false`. Aplicate în producție pe 8 octombrie 2026.
2. Livrează botul și adminul. Reînregistrează webhook-ul cu `npm --prefix bot run set-webhook`;
   lista include acum `chat_join_request`, `chat_member`, `message`, `callback_query`.
3. Configurează în admin username-ul real, costul și condițiile reale, ce trebuie adus,
   durata, contactul și un organizator cu `members.is_admin=true` și Telegram ID asociat.
   Acesta trebuie să fi pornit conversația privată cu botul. Comenzile istorice ale
   organizatorilor continuă să folosească `TELEGRAM_ADMIN_CHAT_IDS`.
4. Botul trebuie să fie administrator în `TELEGRAM_GROUP_CHAT_ID`, cu `can_invite_users`.
   Workerul verifică username-ul și drepturile la cel mult cinci minute, inclusiv când
   proba este oprită; adminul nu poate activa fără o verificare recentă. `BOT_SCHEDULER=off`
   oprește și această verificare, și livrarea outbox-ului.
5. Pe **bot/grup/bază de test**, verifică alegere → reminder → prezență → continuare →
   cerere de aderare și apartenență confirmată. Verifică și anularea, o persoană exclusă,
   un link redirecționat și lipsa răspunsului. Activează public numai după această probă.

Workerul citește outbox-ul la minut. Telegram nu garantează livrarea exact o dată:
lease-urile expirate, timeout-urile și mesajele livrate parțial rămân „ambigue” pentru
verificare în admin, fără retrimitere automată. Erorile explicite temporare Telegram
au maximum trei încercări; blocarea botului oprește mesajele participantului.
Corecțiile de prezență invalidează invitațiile în baza de date, iar fiecare cerere de
aderare verifică identitatea, versiunea și eligibilitatea actuale. Botul nu deblochează
niciodată un cont exclus. Dezactivarea oprește automatizările și CTA-ul, păstrând istoricul.

## Mesaje și sondaje libere din privat

Organizatorii autorizați în `TELEGRAM_ADMIN_CHAT_IDS` pot scrie:

- `/mesaj Salut! Ne vedem la antrenament.` — text simplu, maximum 3500 de caractere; păstrează rândurile, fără interpretare HTML/Markdown.
- `/poll Ce preferați? | Alergare | Forță` — sondaj Telegram anonim, un singur răspuns, 2–12 variante distincte. Întrebare: maximum 300 de caractere; variantă: maximum 100. Separatorul `|` delimitează variantele.

Botul afișează grupul configurat și conținutul exact înainte de „Trimite în grup” / „Renunță”. O comandă nouă înlocuiește previzualizarea anterioară pentru aceste două comenzi. Confirmarea este legată de organizator, expiră după 15 minute și nu poate fi folosită de două ori. Ciornele sunt în memorie, pe replica unică; un restart le invalidează. La timeout se raportează livrare neconfirmată: verifică grupul înainte de a repeta comanda.

Sondajele `/poll` nu folosesc tabelele de prezență, iar `/sondaj` rămâne comanda antrenamentului. Publicările se verifică în grup și prin confirmarea privată; nu apar în istoricul acțiunilor din admin. Meniul și `/ajutor` includ comenzile; `/start` reînregistrează meniul organizatorului. Limitele sondajelor respectă [Telegram Bot API](https://core.telegram.org/bots/api#sendpoll).

## Monitorizarea botului în producție

`/health` verifică dacă procesul HTTP răspunde și rămâne verificarea de la deploy.
Monitorul extern folosește `GET /monitoring/status` cu antetul
`Authorization: Bearer <BOT_MONITOR_TOKEN>`. Fără token configurat, ruta răspunde cu
404. Verificarea nu trimite mesaje, nu scrie date și nu apelează Telegram sau Supabase
la fiecare cerere.

### Activare

1. Livrează mai întâi ramura într-un serviciu de test izolat. Folosește un bot, un grup
   și o bază de date dedicate testului.
2. Adaugă în Railway o valoare aleatorie dedicată pentru `BOT_MONITOR_TOKEN`. Păstrează
   valoarea în setările secrete ale serviciului și ale monitorului. La modificarea
   configurației Railway din repo, citește `railway config plan` înainte de aplicare.
3. În Better Stack Uptime, creează o singură verificare HTTPS pentru ruta de monitorizare.
   Adaugă antetul de autorizare la setările cererii. Pornește cu un interval de 60 s,
   confirmare după 120 s și revenire după 60 s. Configurează un e-mail pentru începutul
   și închiderea incidentului, fără notificări paralele către același destinatar.
   Folosește un monitor sau o echipă dedicată dacă rutarea e-mailurilor ar afecta și
   alte servicii. [Configurarea monitorului](https://betterstack.com/docs/uptime/api/create-a-new-monitor/) · [E-mailuri de incident](https://betterstack.com/docs/uptime/integrations/integrating-with-better-uptime/outgoing-emails/).
4. În serviciul de test, verifică un răspuns sănătos, o întrerupere scurtă fără e-mail,
   apoi o eroare care persistă peste prag. Include cazurile în care serverul răspunde
   dar planificatorul nu termină ticul și în care un sondaj rămâne neconfirmat.
   Urmărește un singur e-mail de incident și unul de revenire. Un serviciu de test
   pentru e-mail poate valida notificările separat.
5. După ce codul ajunge în producție, setează secretul separat pentru producție și
   verifică răspunsul 200 cu antetul corect. Activează e-mailurile numai după proba cu
   destinatarul real. Pentru rollback sau schimbarea tokenului, pune întâi monitorul
   în pauză și reia-l după ce cererea autorizată răspunde 200.

### La incident

În Railway → `production` → `bot`, deschide jurnalele de deploy la ora incidentului
și caută `"bot_monitor_status"` sau `"bot_operation_failed"`. Câmpurile `operation`,
`dependency`, `error_code`, `outcome` și `session_date` arată ce a eșuat și la ce
sondaj se referă. Pentru voturi, folosește `update_id` când este prezent. Intervalele
logurilor sunt în UTC, iar programul sondajului este în ora Chișinăului.

| Stare | Ce verifici |
| --- | --- |
| Lipsă răspuns sau 5xx de la Railway | Deploy-ul activ și eventualele reporniri. |
| `starting`, `scheduler_disabled`, `scheduler_stale` | Dacă a trecut primul tic, dacă `BOT_SCHEDULER` e pornit, apoi accesul la setări în Supabase și erorile din tic. Un tic devine vechi după 5 minute. |
| `poll_check_unavailable` | Citirea datelor pentru un sondaj deja scadent. Lipsa citirii nu stabilește dacă Telegram l-a primit. |
| `poll_unconfirmed` | Sondajul nu are dovadă vizibilă de livrare după 10 minute. **Verifică întâi grupul Telegram**, apoi rezultatul `poll.send_message` și eventualul `posted_metadata_unconfirmed`, înainte de a retrimite manual. |
| `schedule_history_unknown` | Un restart după schimbarea setărilor poate ascunde orarul vechi. Verifică orarul și grupul. Această stare apare în jurnale, fără alertă de sondaj ratat. |
| `trial.send_message` cu rezultat `unconfirmed` sau `partial` | Verifică livrarea în ecranul Probe înainte de a retrimite. |

O recuperare înseamnă că verificările trec din nou. Poate însemna și că fereastra
sondajului s-a închis sau că antrenamentul a fost anulat. Monitorul nu testează
livrarea webhook-ului Telegram și nu confirmă primirea mesajelor de probă.

**Codul din mesaj.** Când o acțiune eșuează, organizatorul primește „Nu s-a putut face
acum (cod X)”, iar alertele scriu tot un cod, nu textul erorii. Caută codul în jurnale:
apare în câmpul `ref` al liniei `"bot_operation_failed"`, lângă `operation` și
`error_code`.

**Alertele de livrare.** Botul anunță organizatorii în privat, cel mult o dată pe zi
pentru fiecare tip. Excepție: verificarea webhook-ului la 10 minute anunță din nou în aceeași zi
dacă o problemă reapare după trei verificări la rând fără probleme.

Verificările de 10 minute (webhook-ul și tăcerea de după sondaj) socotesc alerta dată când a ajuns la
cel puțin un organizator. Dacă sigur n-a ajuns la niciunul, o trimite din nou următoarea verificare care
mai găsește problema. Sigur n-a ajuns înseamnă că cererea n-a plecat din bot (conectarea n-a reușit)
sau că Telegram a refuzat-o cu un cod sub 500. O trimitere neconfirmată (Telegram a primit-o poate:
răspunsul s-a pierdut ori e un 5xx) socotește ca ajunsă.

| Alertă | Ce verifici |
| --- | --- |
| „Webhook Telegram: URL greșit” sau „URL lipsă” | `PUBLIC_URL` în Railway, apoi `npm run set-webhook`. |
| „Webhook Telegram: eroare de livrare recentă” | Deploy-ul activ și jurnalele de la ora erorii; Telegram nu ajunge la bot. |
| „Webhook Telegram: coadă la Telegram” | Doar la verificarea de luni: mesaje care așteaptă livrarea. |
| „Botul n-a primit niciun mesaj de la Telegram în 3 ore de la sondaj” | Grupul (au venit voturi?), apoi webhook-ul ca mai sus. |

Pentru o cheie scursă sau compromisă, vezi [`CHEI-SCURSE.md`](../CHEI-SCURSE.md).

## Evenimentul în grup

Când o ediție se deschide la înscrieri, botul o postează o singură dată în grup (09:00–21:00, cu botul
pornit) și ține mesajul la zi. „Vin” deschide conversația privată, unde omul primește linkul personal
spre formular; același lucru face `/eveniment`. O trimitere neconfirmată nu se repetă, iar organizatorii
primesc un mesaj. Are nevoie de [migrarea evenimentului](../supabase/sql/supabase-migration-eveniment-in-grup.sql).
Detalii: [docs/features/eveniment-in-grup.md](../docs/features/eveniment-in-grup.md).

## Contul de pe site din Telegram

`/cont` în privat trimite un buton cu linkul personal spre runlift.md/cont, valabil 10 minute
și o singură dată. Același lucru fac butonul din răspunsul la `/eu` și butonul din postarea de grup.
Comanda nu pornește mesajele despre antrenamente. Botul verifică întâi dacă omul e în grup; dacă
Telegram nu răspunde, folosește ultima stare salvată. Linkul nu se scrie în text sau în loguri.

Un organizator pregătește postarea cu `/cont_grup` și o publică numai după confirmare.

La fiecare minut, botul trimite și deciziile de acces din Conturi către cei fără email. Un mesaj
preluat nu se retrimite, nici după o eroare. Ambele au nevoie de
[migrarea pentru intrarea din Telegram](../supabase/sql/supabase-migration-intrare-telegram.sql).

## Mesaje între organizatori și membri

`/scrie` în privat ia următorul mesaj al membrului și îl duce organizatorilor. Un text scris direct botului pleacă numai
după confirmare. Organizatorii răspund cu butonul **Răspunde**, iar `/mesaje_grup` pregătește postarea cu invitația.
La fiecare minut botul duce și ce s-a scris pe site sau în admin; un mesaj preluat nu se retrimite. Are nevoie de
[migrarea mesaje](../supabase/sql/supabase-migration-mesaje.sql). Detalii: [docs/features/mesaje.md](../docs/features/mesaje.md).

## Feedback și profiluri din Telegram

După [migrarea Supabase](../supabase/sql/supabase-migration-sala-feedback.sql), un organizator
pornește din privat cu `/feedback_grup`. Botul arată grupul și cele două butoane înainte de
confirmare. Invitația se publică doar când organizatorul apasă **Trimite în grup**.

- **Dă feedback** deschide sondajul privat. Membrii îl pot deschide și din meniul de comenzi cu
  `/feedback`. Răspunsurile și comentariile se salvează fără legătură cu profilul Telegram.
- **Completează profilul** deschide `/profil`. Membrul verifică numele și scrie în
  cuvintele lui ce vrea să obțină la antrenament. Cu migrarea nouă, confirmă numele
  complet și poate adăuga data nașterii. Data apare numai în conversația privată și în
  profilul autorizat din admin. Ziua și luna servesc la urări după activarea din `/aniversare`.
- Organizatorii citesc totalurile și comentariile cu `/feedback_rezultate` și profilurile cu
  `/profiluri`. Adaugă un număr după comandă pentru altă pagină. Pentru un profil marcat
  **De legat**, folosește ID-ul Telegram în secțiunea **Membri** din admin.

După [migrarea pentru profilurile Telegram](../supabase/sql/supabase-migration-sala-profil-telegram.sql),
botul înregistrează intrarea din `chat_member` sau din mesajul de serviciu. Telegram trimite
actualizările `chat_member` unui bot administrator abonat la acest tip de eveniment. Un cont
nou primește un link de profil în grup, iar întrebările apar după ce deschide botul în privat.
Botul păstrează o singură invitație per cont și reîncearcă dacă Telegram respinge explicit
trimiterea din cauza limitei de trafic. Pentru un rezultat de livrare incert, persoana poate
deschide `/profil` direct. Sincronizarea periodică reverifică ID-urile deja cunoscute.

Ciornele expiră după 15 minute de inactivitate și se pierd la repornirea procesului. Un membru
poate redeschide formularul din meniu. Formularele cer apartenență la grup la deschidere și la
salvare. Publicarea invitației cere migrarea și administratorul autorizat în bot.

După [migrarea pentru Feedback în admin](../supabase/sql/supabase-migration-sala-feedback-admin.sql),
organizatorul poate confirma o invitație din **Antrenamente → Feedback** pentru grup sau
pentru un membru legat care permite mesaje directe. Botul verifică grupul configurat și,
pentru o trimitere în privat, apartenența actuală a membrului. Invitația din admin deschide
sondajul privat prin butonul **Dă feedback**.

Cu [migrarea pentru mesaje personalizate](../supabase/sql/supabase-migration-sala-feedback-personalizat.sql),
o invitație individuală poate folosi textul scris și previzualizat de organizator. Publicați în
ordinea migrări, bot, apoi admin, ca botul să preia invitațiile personalizate când apar în panou.

Botul preia până la cinci invitații pe minut când `BOT_SCHEDULER` permite procesarea cozilor.
După o întrerupere sau un răspuns Telegram ambiguu, invitația apare neconfirmată în admin.
Verifică dacă mesajul a ajuns înainte de a confirma o invitație nouă.

## Urări aniversare

După publicarea noii versiuni de bot și admin, aplicați
[migrarea pentru aniversări](../supabase/sql/supabase-migration-sala-aniversari.sql)
peste [migrarea de feedback](../supabase/sql/supabase-migration-sala-feedback.sql), în proiectul
Supabase al grupului din parc. Până la migrare, celelalte comenzi și sondaje rămân disponibile.

Membrul controlează urările din comanda privată `/aniversare`. Botul poate folosi ziua și luna
vizibile în profilul Telegram. În **Admin → Membri**, organizatorii pot filtra lista după sursa
datei sau pot vedea pentru cine lipsește data. Pot completa sau corecta data pentru un cont
Telegram legat. Editarea datei nu schimbă opțiunea membrului de a primi o urare.

Sub comutatorul principal al botului, urarea pleacă în grup la 09:00, ora Chișinăului. O pornire
mai târzie poate recupera doar zilele de naștere din ziua în curs. Botul verifică apartenența la
grup și reconfirmă datele importate din Telegram înainte de mesaj. Salvează o singură încercare
pe membru și an. Dacă Telegram nu confirmă livrarea, urarea nu se retrimite automat.
