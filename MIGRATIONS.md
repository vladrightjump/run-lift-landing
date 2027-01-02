# MIGRATIONS.md — migrările bazei de date

Catalog al migrărilor care ating Run + Lift și botul de Telegram, care împart același proiect Supabase.

> **gym-app (parkgym.fit) nu mai e folosit.** Site-ul e oprit din 25 decembrie 2026. Baza de date
> rămâne: o folosesc site-ul Run + Lift și botul. Mențiunile gym-app de mai jos sunt istorie.

Ultima actualizare: 2 ianuarie 2027.

---

## Context: proiect Supabase PARTAJAT

Proiectul Supabase **`ironworks-gym`** (`whyndrjcezmtajbykeil`, eu-central-1) e folosit de
**site-ul Run + Lift și botul de Telegram**, pe **scheme** separate:

| Schema | Aplicație | Ce conține |
|---|---|---|
| `public` | **bot Telegram** (Railway) + adminul Run + Lift; până pe 25 decembrie 2026 și gym-app | `members`, `payments`, `training_sessions`, `attendance`, `bot_config`, `bot_actions`, … |
| `runlift` | **run-lift-landing** (ACEST repo, Vercel) | `registrations`, `event_waitlist`, `launch_notifications`, `admin_*`, `email_templates`, `app_config`, … |

> **Regulă:** acest repo deține schema `runlift` și, din 3 octombrie 2026, **tabelele grupului de
> antrenament din `public`** (`members`, `training_sessions`, `attendance`, `attendance_log`,
> `bot_config`, `bot_actions`, `telegram_unmatched`, plus funcția `merge_members`): adminul le
> citește și le scrie prin funcțiile `runlift.admin_sala_*`, iar botul de Telegram a intrat în
> repo, în `bot/` (planul `docs/plans/2026-10-03-1107-feat-botul-si-prezentele-in-admin-plan.md`).
> gym-app, care le scria în paralel, e oprit din 25 decembrie 2026. **Restul schemei
> `public` nu se atinge**, iar `payments` rămâne fără ecran și fără export (R21);
> singura schimbare e cine are voie la el (`gym_staff`, mai jos).
> Din 25 decembrie 2026 gym-app e considerat abandonat: migrarea „Accesul gym-app închis” de mai jos
> revocă orice drept al utilizatorilor autentificați pe `members` și `payments`, fără să atingă datele.

Rutarea către `runlift` se face prin headerele PostgREST `Accept-Profile` (GET) /
`Content-Profile` (scriere). Schema trebuie **expusă** în Supabase → Project Settings → API →
Exposed schemas (`public, graphql_public, runlift`).

---

## Ultimul loc îl primește un singur om — 2 ianuarie 2027 (APLICATĂ)

Aplicată în producție pe 2 ianuarie 2027 prin MCP `apply_migration` (`locul_pe_rand`). Sumele `md5` și drepturile au ieșit cele de mai jos. Înscrierile în aceeași clipă nu au fost încercate pe live. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

[Migrarea supabase-migration-locul-pe-rand](supabase/sql/supabase-migration-locul-pe-rand.sql). Doi oameni care se înscriau în aceeași clipă pentru ultimul loc intrau amândoi: `registrations_guard` numără fără să vadă o înscriere încă necomisă, iar lacătul `runlift.liste` era partajat între înscrieri. Pe Postgres 17 local, din 40 de cereri deodată pentru ultimul loc au intrat până la 40.

Acum lacătul se ia exclusiv la orice scriere în cele două liste, deci înscrierile stau la rând. `admin_add_registration` și `admin_undelete_registration` numărau înaintea primei scrieri, deci iau lacătul ele, înaintea numărătorii. Cine vine al doilea primește ce primește oricine la eveniment plin: `event_full`. „+ Adaugă” peste capacitate și „Promovează” trec peste plafon, ca până acum.

Lista de așteptare nu avea defectul: de la `o_singura_lista` orice scriere în ea ia lacătul exclusiv. Înainte de aceea îl avea.

Recreează `liste_pe_rand`, `admin_add_registration` și `admin_undelete_registration`. Nu schimbă și nu șterge niciun rând. Site-ul, funcțiile Edge și botul nu se schimbă, deci oricare ordine între merge și aplicare e sigură.

**Ce costă:** o înscriere singură durează cât dura. Înscrierile simultane se așteaptă una pe alta: pe același Postgres local, cu 8 deodată media a urcat de la 0,6–1,0 ms la 2,8–3,4 ms, iar cu 30 deodată de la 3 ms la 15–20 ms.

**Înainte:** cere `o_singura_lista`, aplicată. `md5(pg_get_functiondef(…))` e `1757f8ca033004191d93b177adf742c1` (`runlift.liste_pe_rand()`), iar pe instantaneu `8ed8393c9176502153eadb64badb87d2` (`runlift.admin_add_registration(uuid, text, text, text, boolean)`) și `82693d3dbd258b18309339c646666341` (`runlift.admin_undelete_registration(uuid, uuid, boolean)`). Dacă live diferă, nu aplica: compară întâi corpurile.

**Aplicare:** MCP `apply_migration` cu numele `locul_pe_rand` și conținutul fișierului, fără `begin`/`commit`.

**Verificare după aplicare:** `md5` devine `f4973659bab50c6b96bb8e5fc287d887` (`liste_pe_rand`), `a3a433d013ea9073f64773695fac4307` (`admin_add_registration`) și `3c7f9bdd13dee073da6acaa0ccd46441` (`admin_undelete_registration`). Drepturile rămân: `liste_pe_rand` numai `postgres`; cele două funcții de admin `postgres`, `anon`, `authenticated` și `service_role`, ca până acum (le păzește tokenul).

**La rularea din nou a altei migrări:**

- `o-singura-lista` **nu se mai rulează după `locul_pe_rand`**: pune la loc lacătul partajat, deci doi oameni pot lua din nou ultimul loc. Dacă a rulat totuși, rulează imediat migrarea aceasta.
- `supabase-migration-soft-delete-registrations.sql`, liniile 191 (`admin_undelete_registration`) și 236 (`admin_add_registration`), recreează cele două funcții de admin fără lacăt. Rulat întreg pe schema de azi, fișierul se oprește la `admin_list_registrations` și tranzacția nu schimbă nimic; blocurile rulate singure trec. După ele, rulează din nou migrarea aceasta.
- `registration-guards` **nu se mai rulează**: readuce `admin_add_registration` cu patru parametri, fără lacăt, pe care migrarea aceasta nu o scoate, și pune termenul de înscriere la 8 august 2026.

`supabase/schema/runlift.sql` nu e o migrare, dar până la regenerare are cele două funcții de admin fără lacăt: nu le lua de acolo decât la întoarcere.

**Întoarcere:** blocul `create or replace function runlift.liste_pe_rand()` din `supabase-migration-o-singura-lista.sql`, rulat singur, apoi `create or replace` pentru cele două funcții de admin cu corpurile din `supabase/schema/runlift.sql` de dinaintea aplicării (adică fără `pg_advisory_xact_lock`). `md5` revine la valorile de dinainte. Nu se pierd date.

## Un om într-o singură listă: participanți sau așteptare — 1 ianuarie 2027 (APLICATĂ)

Aplicată în producție pe 2 ianuarie 2027 prin MCP `apply_migration` (`o_singura_lista`). Sumele `md5`, drepturile și cele patru trigger-e au ieșit cele de mai jos; oameni dublați nu erau. Nicio înscriere nu a fost încercată pe live. Apoi `locul_pe_rand` (mai sus) a schimbat `liste_pe_rand`: **nu rula din nou fișierul acesta**. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

[Migrarea supabase-migration-o-singura-lista](supabase/sql/supabase-migration-o-singura-lista.sql). Locul are întâietate peste tot:

- cine primește un loc (înscris de pe site, adăugat sau readus din admin, promovat, ori cu emailul corectat în admin) iese din așteptare la aceeași ediție;
- cine cedează locul (link de renunțare sau ștergere din admin) iese și el, înainte ca promovarea automată să aleagă următorul. Rândurile deja dublate nu-l mai reînscriu;
- o corectură de email în admin nu e o cedare: rândul scos fiindcă editarea a pus adresa lui pe o înscriere se întoarce când adresa acelei înscrieri e schimbată din nou, la rândul lui vechi (`readus_in_asteptare`). Nu se întoarce dacă organizatorul l-a șters ori dacă omul și-a primit între timp locul cu adresa aceea (înscriere, adăugare, readucere sau promovare). Dacă lista e plină rămâne scos, iar jurnalul o spune (`nereadus_in_asteptare`). Întors, doar așteaptă: întoarcerea nu promovează pe nimeni și nu cere niciun email;
- `admin_undelete_waitlist` refuză cu `duplicate_email` pe cine are loc, și cu `p_force`. Adminul arată fraza de azi („Adresa lui … a fost re-înscrisă între timp…”);
- pe o listă plină, cine e deja pe ea primește 409 cu numele indexului, deci site-ul spune „Ești deja pe lista de așteptare cu acest email.”. Cât evenimentul nu e publicat rămâne `waitlist_full`.

**Un singur lacăt** (`pg_advisory_xact_lock` pe `runlift.liste`), luat pe instrucțiune, deci înaintea oricărui rând, și ținut până la commit: în migrarea aceasta, înscrierea în `registrations` îl ia partajat, orice altă scriere în cele două liste exclusiv. Fără el, înscrierea și promovarea automată se blocau una pe alta (174 din 300 de curse pe Postgres 17 local), iar două scrieri simultane cu același email, una pe fiecare listă, lăsau omul în amândouă. De la `locul_pe_rand` îl ia exclusiv orice scriere, deci și înscrierile stau la rând.

Adaugă funcțiile `registrations_scoate_din_asteptare` și `liste_pe_rand` (fără drept de execuție pentru nimeni), două trigger-e de rând pe `registrations` și câte un trigger de instrucțiune pe `registrations` și `event_waitlist`; recreează `admin_undelete_waitlist` și `event_waitlist_cap`. Rândul de pe listă se șterge logic (`deleted_at`), iar jurnalul primește `scos_din_asteptare`, cu `nume`, `email` și `editie`, deci ștergerea la termen îl anonimizează ca pe celelalte. Migrarea nu schimbă și nu șterge niciun rând.

**Ce se vede în plus:** pe o listă plină, cine scrie emailul altcuiva aude că e deja pe listă. Cât mai e loc pe listă, aude asta și azi.

**Limite cunoscute:**

- **Locul liber care așteaptă.** Dacă un loc s-a eliberat cât rândul era scos, rândul întors așteaptă lângă el. O cedare urcă un singur om (primul de pe listă), deci locul în plus rămâne până la „Promovează” ori până îl ia o înscriere de pe site, care trece înaintea listei.
- **Două schimbări de adresă pe aceeași înscriere.** Sistemul nu deosebește o greșeală de o schimbare voită. Dacă adresa unei înscrieri e schimbată pe una aflată în așteptare (același om, două adrese) și apoi schimbată din nou, rândul vechi se întoarce. La fel când o înscriere are o greșeală de scriere, corectura scoate din așteptare adresa bună, iar adresa mai e schimbată o dată.

**Înainte:** `md5(pg_get_functiondef(…))` e `1aac752f05988d3390298b35ff4b6bc7` (`runlift.admin_undelete_waitlist(uuid, uuid, boolean)`, din instantaneu) și `1cc89926b8d57869b52bb1d6397220e5` (`runlift.event_waitlist_cap()`, după `loc_deja_luat`). Dacă live diferă, nu aplica: compară întâi corpurile.

**Aplicare:** MCP `apply_migration` cu numele `o_singura_lista` și conținutul fișierului, fără `begin`/`commit`. Cere `loc_deja_luat`, aplicată. Funcțiile Edge și botul nu se schimbă. Oricare ordine între merge și aplicare e sigură:

- **site nou, migrare neaplicată:** totul rămâne ca azi;
- **migrare aplicată, site vechi:** regulile lucrează, dar „Activitate recentă” nu arată `scos_din_asteptare`.

**Verificare după aplicare:** `md5` devine `0fc43c63b1862a2fa9912b24940fa73a` (`admin_undelete_waitlist`), `f132963eded57dc0608baaecb77c45c1` (`event_waitlist_cap`), `2ceb205705b8581a3c56a39b615573af` (`registrations_scoate_din_asteptare`) și `1757f8ca033004191d93b177adf742c1` (`liste_pe_rand`). Drepturile celor două funcții recreate rămân; celelalte două au numai `postgres`. Interogarea de mai jos întoarce patru rânduri: `event_waitlist_pe_rand_trg`, `registrations_asteptare_loc_trg` (singurul amânat), `registrations_asteptare_renuntare_trg` și `registrations_pe_rand_trg`.

```sql
select tgname, tgenabled, tgdeferrable, tginitdeferred from pg_trigger
 where tgname like 'registrations_asteptare%' or tgname like '%\_pe_rand_trg' order by 1;
```

**Oamenii dublați azi** (la eveniment și pe lista lui) se numără, nu se schimbă:

```sql
select w.editie, count(*) as randuri_dublate, count(distinct lower(w.email)) as oameni
  from runlift.event_waitlist w
 where w.deleted_at is null
   and exists (select 1 from runlift.registrations r
                where r.editie = w.editie and r.deleted_at is null and lower(r.email) = lower(w.email))
 group by w.editie order by w.editie;
```

**La rularea din nou a altei migrări:** `undo-waitlist` și `loc-deja-luat` pun la loc corpurile vechi. După ele nu rula tot fișierul acesta, ci numai blocurile `create or replace function` pentru `admin_undelete_waitlist` și `event_waitlist_cap`, care nu ating `liste_pe_rand`.

**Întoarcere:** `drop trigger registrations_asteptare_loc_trg on runlift.registrations;`, `drop trigger registrations_asteptare_renuntare_trg on runlift.registrations;`, `drop function runlift.registrations_scoate_din_asteptare();`, `drop trigger registrations_pe_rand_trg on runlift.registrations;`, `drop trigger event_waitlist_pe_rand_trg on runlift.event_waitlist;`, `drop function runlift.liste_pe_rand();`, apoi `create or replace` pentru `admin_undelete_waitlist` cu corpul din `supabase/schema/runlift.sql` și pentru `event_waitlist_cap` cu blocul din `supabase-migration-loc-deja-luat.sql`. Rândurile deja scoase din așteptare și neîntoarse rămân scoase; se găsesc în jurnal, cu `tip = 'scos_din_asteptare'`. Întoarcerea scoate și trigger-ele de care depinde `locul_pe_rand`, deci readuce defectul ultimului loc.

## Cine are deja loc nu mai ajunge pe lista de așteptare — 1 ianuarie 2027 (APLICATĂ)

Aplicată în producție pe 1 ianuarie 2027. După aplicare, `md5(pg_get_functiondef(…))` e `38aa53666e7182ba2f8491cb9468b4c3` (`registrations_guard`) și `1cc89926b8d57869b52bb1d6397220e5` (`event_waitlist_cap`), iar drepturile sunt neschimbate. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

[Migrarea supabase-migration-loc-deja-luat](supabase/sql/supabase-migration-loc-deja-luat.sql) recreează `registrations_guard()` și `event_waitlist_cap()`. Cine are deja loc primește `duplicate_email` (409):

- la înscriere, când evenimentul e plin: în loc de `event_full`, deci site-ul nu-l mai mută pe lista de așteptare. Cu locuri libere îl oprește indexul de unicitate, ca până acum; după termen rămâne `registration_closed`;
- pe lista de așteptare, cât evenimentul e publicat: la eveniment plin, cu locuri libere și după termen (serverul nu aplică termenul pe listă, doar site-ul ascunde formularul), iar cu lista plină înaintea lui `waitlist_full`.

Cât evenimentul nu e publicat (`public_config()` e null), lista răspunde ca înainte: `registration_closed`, sau `waitlist_full` dacă e plină. Nu atinge niciun rând. Celelalte răspunsuri rămân.

**Ce se vede în plus:** cine scrie emailul altcuiva aude că are deja o înscriere și la eveniment plin, nu doar cât mai sunt locuri libere, ca azi. Printr-o cerere directă pe lista de așteptare, și după termen.

**Înainte:** `md5(pg_get_functiondef(…))` pe instantaneu e `79e653399b60f57725b166e17e75c1a1` (`runlift.registrations_guard()`) și `58ac86938558bd6dcabafb9dd929753a` (`runlift.event_waitlist_cap()`). Dacă live diferă, compară corpurile cu `supabase/schema/runlift.sql` înainte de orice.

**Aplicare:** migrarea, prin MCP `apply_migration` (`loc_deja_luat`), fără `begin`/`commit` din fișier. Funcțiile Edge nu se schimbă. Site-ul se schimbă (panoul de eșec), dar oricare ordine între merge și aplicare e sigură. Între ele:

- **site nou, migrare neaplicată:** cine are loc poate ajunge încă pe lista de așteptare (la eveniment plin sau printr-o cerere directă), ca azi. Cu locuri libere citește „Există deja o înscriere cu acest email.” și pe ecranul care rămâne. Cine e doar pe listă citește „Ești deja pe lista de așteptare cu acest email.”; la fel, până la aplicare, cine e deja dublat (cu loc și pe listă) când evenimentul e plin;
- **migrare aplicată, site vechi:** cine are loc nu mai ajunge pe listă și vede „Există deja o înscriere cu acest email.” în toast, dar panoul rămas îi spune să verifice conexiunea și să încerce din nou. Cine e doar pe listă citește în toast fraza despre înscriere, ca azi.

**Verificare după aplicare:** `md5` devine `38aa53666e7182ba2f8491cb9468b4c3` (`registrations_guard`) și `1cc89926b8d57869b52bb1d6397220e5` (`event_waitlist_cap`). Proba, care nu lasă nimic în bază, trebuie să se oprească cu `duplicate_email` (cât evenimentul e publicat și există cel puțin o înscriere la ediția curentă):

```sql
begin;
insert into runlift.event_waitlist (nume, telefon, email, acord)
select nume, telefon, email, true from runlift.registrations
 where editie = runlift.current_event_edition() and deleted_at is null limit 1;
rollback;
```

**Rândurile deja dublate** (la eveniment și pe lista lui) se numără, nu se schimbă:

```sql
select w.editie, count(*) as randuri_dublate, count(distinct lower(w.email)) as oameni
  from runlift.event_waitlist w
 where w.deleted_at is null
   and exists (select 1 from runlift.registrations r
                where r.editie = w.editie and r.deleted_at is null and lower(r.email) = lower(w.email))
 group by w.editie order by w.editie;
```

**La rularea din nou a altei migrări:** `registration-guards`, `soft-delete-registrations` și `undo-waitlist` pun la loc corpurile vechi; după ele, rulează din nou migrarea aceasta. Pentru `registration-guards` și `soft-delete-registrations`, citește întâi „Ultimul loc îl primește un singur om” (mai sus).

**Întoarcere:** `create or replace` pentru cele două funcții cu corpurile din `supabase/schema/runlift.sql` de dinaintea aplicării (adică fără blocurile `if exists … duplicate_email`).

## O comandă preluată de bot nu se mai șterge — 1 ianuarie 2027 (APLICATĂ)

**Aplicată pe 1 ianuarie 2027** pe baza live: `md5` a trecut de la `0a1edf474832846a62d68be689c92d46` la `f729e06593ca244e0965576412cd28c4`, cu drepturile neschimbate.

[Migrarea supabase-migration-sala-comanda-preluata](supabase/sql/supabase-migration-sala-comanda-preluata.sql) recreează `admin_sala_seteaza_antrenament`. Anularea sau reactivarea șterge comanda opusă numai dacă botul n-a preluat-o (`claimed_at is null`). Până acum ștergea și un rând preluat, nu mai punea comanda nouă, iar grupul rămânea cu anunțul vechi. Două comenzi opuse nepreluate se anulează tot reciproc, dar grupul nu mai primește nimic numai când știe sigur starea zilei. Altfel comanda nouă intră în coadă. Semnătura, drepturile, jurnalul și refuzurile rămân; nu atinge tabele sau date.

**Când tace:** nicio comandă a zilei nu e preluată și neîncheiată, iar în plus una din două:

- ultimul lucru ajuns sigur în grup, după tot ce spunea altceva, arată aceeași stare ca noua comandă („anunțat" din coadă sau „ok" din Telegram);
- nimic din ce a putut ajunge în grup de la trimiterea sondajului nu spune contrariul, iar ziua s-a întors la starea de atunci.

Sondajul, reminderul, mutarea și adăugarea spun că antrenamentul are loc. După ele, o anulare urmată de reactivare înainte de tic tace, iar o reactivare urmată de anulare se anunță. Se numără comenzile organizatorilor din Telegram, sondajul și reminderul cerute din admin, și anunțurile eșuate, care pot fi totuși în grup.

**Nu se văd**, deci pentru ele grupul poate rămâne cu altă stare; toate cer o schimbare în bot:

- reminderul automat și mesajul liber din admin nu lasă rând cu dată în `bot_actions`;
- o comandă din Telegram care a trimis mesajul, dar încă nu și-a salvat rândul (sau nu l-a mai putut salva);
- botul citește starea, apoi trimite: o schimbare din Telegram între cele două e urmată de mesajul vechi.

**Acceptat:** un anunț în plus, când din coadă nu se poate ști ce a aflat grupul. De exemplu: botul are o comandă a zilei preluată și neîncheiată; un anunț opus a ieșit eșuat; se reactivează o anulare pe care botul tocmai a sărit-o. Un mesaj în plus e mai bun decât unul lipsă.

**Legătura cu botul:** funcția citește rezultatele scrise de el. „anunțat” (`queuedNotice` din `bot/src/lib/day-actions.ts`) și „ok” (`execute` din `bot/src/jobs/day-ops.ts`) înseamnă că grupul a aflat; un rezultat care începe cu „depășită” înseamnă că botul n-a trimis nimic. Dacă textele se schimbă acolo, se schimbă și aici. Un rezultat necunoscut duce la un anunț în plus, nu la tăcere.

**Ordinea:** oricând, înainte sau după merge. Site-ul și botul nu se schimbă. Cere coloanele `claimed_at` din `bot_siguranta`, aplicată pe 25 decembrie 2026, și `poll_recorded_at` din `sala_09_analiza_sondaje`, aplicată.

**Înainte de aplicare:** `select md5(prosrc) from pg_proc where oid = 'runlift.admin_sala_seteaza_antrenament(uuid,date,boolean,text)'::regprocedure;` trebuie să întoarcă `0a1edf474832846a62d68be689c92d46`, corpul din instantaneu. Altceva înseamnă că funcția live s-a schimbat: nu aplica, compară întâi.

**Aplicare:** MCP `apply_migration` cu numele `sala_comanda_preluata` și conținutul fișierului.

**Verificare după aplicare:** interogarea de mai sus întoarce `f729e06593ca244e0965576412cd28c4`, iar `select proacl from pg_proc where oid = 'runlift.admin_sala_seteaza_antrenament(uuid,date,boolean,text)'::regprocedure;` arată `anon`, `authenticated` și `service_role`, ca înainte.

**Întoarcere:** blocul `create or replace function runlift.admin_sala_seteaza_antrenament` din `supabase-migration-sala-ziua-din-telegram.sql`, rulat singur. `md5` revine la valoarea de dinainte. Nu se pierd date.

**La rularea din nou a altei migrări:** după `sala-ziua-din-telegram`, rulează din nou și migrarea aceasta. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Accesul la membri și plăți, numai pentru conturile numite — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-gym-staff](supabase/sql/supabase-migration-gym-staff.sql) creează `public.gym_staff` și înlocuiește politicile prin care orice cont Supabase Auth citea și schimba `members` și `payments`. Cheia publică pierde și drepturile directe pe cele două tabele și pe `monthly_summary`. Botul și `/admin` nu se schimbă.

**La aplicare:** cele două conturi de test ale gym-app au fost șterse întâi, deci în listă au intrat numai cele două conturi ale organizatorilor. Înaintea ei, `gym_staff_copie_siguranta` a copiat în schema `gym_staff_copie_20261225` tabelele `members` (43 de rânduri) și `payments` (16), politicile și drepturile vechi. Copia a fost ștearsă pe 27 decembrie 2026, cu acordul organizatorului, prin `gym_staff_sterge_copia`, după ce s-a verificat că e identică cu originalele. O copie întreagă a bazei se face după [ghid](GHID-COPIE-BAZA.md).

**Verificat după aplicare:** cele două conturi citesc și pot schimba tot, un cont din afara listei nu vede nimic, cheia publică primește 401 pe ambele tabele și pe `monthly_summary`, iar datele erau identice cu copia. `get_advisors`: nicio clasă nouă.

**Un cont nou:** `insert into public.gym_staff (user_id) select id from auth.users where email = '…';`. Scoaterea: `delete` din același tabel.

**Întoarcere:** `create policy "Authenticated write members" on public.members for all to authenticated using (true) with check (true);`, la fel pentru `payments`, apoi ștergerea politicilor `Gym staff …`.

**Ce nu acoperă:** ecranele gym-app care folosesc cheia de service (vezi `BACKLOG.md`). Activarea conturilor cere în continuare închiderea completă a celor două tabele, la oprirea gym-app.

## Zile de naștere scrise din Oameni — 28 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-oameni-zile](supabase/sql/supabase-migration-oameni-zile.sql) adaugă tabelul `runlift.registration_birthdays` (data scrisă de organizator pentru cine a fost doar la evenimente) și funcția `admin_oameni_zi_nastere(uuid, uuid[], uuid, jsonb, integer, integer, integer)`, care cere sesiune de admin. Pentru un membru, funcția cheamă `admin_sala_set_birthday` și pune și anul în `birth_date`; nu pornește urările. Recreează `admin_oameni`, care întoarce în plus data organizatorului, anul și membrii cu urările pornite.

**Ordinea:** migrarea, apoi merge-ul. Site-ul de dinainte merge și cu funcția nouă. După o rulare din nou a migrării `oameni`, rulează din nou și migrarea aceasta.

**Întoarcere:** întâi site-ul de dinainte, apoi `admin_oameni` din `supabase-migration-oameni.sql`, apoi `drop function runlift.admin_oameni_zi_nastere(uuid, uuid[], uuid, jsonb, integer, integer, integer); drop table runlift.registration_birthdays;`. Se pierd datele scrise pentru cei din afara grupului; cele ale membrilor rămân.

## Mesaje între organizatori și membri — 28 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-mesaje](supabase/sql/supabase-migration-mesaje.sql) adaugă tabelul `runlift.member_messages`, funcțiile botului (`telegram_message`, `claim_member_message`, `member_message_delivered`, `telegram_message_reply`) și ale adminului (`admin_messages`, `admin_send_message`, `admin_message_done`). Mută în el notele de după antrenament, apoi șterge `training_notes`, `claim_note_message`, `telegram_note_reply` și `admin_note_reply`. Schimbă `save_training_answer`, `admin_training_feedback` și `account_training_feedback`, iar punctual, peste corpul din producție, `account_dashboard`, `admin_noutati` și `admin_sala_uneste`; se oprește fără nicio schimbare dacă un corp nu e cel așteptat. [Cum funcționează](docs/features/mesaje.md).

**Ordinea:** `intreaba-in-privat`, apoi migrarea aceasta, apoi merge-ul (site-ul și botul). Între migrare și merge, botul vechi scrie o eroare în jurnal la fiecare minut, iar un răspuns la o notă nu se salvează. Paginile deschise înainte merg mai departe.

**Înainte de aplicare:** `select count(*) from runlift.training_notes;`. Pe 27 decembrie era `0`; dacă nu mai e, notele trec în conversație cu răspunsurile lor.

**Verificare după aplicare:** `member_messages` are RLS activ și nu poate fi citit de `anon`, `authenticated` sau `service_role`; `anon` nu poate chema `telegram_message` și `claim_member_message`; `/cont`, noutățile din admin și Membrii grupului se deschid ca înainte.

**La rularea din nou a altei migrări:** după `profil-dashboard`, `intrare-telegram` sau `oameni`, rulează în ordine `dupa-antrenament`, `intreaba-in-privat` și migrarea aceasta. După `admin-noutati` ajunge migrarea aceasta.

**Întoarcere:** întâi site-ul și botul de dinainte. Apoi, din `account_dashboard`, `admin_noutati` și `admin_sala_uneste` se scot rândurile adăugate, se rulează din nou `dupa-antrenament` și `intreaba-in-privat`, apoi `drop function` pentru cele 13 funcții din lista de drepturi a migrării și `drop table runlift.member_messages`. Se pierd conversațiile.

Aplicată în producție pe 28 decembrie 2026 prin MCP `apply_migration` (`mesaje`), fără `begin`/`commit` din fișier, înainte de merge, cu `training_notes` gol. Verificat după aplicare: cele 16 funcții sunt identice cu fișierul, tabelul are RLS activ și nu poate fi citit de niciun rol public, funcțiile botului pot fi chemate numai de `service_role`, iar nicio funcție nu mai pomenește `training_notes`. `md5(pg_get_functiondef(…))` înainte: `aa64bd1142d11f0d11e379c7fe3e2f0b` (`account_dashboard`), `5fa9744fd0cfae9ca3a1c73c5f5de85c` (`admin_noutati`) și `7caedf9702225dc412ab0ab5dae1aaad` (`admin_sala_uneste`). Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Întrebarea de după antrenament, în privat — 28 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-intreaba-in-privat](supabase/sql/supabase-migration-intreaba-in-privat.sql) mută întrebarea din grup la oamenii aleși. Adaugă `public.bot_config.training_feedback_all`, tabelele `runlift.training_asks` și `training_ask_people`, funcția botului `claim_training_ask` și ale adminului `admin_training_asks`, `admin_training_auto`, `admin_ask_training`. Șterge `claim_training_question` și tabelul `training_questions`, gol cât întrebarea n-a pornit niciodată. Schimbă `save_training_answer` și `account_training_feedback`, scoate setarea din `admin_sala_salveaza_config` și adaugă un pas în `admin_sala_uneste`. [Cum funcționează](docs/features/dupa-antrenament.md).

**Ordinea:** migrarea, apoi merge-ul (site-ul și botul), cu întrebarea automată oprită. Între ele, botul vechi scrie o eroare în jurnal la fiecare minut; nimic altceva nu se schimbă.

**Înainte de aplicare:** `select count(*) from runlift.training_questions;` întoarce `0`, iar `select training_feedback from public.bot_config;` întoarce `false`.

**Verificare după aplicare:** cele două tabele noi au RLS activ și nu pot fi citite de `anon`, `authenticated` sau `service_role`; `anon` nu poate chema `claim_training_ask`; Setări bot se salvează ca înainte.

**La rularea din nou a altei migrări:** după `dupa-antrenament` sau `oameni`, rulează din nou și migrarea aceasta.

**Întoarcere:** întâi `update public.bot_config set training_feedback=false where id=1;`, pentru că botul vechi citește aceeași setare ca „întreabă în grup”. Urmează site-ul și botul de dinainte, apoi `drop function runlift.claim_training_ask(), runlift.admin_training_asks(uuid), runlift.admin_training_auto(uuid,boolean,uuid[]), runlift.admin_ask_training(uuid,uuid,uuid[]);`, scoaterea celor două rânduri despre `training_asks` și `training_ask_people` din `admin_sala_uneste`, migrarea `dupa-antrenament` rulată din nou, apoi `drop function runlift.training_came(uuid), runlift.training_open(date,time); drop table runlift.training_asks, runlift.training_ask_people; alter table public.bot_config drop column training_feedback_all;`. Se pierd lista celor întrebați și alegerea pentru întrebarea automată.

Aplicată în producție pe 28 decembrie 2026 prin MCP `apply_migration` (`intreaba_in_privat`), fără `begin`/`commit` din fișier, înainte de merge. Verificat după aplicare: cele opt funcții sunt identice cu fișierul, întrebarea automată e oprită, tabelele noi au RLS activ și nu pot fi citite de niciun rol public, iar `anon` nu poate chema `claim_training_ask`. `md5(pg_get_functiondef(…))` înainte: `0689005ee8056618f648bc9e88b36e06` (`admin_sala_salveaza_config`) și `38c200d363d709ca6aa6f7f0a8a1e8e9` (`admin_sala_uneste`). Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## După antrenament — 27 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-dupa-antrenament](supabase/sql/supabase-migration-dupa-antrenament.sql) adaugă `public.bot_config.training_feedback` (oprit), tabelele `runlift.training_questions`, `training_ratings` și `training_notes`, funcțiile botului (`claim_training_question`, `telegram_training_answer`, `claim_note_message`, `telegram_note_reply`), ale adminului (`admin_training_feedback`, `admin_note_reply`) și citirea din cont. Schimbă punctual, peste corpul din producție, `account_dashboard`, `admin_sala_salveaza_config` și `admin_sala_uneste`; se oprește fără nicio schimbare dacă un corp nu e cel așteptat. [Cum funcționează](docs/features/dupa-antrenament.md).

**Ordinea:** migrarea, apoi merge-ul (site-ul și botul). Fără ea, botul scrie o eroare în jurnal la fiecare minut, iar ecranul „După antrenament” nu se încarcă; restul merge ca înainte. Întrebarea se pornește separat, din Setări bot.

**Înainte de aplicare:** păstrează `pg_get_functiondef` pentru cele trei funcții schimbate; de acolo se face întoarcerea.

**Verificare după aplicare:** `select training_feedback from public.bot_config;` întoarce `false`; cele trei tabele au RLS activ și nu pot fi citite de `anon`, `authenticated` sau `service_role`; `anon` nu poate chema `telegram_training_answer`; `/cont` și Setări bot se deschid și se salvează ca înainte.

**La rularea din nou a altei migrări:** după migrarea aceasta se rulează și `intreaba-in-privat`. `oameni` recreează `admin_sala_uneste`, iar `profil-dashboard` și `intrare-telegram` recreează `account_dashboard`. După oricare din ele, sau după întoarcerea lor, rulează din nou migrarea aceasta. Altfel, unirea a doi membri ar șterge notele celui eliminat.

**Întoarcere:** `update public.bot_config set training_feedback=false where id=1;`. Pentru tot restul: întâi site-ul și botul de dinainte, apoi cele trei funcții cu corpurile păstrate, apoi `drop function` pentru `runlift.claim_training_question(), runlift.telegram_training_answer(bigint,uuid,integer,text), runlift.claim_note_message(), runlift.telegram_note_reply(uuid,text,text), runlift.admin_training_feedback(uuid), runlift.admin_note_reply(uuid,uuid,text,text), runlift.account_training_feedback(uuid,boolean), runlift.save_training_answer(uuid,uuid,integer,text), runlift.training_question_due(date,time), runlift.training_start(date,time)`, `drop table runlift.training_questions, runlift.training_ratings, runlift.training_notes` și `alter table public.bot_config drop column training_feedback`. Se pierd notările, notele și răspunsurile.

Aplicată în producție pe 27 decembrie 2026 prin MCP `apply_migration` (`dupa_antrenament`), fără `begin`/`commit` din fișier, înainte de merge. Verificat după aplicare: cele zece funcții noi sunt identice cu fișierul, comutatorul e oprit, RLS e activ, tabelele nu pot fi citite direct de niciun rol public, iar panoul unui membru se încarcă. Cele trei funcții schimbate diferă de cele dinainte doar prin rândurile adăugate: fără ele, `md5(pg_get_functiondef(…))` e cel vechi, adică `b12f4d86cd5fe7894319bb00791f8950` (`account_dashboard`), `3f4b2c56064075fa086cbbb8f7de0dc0` (`admin_sala_salveaza_config`) și `8822f8be45fc8818c8d0052097ae6cbe` (`admin_sala_uneste`). Întoarcerea lor se face scoțând acele rânduri și comparând cu aceste valori. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Oamenii: participanții legați de grup — 27 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-oameni](supabase/sql/supabase-migration-oameni.sql) adaugă tabelul `runlift.registration_members` (înscrierea și membrul de care a legat-o organizatorul) și trei funcții care cer sesiune de admin: `admin_oameni(uuid)` citește, `admin_leaga_inscrieri(uuid, uuid[], uuid)` leagă, `admin_dezleaga_inscrieri(uuid, uuid[], uuid)` dezleagă. Recreează `admin_sala_uneste`, ca unirea a doi membri să mute și legăturile. Nu schimbă nicio înscriere și niciun membru.

**Ordinea:** migrarea, apoi merge-ul. Fără ea, restul adminului merge ca înainte, dar ecranul Oameni nu se încarcă.

**Întoarcere:** întâi `admin_sala_uneste` cu corpul din `supabase-migration-sala-functii-admin.sql` (instantaneul îl are pe cel nou după prima regenerare), apoi `drop function runlift.admin_dezleaga_inscrieri(uuid, uuid[], uuid); drop function runlift.admin_leaga_inscrieri(uuid, uuid[], uuid); drop function runlift.admin_oameni(uuid); drop table runlift.registration_members;`. Se pierd doar legăturile făcute din admin.

## Regulile realizărilor — 25 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-reguli-realizari](supabase/sql/supabase-migration-reguli-realizari.sql) adaugă tabelul `runlift.achievement_settings`, cu un singur rând, și două funcții: `public_achievement_settings()`, pe care o citesc contul și adminul, și `admin_set_achievement_settings(uuid, integer, jsonb)`, care cere sesiune de admin și refuză o salvare făcută peste a altcuiva. Nu schimbă nimic existent și nu conține date despre oameni.

**Ordinea:** migrarea, apoi merge-ul. Fără ea, site-ul merge ca înainte, dar nu arată nicio realizare.

**Verificare după aplicare:** `select runlift.public_achievement_settings();` întoarce `{"revision": 0, "settings": null}` până la prima salvare din admin.

**Întoarcere:** `drop function runlift.admin_set_achievement_settings(uuid, integer, jsonb); drop function runlift.public_achievement_settings(); drop table runlift.achievement_settings;`. Se pierd doar regulile schimbate din admin.

Aplicată în producție pe 25 decembrie 2026 prin MCP `apply_migration` (`reguli_realizari`), fără `begin`/`commit` din fișier, înainte de merge. Verificat după aplicare: corpurile celor două funcții sunt identice cu fișierul, răspunsul e cel de mai sus, RLS activ, iar tabelul nu poate fi citit direct nici de `anon`, nici de `service_role`. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Noutățile din admin — 25 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-admin-noutati](supabase/sql/supabase-migration-admin-noutati.sql) adaugă `runlift.admin_noutati(uuid)`: ce s-a întâmplat în ultimele 14 zile (veniri la antrenament, probe, întrebări, înscrieri, renunțări, păreri, obiective, conturi, cereri de acces), pentru notificările și clopoțelul din admin. Doar citește și cere sesiune de admin, ca restul funcțiilor `admin_*`. Nu schimbă niciun tabel. O părere ajunge numai ca zi, fără text, notă sau id, ca să rămână anonimă.

**Ordinea:** migrarea, apoi merge-ul. Fără ea, adminul merge ca înainte, dar fără clopoțel.

**Întoarcere:** `drop function runlift.admin_noutati(uuid);`.

Aplicată în producție pe 25 decembrie 2026 prin MCP `apply_migration` (`admin_noutati`), înainte de merge. Verificat după aplicare: funcția e identică cu fișierul. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Ștergerea la termen — 25 decembrie 2026 (NEAPLICATĂ)

[Migrarea supabase-migration-termene-pastrare](supabase/sql/supabase-migration-termene-pastrare.sql) creează `runlift.sterge_la_termen()`: înscrierile, copia lor și lista de așteptare la 2 ani după eveniment, `email_log` la 1 an. Adresa dispare și din alertele din `admin_events` și din reperele din `app_config`. Din dezabonare rămâne doar amprenta adresei, în `runlift.dezabonari`, iar `anunt_recipients()` o respectă și la o înscriere nouă. Nu șterge nimic până la [armare](supabase/sql/supabase-cron-termene-ARM.sql).

**Înainte:** migrarea recreează `anunt_recipients()`. Pe 25 decembrie 2026, corpul live era identic cu instantaneul; compară din nou în ziua aplicării.

**Ordinea:** o [copie a bazei](GHID-COPIE-BAZA.md), migrarea, proba, armarea. Site-ul nu se schimbă.

**Proba, înainte de armare:** `begin; select runlift.sterge_la_termen(); rollback;`. În decembrie 2026 toate valorile trebuie să fie 0.

**Întoarcere:** `select cron.unschedule('runlift_termene');`, apoi `drop function runlift.sterge_la_termen();`. `runlift.dezabonari` și noul `anunt_recipients()` rămân: fără ele, cei dezabonați ar primi iar anunțuri. Ce s-a șters se recuperează numai din copie.

## Accesul gym-app închis — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-gym-app-acces-inchis](supabase/sql/supabase-migration-gym-app-acces-inchis.sql) șterge politicile „Authenticated read/write members” și „Authenticated read/write payments” și revocă orice drept de la `public`, `anon` și `authenticated` pe `public.members` și `public.payments`. Gym-app nu mai e folosit, iar politicile lui lăsau orice utilizator autentificat să citească și să schimbe toți membrii și toate plățile. Datele nu se ating. Botul, adminul și funcțiile Edge folosesc cheia de service sau funcții `security definer`, deci nu sunt afectate. Deblochează paza din migrarea activării conturilor de membri.

Este închiderea completă pe care o așteaptă migrarea `gym_staff` de mai sus, aplicată pe 25 decembrie 2026. După ea, nici cele două conturi din `gym_staff` nu mai ajung direct la membri și plăți: aceasta îi șterge politicile și ia drepturile pe `monthly_summary`, iar tabelul `gym_staff` rămâne, fără efect. Adminul și botul nu depind de acele conturi. **Nu aplica `gym_staff` după aceasta:** ar da din nou drepturi rolului `authenticated` pe cele două tabele.

**Ordinea:**

1. Supabase Dashboard → Authentication → Sign In / Providers: oprește „Allow new users to sign up” (vezi `CHEI-SCURSE.md`).
2. Aplică migrarea.
3. Rulează verificarea de mai jos.
4. Abia după o verificare curată, înregistrările se pot reporni pentru activarea conturilor de membri.

**Verificare după aplicare:**

```sql
-- false peste tot
select r.rolname, t.tbl, p.priv, has_table_privilege(r.rolname, 'public.'||t.tbl, p.priv) as are_drept
  from (values ('anon'),('authenticated')) r(rolname),
       (values ('members'),('payments')) t(tbl),
       (values ('select'),('insert'),('update'),('delete')) p(priv);
-- niciun rând: toată schema public, nu doar tabelele botului
select c.relname, c.relrowsecurity as rls,
       (select string_agg(p.policyname, ', ') from pg_policies p
         where p.schemaname = 'public' and p.tablename = c.relname
           and p.roles && array['anon','authenticated','public']::name[]) as politici_deschise
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r'
   and (not c.relrowsecurity or exists (select 1 from pg_policies p
         where p.schemaname = 'public' and p.tablename = c.relname
           and p.roles && array['anon','authenticated','public']::name[]));
```

Un tabel găsit de a doua interogare se raportează organizatorilor înainte de repornirea înregistrărilor; nu se repară pe loc.

**Întoarcere:** blocul `ÎNTOARCERE` din fișier recreează drepturile și politicile din `supabase/schema/sala.sql`. Nu are rost cât timp gym-app e oprit.

Aplicată în producție pe 25 decembrie 2026 prin MCP `apply_migration` (`gym_app_acces_inchis`), după `gym_staff`. Înainte rămăseseră doar politicile „Gym staff members” și „Gym staff payments”. Verificat după aplicare: nicio politică pe `members` și `payments`; `anon` și `authenticated` nu au niciun drept pe `members`, `payments` și `monthly_summary`; interogarea pe toată schema `public` nu întoarce niciun tabel cu RLS oprit sau cu o politică deschisă; jurnalul botului fără erori. `get_advisors`: membrii și plățile apar ca „RLS fără politici” (informativ, starea dorită); `public.is_gym_staff()` rămâne apelabilă de `authenticated`, dar spune doar dacă apelantul e pe listă și nu mai deschide nimic. Pasul cu oprirea înregistrărilor noi nu mai e necesar pentru aceste tabele: un cont nou nu ajunge la ele. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

---

## Siguranța botului — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-bot-siguranta](supabase/sql/supabase-migration-bot-siguranta.sql) adaugă tabelul `public.bot_seen_updates` (update-urile organizatorilor deja tratate, ca o comandă retrimisă de Telegram să nu ruleze de două ori), coloana `claimed_at` pe `public.bot_actions` și funcțiile `public.bot_claim_actions` și `public.bot_finish_action` (o comandă din coadă se execută cel mult o dată; una preluată de peste 5 minute devine „neconfirmat”). Toate sunt doar pentru cheia de service. Stările din `bot_actions` rămân `pending|done|failed`, deci adminul nu se schimbă.

**Ordinea:** oricând. Botul tolerează migrarea lipsă și merge ca azi până la aplicare.

**Verificare după aplicare:**

- `select has_table_privilege('anon','public.bot_seen_updates','select'), has_function_privilege('authenticated','public.bot_claim_actions(integer)','execute');` întoarce `false, false`.
- La prima comandă de organizator, `select count(*) from public.bot_seen_updates;` crește cu 1.
- O comandă din admin (de exemplu un mesaj în grup) ajunge `done`, cu `claimed_at` completat.

**Întoarcere:** blocul `ÎNTOARCERE` din fișier. Întâi botul la versiunea veche dacă e nevoie; botul nou merge și fără obiectele șterse.

Aplicată în producție pe 25 decembrie 2026 prin MCP `apply_migration` (`bot_siguranta`), fără `begin`/`commit` din fișier, după deploy-ul botului din PR #203 și cu o singură instanță pe Railway. Înainte, coada nu avea nicio comandă `pending`. Verificat după aplicare: RLS activ pe `bot_seen_updates`, `anon` și `authenticated` nu citesc tabelul și nu pot executa `bot_claim_actions` sau `bot_finish_action`, `service_role` poate, coloana `claimed_at` există. Jurnalul botului nu are erori după aplicare. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

---

## Parola uitată a organizatorilor — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-parola-organizator](supabase/sql/supabase-migration-parola-organizator.sql) adaugă `admin_set_password`: un administrator principal își pune o parolă nouă dintr-o sesiune deschisă în ultimele 10 minute. Nu schimbă nimic din ce există.

**Ordinea:** migrarea, apoi merge-ul.

**Verificare după aplicare:** funcția refuză un token inventat cu `invalid_token`.

**Întoarcere:** `drop function runlift.admin_set_password(uuid,text);`, după întoarcerea site-ului.

## Invitația de administrator — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-invitatie-admin](supabase/sql/supabase-migration-invitatie-admin.sql) adaugă tabelul `admin_invites`, funcțiile interne `google_profile` și `google_delegate` și înlocuiește `google_exchange` și `admin_organizer`. Un administrator numit poate intra la `/admin` cu Google. Pașii pentru organizator sunt în [google-signin.md](docs/features/google-signin.md).

**Ordinea:** migrarea, apoi merge-ul. Site-ul de dinainte merge și după migrare. Funcțiile Edge nu se schimbă.

**Verificare după aplicare:** intrarea cu Google merge ca înainte la `/cont` și la `/admin`, iar `select has_table_privilege('anon','runlift.admin_invites','select');` întoarce `false`.

**Întoarcere:** `google_exchange` din `supabase-migration-adresa-unica.sql` și `admin_organizer` din `supabase-migration-profile-permissions.sql`, apoi se șterg `google_delegate`, `google_profile` și tabelul. Administratorii numiți prin invitație se retrag înainte, din **Conturi**.

## Accesul la Sănătate după email — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-ceas-acces](supabase/sql/supabase-migration-ceas-acces.sql) înlocuiește `watch_access`: lista din `app_config.watch_access` poate numi și o adresă de email, pentru cineva care nu are încă un cont. După ea nu se mai rulează `supabase-migration-ceas.sql`. Site-ul și funcția Edge nu se schimbă.

**Verificare după aplicare:** `select count(*) from runlift.member_accounts m where runlift.watch_access(m.user_id);` întoarce același număr ca înainte.

**Întoarcere:** corpul vechi al funcției din `supabase-migration-ceas.sql`, după ce adresele ies din listă.

## Mai multe mărci de ceas — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-ceas-marci](supabase/sql/supabase-migration-ceas-marci.sql) lasă un cont să lege Suunto sau Garmin în loc de COROS. Înlocuiește `watch_pending`, `member_watch` și `watch_exchange` și adaugă `watch_brands`, `watch_store` și `watch_push`. După ea nu se mai rulează celelalte migrări ale ceasului, care ar pune la loc funcțiile vechi.

**Ordinea:**

1. Migrarea. Nu se schimbă nimic la vedere: fără `watch_brands` se poate conecta numai COROS, iar pagina și funcția Edge vechi merg cu ea.
2. `supabase functions deploy watch-coros --no-verify-jwt`.
3. Merge-ul. Site-ul nou merge și fără migrare, dar atunci numai cu COROS.
4. Pentru probă, `watch_brands` devine `coros, suunto`. Suunto îl văd numai conturile din `watch_access`.

**Starea pe 25 decembrie:** toți cei patru pași sunt făcuți, iar verificările de mai jos au trecut. `watch_access` are un singur cont.

**Verificare după aplicare:**

- `select runlift.watch_brands(), has_function_privilege('anon','runlift.watch_push(text,text,jsonb)','execute'), has_function_privilege('service_role','runlift.watch_push(text,text,jsonb)','execute');` întoarce `{coros}, false, true`.
- Numărul de rânduri din `watch_links`, `watch_days` și `watch_workouts` rămâne același.

**Pornirea Garmin, după acceptare:**

1. În Supabase, la secretele funcțiilor: `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` și `GARMIN_PUSH_SECRET`, ultimul un șir lung la întâmplare, numai cu litere și cifre. Apoi `supabase functions deploy watch-coros --no-verify-jwt`.
2. În portalul Garmin: adresa de întoarcere `https://runlift.md/cont` și adresa pentru date din `docs/features/sanatate.md`, pentru rezumatele zilei, somn, HRV, VO2 max, activități cu detalii și deconectări.
3. `watch_brands` primește și `garmin`. În jurnal, `watch-garmin skip` spune ce nu s-a înțeles din pachete.

**Înainte să se deschidă altor membri:** acordul mărcii, citirea scrisă și probată, iar politica din `src/features/confidentialitate` să numească marca.

**Întoarcere:** se șterge rândul `watch_brands`, apoi se rulează corpurile vechi ale funcțiilor din `supabase-migration-ceas-performanta.sql`, odată cu site-ul și funcția Edge vechi. Înainte, cheia tabelului `watch_clients` revine la `callback`, după ce se șterg rândurile altor mărci. Conturile legate la altă marcă trebuie deconectate întâi.

## Datele de performanță de la ceas — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-ceas-performanta](supabase/sql/supabase-migration-ceas-performanta.sql) adaugă `watch_days.stats`, `watch_workouts.details` și `watch_links.fitness`, funcția `watch_consent()` cu versiunea minimă a acordului, și înlocuiește `member_watch` și `watch_exchange`. După ea nu se mai rulează `supabase-migration-ceas.sql`, care ar pune la loc funcțiile vechi.

**Ordinea:**

1. Migrarea. Site-ul vechi arată mai departe datele aduse, dar nu mai aduce zile noi: acordul vechi nu acoperă datele noi.
2. `supabase functions deploy watch-coros --no-verify-jwt`.
3. Merge-ul, imediat după. Cine are ceasul conectat vede „Acordul tău s-a schimbat”; după ce acceptă, cele 90 de zile se citesc din nou.

**Verificare după aplicare:**

- `select has_function_privilege('anon','runlift.watch_exchange(uuid,text,jsonb)','execute'), has_function_privilege('anon','runlift.member_watch(uuid)','execute'), has_function_privilege('anon','runlift.watch_consent()','execute');` întoarce `false, true, false`.
- După acord: `select count(*) filter (where stats is not null) from runlift.watch_days;` și `select count(*) filter (where details is not null) from runlift.watch_workouts;` cresc. În jurnalul funcției, `watch-coros skip` spune ce nu a trimis COROS.

**Întoarcere:** corpurile vechi ale celor două funcții sunt în `supabase-migration-ceas.sql`, iar coloanele pot rămâne. Site-ul și funcția Edge se întorc odată cu ele.

## Datele de la ceas — aplicată pe 25 decembrie 2026

[Migrarea supabase-migration-ceas](supabase/sql/supabase-migration-ceas.sql) adaugă tabelele `runlift.watch_*`, citirea `member_watch` pentru pagina contului și `watch_exchange` pentru funcția Edge `watch-coros`. Schimbă punctual `member_email_exchange`, peste corpul live, ca unirea conturilor să mute și ceasul; dacă textul căutat nu apare exact o dată, se oprește fără să schimbe nimic. Cum funcționează: [docs/features/sanatate.md](docs/features/sanatate.md).

**Ordinea:**

1. Migrarea. Nimeni nu vede nimic: `watch_access` lipsește.
2. [Migrarea supabase-migration-ceas-cheie](supabase/sql/supabase-migration-ceas-cheie.sql). Baza creează singură cheia care criptează accesul la conturile de ceas și o ține în Supabase Vault, sub numele `runlift_watch_token_key`. Nu se schimbă și nu se șterge, altfel toți trebuie să-și conecteze ceasul din nou.
3. `supabase functions deploy watch-coros --no-verify-jwt`.
4. Merge-ul. Site-ul vechi merge peste baza nouă. Site-ul nou merge și fără migrare, doar fără tab.
5. Un cont de probă, cu ceasul purtat o noapte: `insert into runlift.app_config(key,value) values('watch_access','<user_id>') on conflict(key) do update set value=excluded.value;`. Se confirmă fazele somnului și HRV.
6. Politica de confidențialitate pe site, cu link din ecranul „Acordul tău”: `/confidentialitate`.
7. `watch_access` devine `all`.

**Aplicată** pe 25 decembrie 2026, împreună cu migrarea cheii: cele șase funcții sunt identice cu fișierul, cele cinci tabele au RLS și niciun rol nu le citește direct. Funcția Edge e publicată, site-ul e live, iar `watch_access` conține un singur cont, cel de probă. Rămân proba de la pasul 5 și pașii 6 și 7.

**Verificare după aplicare:**

- `select has_table_privilege('anon','runlift.watch_days','select'), has_function_privilege('anon','runlift.watch_exchange(uuid,text,jsonb)','execute'), has_function_privilege('anon','runlift.member_watch(uuid)','execute');` întoarce `false, false, true`.
- `select pg_get_functiondef('runlift.member_email_exchange(text,uuid,text,text)'::regprocedure) like '%watch_links%';` întoarce `true`.
- `select has_function_privilege('anon','runlift.watch_key()','execute'), length(decode(runlift.watch_key(),'base64'));` întoarce `false, 32`. Cheia însăși nu se afișează.
- După proba reală: `select left(tokens,12), synced_at from runlift.watch_links;` arată un text criptat și ora citirii.

**Întoarcere:** se șterge rândul `watch_access`; tabul dispare pentru toți cei neconectați. Pentru toți: site-ul vechi, apoi `delete from runlift.watch_links;`, care șterge toate datele de la ceas. Tabelele goale pot rămâne.

## Obiectivele și răspunsul organizatorilor — aplicată pe 23 decembrie 2026

[Migrarea supabase-migration-obiective-raspunsuri](supabase/sql/supabase-migration-obiective-raspunsuri.sql) dă fiecărui obiectiv rândul lui în `runlift.member_goals`, adună obiectivele din bot și din cont într-o singură listă și adaugă răspunsul organizatorilor (`admin_goals`, `admin_goal_reply`). Pune triggere pe `member_accounts`, `member_dashboards` și `public.telegram_member_profiles`. Schimbă punctual `account_dashboard`, `account_portal`, `member_email_exchange` și `member_entry`, peste corpul live; dacă textul căutat nu apare exact o dată, se oprește fără să schimbe nimic. Cum funcționează: [docs/features/panou-membru.md](docs/features/panou-membru.md).

**Ordinea:** migrarea, apoi merge-ul (site și bot). Site-ul și botul vechi merg peste baza nouă. Site-ul nou nu merge fără migrare: pagina contului are nevoie de `goals`.

**Aplicată** pe 23 decembrie 2026: cele 11 funcții sunt identice cu fișierul, cele 5 obiective existente (4 din bot, 1 din cont) au rândul lor, iar listele conturilor sunt neschimbate.

**Verificare după aplicare:**

- `select count(*) from runlift.member_goals;` acoperă obiectivele din `member_accounts.goal` și din `telegram_member_profiles.training_goal`.
- `select user_id, goal from runlift.member_accounts where goal<>'';` păstrează tot ce era înainte; conturile legate pot avea în plus obiectivul spus botului.
- `select has_function_privilege('anon','runlift.change_goal(uuid,jsonb)','execute'), has_table_privilege('anon','runlift.member_goals','select');` întoarce `false, false`.

**Întoarcere:** întâi site-ul vechi, apoi se șterg cele trei triggere și se repun corpurile vechi ale celor patru funcții. Tabelul poate rămâne; `member_accounts.goal` are mereu lista la zi.

## Evenimentul în grupul Telegram — 23 decembrie 2026 (aplicată pe 23 decembrie 2026)

[Migrarea supabase-migration-eveniment-in-grup](supabase/sql/supabase-migration-eveniment-in-grup.sql) lasă botul să posteze în grup ediția deschisă, leagă înscrierea de contul din care a fost trimisă și primește feedback din cont. Adaugă tabelele `event_group_posts`, `event_group_answers` și `member_event_signups`. Înlocuiește `account_events(text)` cu varianta care primește și contul. Schimbă câte un loc în `account_portal`, `admin_accounts`, `account_dashboard`, `member_email_exchange` și `member_entry`, direct peste corpul live: dacă textul căutat nu apare exact o dată, migrarea se oprește fără să schimbe nimic. Cum funcționează: [docs/features/eveniment-in-grup.md](docs/features/eveniment-in-grup.md).

**Ordinea:** migrarea, apoi `supabase functions deploy submit-form --no-verify-jwt`, apoi merge-ul (site și bot). Site-ul, botul și funcția vechi merg peste baza nouă, iar botul nou nu postează nimic fără migrare.

**Atenție:** la mai puțin de un minut după pornirea botului nou, între 09:00 și 21:00, ediția deschisă pleacă în grup. Ca să nu plece, oprește botul din admin înainte de merge.

**Verificare după aplicare:**

- `select runlift.event_group_state();` arată ediția publicată, locurile și `message_id` gol.
- `select has_function_privilege('anon','runlift.link_event_signup(uuid,text)','execute'), has_function_privilege('anon','runlift.claim_event_post(text)','execute');` întoarce `false, false`.
- `select user_id, jsonb_array_length(runlift.account_events(member_email,user_id)) from runlift.member_accounts;` arată aceleași înscrieri ca înainte.

Aplicată prin MCP `apply_migration` (`eveniment_in_grup`), urmată de `submit-form` v7. Verificat după aplicare: drepturile de mai sus, aceleași înscrieri la cele trei conturi existente și cele cinci funcții modificate. Instantaneul `runlift.sql` nu e regenerat, deci migrarea rămâne în `MIGRARI_NEAPLICATE`.

**Întoarcere:** întâi site-ul, botul și funcția la versiunea veche, apoi corpurile vechi ale celor cinci funcții și `account_events(text)`, din instantanee. Tabelele noi pot rămâne.

## Intrarea din Telegram — 22 decembrie 2026 (aplicată pe 22 decembrie 2026)

[Migrarea supabase-migration-intrare-telegram](supabase/sql/supabase-migration-intrare-telegram.sql) permite conturi fără email, deschise cu un link personal din bot, și unirea lor cu un cont cu email. Adaugă tabelele `member_entry_codes` și `member_access_notices`, coloanele `group_blocked` și `online_blocked` și o singură regulă de acces la grup (`runlift.group_access`). Recreează `account_portal`, `account_dashboard`, `admin_accounts`, `google_member`, `copy_site_answers`, `notify_member_access` și `public.merge_members`. Cum funcționează: [docs/features/panou-membru.md](docs/features/panou-membru.md).

**Ce se schimbă pentru conturile existente:** cine are contul legat și e în grupul Telegram primește acces la grup fără cerere. Refuzurile din `admin_events` devin blocări, deci rămân refuzuri. Pe 22 decembrie jurnalul nu avea niciun refuz.

**Ordinea:** migrarea, apoi `supabase functions deploy member-login --no-verify-jwt`, apoi merge-ul (site și bot), apoi o probă reală, abia la final postarea `/cont_grup`. Site-ul și botul vechi merg peste baza nouă. Înainte de aplicare, compară corpurile live ale celor șapte funcții cu instantaneele. Pe 22 decembrie erau identice.

**Starea pe 22 decembrie:** migrarea e aplicată și `member-login` v3 e publicată. Cele trei conturi existente au rămas cu aceleași accese, fără blocări, iar cele trei verificări de mai jos au trecut. Mai rămân merge-ul, proba reală în Telegram și postarea `/cont_grup`.

**Verificare după aplicare:**

- `select group_blocked, online_blocked, count(*) from runlift.member_accounts group by 1,2;` corespunde refuzurilor din jurnal.
- `select has_function_privilege('anon','public.issue_member_entry(bigint)','execute'), has_function_privilege('anon','runlift.member_email_exchange(text,uuid,text,text)','execute'), has_function_privilege('anon','runlift.member_entry(text,boolean)','execute');` întoarce `false, false, true`.
- `select user_id, group_status, schedule_access, runlift.group_access(user_id) from runlift.member_accounts;` arată că nimeni nu a pierdut accesul.

**Întoarcere:** întâi site-ul, botul și funcția la versiunea veche, apoi corpurile vechi ale celor șapte funcții, din instantanee. Tabelele și coloanele noi pot rămâne. Constrângerea veche `member_identity` nu se mai poate pune cât timp există conturi fără email, iar acestea nu se mai pot deschide pe versiunea veche. O unire de conturi nu se poate anula.

## Funcțiile de citire din panou devin VOLATILE — 22 decembrie 2026 (aplicată pe 22 decembrie 2026)

[Migrarea supabase-migration-admin-functii-volatile](supabase/sql/supabase-migration-admin-functii-volatile.sql) repară panoul după migrarea sesiunilor. `admin_check_token` prelungește acum sesiunea, deci scrie, iar PostgREST rulează funcțiile `STABLE` într-o tranzacție read-only: 12 funcții de citire (`admin_sala_date`, `admin_trial_data`, feedback, aniversări, giveaway, programul online, paginile site-ului) răspundeau 405, cu eroarea 25006. Se schimbă doar volatilitatea, nu și corpurile sau drepturile. Nu cere deploy.

**Regulă:** o funcție care cheamă `admin_check_token` sau `google_member` nu se declară `STABLE`. O verifică `tests/unit/sql/sesiuni.test.ts`.

**Întoarcere:** aceleași instrucțiuni cu `stable`, doar după ce `admin_check_token` nu mai scrie.

Aplicată în producție prin MCP `apply_migration` (`admin_functii_volatile`). Instantaneul `runlift.sql` actualizat cu exact diferența migrării.

## Sesiuni care expiră după inactivitate — 19 decembrie 2026 (aplicată pe 22 decembrie 2026)

[Migrarea supabase-migration-sesiuni-inactivitate](supabase/sql/supabase-migration-sesiuni-inactivitate.sql) face ca sesiunile să se închidă după o perioadă fără activitate, cu o limită absolută de la autentificare. Organizatori: 2 ore fără activitate, cel mult 12 ore. Sportivi (Google și parolă): 7 zile fără activitate, cel mult 30 de zile. Fiecare cerere validă prelungește sesiunea până la limită: `admin_check_token` pentru panou, `google_member` pentru profil. Adaugă `created_at` în `google_member_sessions`; sesiunile deja deschise ale sportivilor primesc ora migrării ca început. Ordinea nu contează: site-ul nou arată „Sesiunea a expirat" și fără migrare.

**Verificare după aplicare:** `select count(*) filter (where expires_at > now()+interval '2 hours') from runlift.admin_sessions;` devine 0 după prima cerere a fiecărui organizator; `select max(expires_at-created_at) from runlift.google_member_sessions;` rămâne sub 30 de zile.

**Întoarcere:** blocul comentat de la finalul fișierului (expirare fixă: 12 ore și 7 zile).

Aplicată în producție pe 22 decembrie 2026 prin MCP `apply_migration` (`sesiuni_inactivitate`). Înainte, corpurile live ale `admin_check_token` și `google_member` erau identice cu instantaneul. Verificat după aplicare: drepturile de execuție au rămas aceleași, un token inexistent e refuzat, valorile implicite sunt cele noi, iar cea mai lungă sesiune de sportiv era sub 30 de zile. Instantaneul `runlift.sql` actualizat cu exact diferența migrării; scoasă din `MIGRARI_NEAPLICATE`.

## Panoul personal din cont — 22 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-profil-dashboard](supabase/sql/supabase-migration-profil-dashboard.sql) leagă contul de pe site de persoana din grupul Telegram și adaugă obiectivul lunar, recordurile și răspunsul „Vin / Nu pot" dat din `/cont`. Doar adăugiri: patru tabele `runlift.member_*`, coloana `training_sessions.poll_stale` și sursa `site` în `attendance_log`. Atinge schema `public`, folosită de bot. Cum funcționează: [docs/features/panou-membru.md](docs/features/panou-membru.md).

**Ordinea:** migrarea, apoi botul, apoi site-ul. Site-ul nou peste baza veche arată „Antrenamentele nu au putut fi încărcate", dar profilul și cererile merg. Botul nou tolerează coloana lipsă, însă conectarea nu merge până la migrare. Cere coloana `events_access` din migrarea celor trei căi (există în producție, verificat pe 22 decembrie). Înainte de aplicare, compară corpurile live ale `google_member`, `member_portal`, `merge_members`, `claim_training_dm` și `admin_sala_voturi` cu instantaneele: migrarea le recreează. Pe 22 decembrie erau identice.

**Verificare după aplicare:** `select count(*) from runlift.member_dashboards;` (0), `select runlift.upcoming_trainings();` (datele următoare din setările botului), apoi `select has_function_privilege('anon','public.link_member_account(text,bigint,boolean)','execute');` (`false`).

**Întoarcere:** întâi site-ul și botul la versiunea veche. Apoi `drop trigger copy_site_answers on public.training_sessions;` și corpurile vechi ale celor cinci funcții recreate, din `supabase/schema`. Tabelele noi și sursa `site` pot rămâne; ștergerea tabelelor pierde legăturile și recordurile sportivilor.

Aplicată în producție pe 22 decembrie 2026 prin MCP `apply_migration` (`profil_dashboard`), înainte de merge-ul PR-ului #155. Înainte, corpurile live ale celor cinci funcții recreate erau identice cu instantaneul. Verificat după aplicare: cele 12 funcții live sunt identice cu fișierul, `anon` nu poate chema `link_member_account` și nu citește tabelele noi. O probă într-o tranzacție anulată (cod, confirmare, „Vin”) a mers și n-a lăsat date. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor, împreună cu celelalte migrări din listă care sunt deja live.

## Anunțurile botului în grup — 19 decembrie 2026 (aplicată pe 25 decembrie 2026)

[Migrarea supabase-migration-bot-anunturi](supabase/sql/supabase-migration-bot-anunturi.sql) creează `public.bot_announcements`, unde botul rezervă o singură dată fiecare anunț din grup: pragurile atinse (10, 25, 50… antrenamente) și rezumatul lunar din ziua de 1. Doar cheia de service îl folosește. Până la aplicare, botul sare peste cele două anunțuri; `/eu` și `/prezenta` merg și fără ea. Ordinea nu contează (botul tolerează tabelul lipsă). Întoarcere: `drop table public.bot_announcements;`.

**Verificare după aplicare:** `select count(*) from public.bot_announcements;` (0), apoi a doua zi după un antrenament, de la 10:00, rândurile `milestone:*` cu `outcome = 'sent'`.

Aplicată în producție pe 25 decembrie 2026 prin MCP `apply_migration` (`bot_anunturi`), fără `begin`/`commit` din fișier. Botul live (deploy-ul din 25 decembrie) tolera deja tabelul lipsă, deci nu cere deploy. Verificat după aplicare: 0 rânduri, RLS activ, `anon` și `authenticated` nu citesc tabelul, `service_role` scrie. Primele anunțuri pot pleca pe 26 decembrie, de la 10:00, pentru antrenamentele din ultimele trei zile. Între timp botul nu mai anunță pragurile, doar rezumatul lunar; tabelul rămâne cum e, cu `kind = 'milestone'` doar pe rândurile vechi. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## O singură adresă pe profil — 19 decembrie 2026 (APLICATĂ)

[Migrarea supabase-migration-adresa-unica](supabase/sql/supabase-migration-adresa-unica.sql) pune un index unic pe `lower(member_email)` și face ca `google_exchange` să întoarcă `email_taken` când un cont Google ar ajunge pe adresa altui profil (adresă schimbată la Google sau alt subiect Google pe o adresă deja legată). Două profiluri pe aceeași adresă blocau definitiv autentificarea cu parola pentru ea. Se oprește singură dacă găsește dubluri (în producție: zero pe 19 decembrie). Independentă de migrarea căilor de acces; site-ul arată deja mesajul pentru `email_taken`. Auditul: M2 din auditul de cod din 19 decembrie 2026.

Constatată live pe 25 decembrie 2026: indexul `member_accounts_member_email_lower_key` există, iar corpul live al `google_exchange` întoarce `email_taken`. Data aplicării nu e consemnată. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

## Cele trei căi ale contului — 19 decembrie 2026 (APLICATĂ)

Constatată live pe 25 decembrie 2026: coloanele `events_access` și `online_request` din `member_accounts` și tabelul `member_access_backup_20261219` există. Data aplicării nu e consemnată. Rămâne în `MIGRARI_NEAPLICATE` până la regenerarea instantaneelor.

[Migrarea supabase-migration-access-paths](supabase/sql/supabase-migration-access-paths.sql) adaugă `events_access` (implicit activ) și `online_request` în `member_accounts`, unește apartenența la grup cu programul din parc, permite cererea online din profil și trimite sportivului un email la fiecare decizie, prin modul `access` din `send-email`. Auditul: [docs/reviews/2026-12-19-audit-trei-cai-acces.md](docs/reviews/2026-12-19-audit-trei-cai-acces.md).

**Unirea grupului.** Membrii aprobați primesc și programul. Cine avea doar programul, fără nicio cerere (`none`), devine aprobat. Cererile în așteptare sau respinse **nu** se aprobă automat: programul dat anterior rămâne vizibil până la decizia organizatorilor, iar respingerea îl retrage. Starea dinainte se salvează în `runlift.member_access_backup_20261219` (o singură dată, fără acces din browser).

**Ordinea:** migrarea → `supabase functions deploy send-email` → deploy site. Între primii doi pași, deciziile se salvează, dar emailul se pierde (funcția veche răspunde `unknown_mode`). Site-ul nou funcționează și înainte de migrare, cu excepția butonului de cerere online.

**Înainte** (salvează rezultatele):

```sql
select group_status, schedule_access, online, count(*) from runlift.member_accounts group by 1,2,3 order by 1,2,3;
select count(*) from runlift.member_accounts;
-- cine va deveni aprobat automat (doar programul, fără cerere)
select user_id, first_name, last_name from runlift.member_accounts where schedule_access and group_status='none';
-- secretul de difuzare trebuie să existe, altfel nu pleacă niciun email
select runlift.broadcast_secret() is not null as secret_set;
```

**După** (în 5 minute):

```sql
select count(*) from runlift.member_accounts;                                            -- = înainte
select count(*) from runlift.member_access_backup_20261219;                              -- = înainte
select count(*) from runlift.member_accounts where events_access is not true;            -- 0
select count(*) from runlift.member_accounts where group_status='approved' and not schedule_access; -- 0
select count(*) from runlift.member_accounts where schedule_access and group_status='none';         -- 0
select online, count(*) from runlift.member_accounts group by 1;                         -- = înainte
select has_function_privilege('anon','runlift.notify_member_access(uuid,text)','execute'); -- false
```

Test manual: un cont de test, `disable_events` apoi `enable_events` din Conturi; în Livrare apar două rânduri `mod='access'` cu status trimis.

**Anulare:**

1. Redeploy la build-ul anterior al site-ului și la `send-email` anterior.
2. Reaplică definițiile vechi ale `account_portal` și `admin_accounts` din [supabase-migration-profile-permissions.sql](supabase/sql/supabase-migration-profile-permissions.sql); opțional `drop function runlift.notify_member_access(uuid,text);`.
3. Restaurează grupul și programul pentru rândurile neschimbate de organizatori de la deploy:

```sql
update runlift.member_accounts m set group_status=b.group_status, schedule_access=b.schedule_access
  from runlift.member_access_backup_20261219 b
  where b.user_id=m.user_id and m.group_status='approved' and m.schedule_access
    and (b.group_status,b.schedule_access) is distinct from ('approved',true)
    and not exists (select 1 from runlift.admin_events e where e.tip='member_access'
      and e.detaliu->>'user_id'=m.user_id::text and e.created_at > b.saved_at);
```

4. Coloanele `events_access` și `online_request` pot rămâne: funcțiile vechi le ignoră. Tabelul de backup se șterge după ce versiunea nouă e confirmată.

## Program online privat — 12 decembrie 2026

[Migrarea 20261212183430_runlift_private_program](supabase/sql/supabase-migration-private-program.sql)
retrage accesul direct al browserelor la programul online. Se aplică odată cu trecerea paginii `/antrenamente-online` la verificarea drepturilor. Programul săptămânal public de la `/antrenament` este separat.

## Drepturi în profil — 12 decembrie 2026

[Migrarea 20261212183150_runlift_profile_permissions](supabase/sql/supabase-migration-profile-permissions.sql)
a fost aplicată prin Supabase CLI, urmată de publicarea funcției `member-login`. Separă programul din parc de apartenența la grup, păstrând programul pentru membrii deja aprobați. Adaugă [delegarea administrării](docs/features/google-signin.md) și filtrează edițiile după publicare, lansare și data încheierii. Înregistrarea publică prin Supabase Auth a fost oprită separat în proiectul partajat. Profilurile Run + Lift folosesc propriul flux de verificare.

## Acces individual pentru organizatori — 12 decembrie 2026

[Migrarea 20261212182125_runlift_organizer_guard](supabase/sql/supabase-migration-organizer-guard.sql)
a fost aplicată prin Supabase CLI. Google este permis doar pentru [perechile aprobate](docs/features/google-signin.md).
Sesiunile noi au o durată de 12 ore (din 19 decembrie 2026: 2 ore fără activitate, cel mult 12 ore, vezi migrarea sesiuni-inactivitate). La autentificarea cu parola corectă se actualizează automat costul bcrypt la minimum 11.
Drepturile directe ale browserului asupra tabelelor de autentificare au fost retrase.

## Conturi cu parolă — 12 decembrie 2026

[Migrarea 20261212180904_runlift_member_password](supabase/sql/supabase-migration-member-password.sql)
a fost aplicată prin Supabase CLI. Adresa profilului devine `member_email` pentru ambele metode.
Tabelele de verificare rămân private. [Instrucțiunile pentru înregistrare și autentificare](docs/features/member-password.md)
descriu fluxul de producție, separat de activarea veche prin Supabase Auth.

## Conectare Google — 12 decembrie 2026

[Migrarea 20261212163242_runlift_google_signin](supabase/sql/supabase-migration-google-signin.sql)
a fost aplicată prin Supabase CLI. Sesiunile Google ale sportivilor sunt locale schemei Run + Lift.
Asocierea conturilor de organizator cere parola existentă. [Configurare și recuperare](docs/features/google-signin.md).

## Confirmări și remindere la antrenament — 12 decembrie 2026

Migrarea [20261212160318_runlift_training_dms](supabase/sql/supabase-migration-training-dms.sql)
adaugă două opțiuni în `public.bot_config`, cu salvare prin funcția de administrare existentă.
Registrul privat `runlift.training_dm_log` previne dublarea mesajelor la relivrare sau repornire.
Funcțiile de livrare sunt rezervate botului. Aplicată cu Supabase CLI.

## Donații lunare — 12 decembrie 2026

Migrarea [20261212152520_runlift_monthly_donations](supabase/sql/supabase-migration-donations.sql)
a fost aplicată în schema `runlift`. Tabelele lunare sunt private, cu RLS. Botul folosește
rolul de serviciu, iar adminul folosește `admin_sala_donations` cu token de sesiune.
Prima lună permisă este ianuarie 2027. Instalarea lasă listele și coada goale.
Datele din `public.payments` rămân separate. [Ghid pentru organizatori](GHID-GRUPUL-DIN-PARC.md#donații-lunare).

## Conturi Run + Lift — instalare privată aplicată, activare în așteptare

Conturile prin cod de email rămân oprite până la configurarea explicită a `VITE_MEMBER_ACCOUNTS=true`.
[Pașii de activare](docs/features/member-accounts.md) acoperă accesul aplicației vecine și emailurile Auth.
[Instalarea privată](supabase/sql/supabase-migration-member-accounts.sql) a fost aplicată prin Supabase CLI
pe 12 decembrie 2026, versiunea `20261212150442_runlift_member_accounts_private`.
Verificarea în producție a confirmat RLS pe ambele tabele și lipsa accesului pentru rolurile
`anon` și `authenticated` la cele două tabele și cele trei funcții. Cititorul public a rămas disponibil.
Instantaneul `runlift.sql` include și paginile modulare, setările grupului și programul HYROX.
[Activarea](supabase/sql/supabase-migration-member-activation.sql) se oprește dacă rolurile web au încă
drepturi directe pe membrii sau plățile aplicației vecine. Nu schimbă permisiunile acesteia.
Coordonați a doua etapă cu pornirea pe site, deoarece elimină accesul public la program.

## Migrare pregătită — Conținutul programului HYROX

Aplicați [migrarea pentru programul HYROX](supabase/sql/supabase-migration-hyrox-program.sql)
după migrarea pentru Antrenamente online. Editorul păstrează separat ciorna de programul
publicat. Programul este afișat și legat de pagina grupului numai după confirmarea
publicării conținutului în backoffice.

## Migrare pregătită — Antrenamente online

Aplicați [migrarea pentru Antrenamente online](supabase/sql/supabase-migration-online-training.sql)
după migrarea paginilor modulare, înainte de frontend. Vitrina cu prețuri se administra din
editorul de pagini, scos din admin și de pe site pe 27 decembrie 2026, fără să fi fost folosit.
Tabelul `site_pages` și funcțiile `admin_read_site_page` și `admin_write_site_page` au rămas în bază.

## Migrare pregătită — homepage-ul grupului și paginile modulare

Aplicați [migrarea pentru paginile modulare](supabase/sql/supabase-migration-group-modular-pages.sql)
după `runlift_site_pages`, apoi publicați frontend-ul. Modul implicit al homepage-ului devine
**Grupul de antrenament**. Administratorul poate alege din **Site → Pagina principală**
modul **Calendar curse**, care urmează fazele ediției.

Migrarea păstrează ciornele și publicările existente. Paginile de pre-lansare și între ediții
primesc blocurile afișate separat de versiunea veche atunci când noul editor încarcă documentul.
API-ul păstrează o compoziție compatibilă pentru vizitatorii care au deschis versiunea precedentă.
Noile chei
`group`, `about` și `training` au documente independente și folosesc structura implicită până
la prima publicare. După aplicare, regenerați `supabase/schema/runlift.sql` și scoateți migrarea
din suprapunerea testelor locale.

## Migrări aplicate — profiluri Telegram, feedback personalizat și Pagini (7 decembrie 2026)

Aplicate în producție cu `supabase db push` după verificarea migrărilor prealabile
`sala_11_aniversari`, `sala_12_feedback_admin` și `runlift_homepage_giveaway`.

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20261207053649 | `sala_13_profil_telegram` | public + runlift | Colectează numele complet, data nașterii și obiectivul de antrenament în conversația privată cu botul. [SQL](supabase/sql/supabase-migration-sala-profil-telegram.sql) |
| 20261207053650 | `sala_14_feedback_personalizat` | runlift + public | Adaugă mesaje personalizate la invitațiile de feedback și păstrează compatibilitatea cu invitațiile standard ale versiunilor anterioare ale botului. [SQL](supabase/sql/supabase-migration-sala-feedback-personalizat.sql) |
| 20261207053651 | `runlift_site_pages` | runlift | Adaugă ciorne și publicări pentru **Site → Pagini**, cu acces prin token de admin. Homepage-ul folosește compoziția existentă până la prima publicare. [SQL](supabase/sql/supabase-migration-site-pages.sql) |

Verificat în producție că tabelele noi au RLS, citirea directă a paginilor de către
`anon` și `authenticated` este refuzată, botul păstrează accesul la coada de feedback,
iar API-ul întoarce câmpurile publice existente și refuză un token de admin invalid.
Supabase Security Advisor a semnalat funcțiile de admin care folosesc `SECURITY DEFINER`
și verifică tokenul în corpul funcției. Instantaneele `runlift.sql` și `sala.sql` au
fost regenerate din producție. Testele încarcă acum cele trei migrări din instantanee.

## Migrări aplicate — prima probă, analiza sondajelor, feedback și aniversări (6 decembrie 2026)

Aplicate în producție pe 6 decembrie 2026 prin MCP `apply_migration`, în ordinea din tabel.
Botul rula deja ultimul `main` pe Railway (`266ae9c`), condiția migrării de aniversări.
Toate doar adaugă: tabele noi, coloane nullabile și `create or replace`.

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20261206200154 | `runlift_prima_proba` | runlift | `public_trial_config()` întoarce și `next_session`: primul antrenament din următoarele 14 zile, cu ora și locul. [SQL](supabase/sql/supabase-migration-prima-proba.sql) |
| 20261206200214 | `sala_09_analiza_sondaje` | runlift + public | `training_sessions.poll_recorded_at` + `poll_roster`, completate de triggerul `sala_capture_poll` la primul sondaj trimis. `admin_sala_date` trimite `poll_roster`; `admin_sala_voturi` aduce jurnalul de voturi al unui antrenament. [SQL](supabase/sql/supabase-migration-sala-analiza-sondaje.sql) |
| 20261206200231 | `sala_10_feedback` | public | Tabelele `telegram_feedback` și `telegram_member_profiles` și funcțiile botului, toate doar pentru rolul de serviciu. [SQL](supabase/sql/supabase-migration-sala-feedback.sql) |
| 20261206200306 | `sala_11_aniversari` | runlift + public | Tabelele `telegram_birthday_preferences` și `telegram_birthday_deliveries`, funcțiile botului și RPC-urile `admin_sala_*_birthday*`. Datele preluate din profiluri au fost 0 rânduri. [SQL](supabase/sql/supabase-migration-sala-aniversari.sql) |
| 20261206200335 | `sala_12_feedback_admin` | runlift + public | Coada `runlift.telegram_feedback_invites`, raportul `admin_sala_feedback_dashboard`, profilul și invitațiile din admin, plus `claim_`/`finish_telegram_feedback_invite` pentru bot. [SQL](supabase/sql/supabase-migration-sala-feedback-admin.sql) |

Verificat după aplicare: tabelele noi au RLS pornit, iar `anon` și `authenticated` nu au drepturi pe ele;
`anon` nu poate chema funcțiile botului din `public`. Ca `anon`, cititul din `telegram_feedback` e
refuzat. `public_trial_config()` întoarce `next_session`. `get_advisors`: nicio clasă nouă de
problemă (funcțiile `admin_*` noi au același avertisment ca celelalte, protejate prin token).

Instantaneele `runlift.sql` și `sala.sql` au fost regenerate. `scripts/schema-snapshot-sala.sql`
include acum tabelele și funcțiile de feedback și aniversări, iar constrângerile CHECK sunt scrise
după funcții, fiindcă `telegram_birthday_preferences` cheamă `telegram_birthday_date_valid`.
`MIGRARI_NEAPLICATE` e golită, inclusiv de migrările giveaway-ului, care erau deja live.

---

## Migrări aplicate — giveaway-ul de pe Instagram (15–18 noiembrie 2026)

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20261115053811 | `runlift_giveaway` | runlift | Tabelele, garda de înscriere și fluxul de extragere. [SQL](supabase/sql/supabase-migration-giveaway.sql) |
| 20261118195302 | `runlift_giveaway_inchidere_manuala` | runlift | Adaugă oprirea înscrierilor din admin și sincronizează oprirea cu înscrierile în curs. [SQL](supabase/sql/supabase-migration-giveaway-inchidere-manuala.sql) |

Din 6 decembrie 2026, ambele sunt în instantaneul `supabase/schema/runlift.sql`. [Planul de implementare](docs/plans/2026-11-14-0736-feat-giveaway-instagram-plan.md)

- `runlift.giveaways` (un rând pe giveaway: `slug`, titlu, perioadă, copia câștigătorului, totalul de la încheiere) și `runlift.giveaway_entries` (participările). RLS pornit, fără politici; `anon` și `authenticated` n-au niciun drept, `service_role` are doar INSERT pe participări.
- Triggerul `giveaway_entries_guard_trg`: serverul atribuie giveaway-ul curent și refuză înscrierea din afara perioadei (`giveaway_neinceput`, `giveaway_inchis`, `fara_giveaway`). Trei indexuri unice pe giveaway (telefon canonic, email, cont de Instagram) opresc dublurile.
- `runlift.public_giveaway()`: giveaway-ul curent, perioada și starea, fără numere și fără date personale.
- Funcțiile `runlift.admin_giveaway_*` verifică tokenul și înregistrează acțiunile în `admin_events` fără nume sau contacte. Ștergerea elimină rândul din tabel.

Campaniile se lansează cu un rând în `runlift.giveaways` și conținutul din cod. [Ghidul de lansare](GHID-GIVEAWAY.md)

### Extragerea din ecranul dedicat

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20261203055417 | `runlift_giveaway_extragere_verificata` | runlift | Verifică sub blocaj că persoana extrasă și starea confirmării coincid cu ce a văzut organizatorul. [SQL](supabase/sql/supabase-migration-giveaway-extragere-verificata.sql) |

Aplicată în producție pe 3 decembrie 2026, înainte de publicarea adminului.

### Vizibilitatea butonului Giveaway pe pagina principală

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20261119053840 | `runlift_homepage_giveaway` | runlift | Adaugă `homepage_settings.giveaway_visible` și comutatorul din Site → Giveaway. [SQL](supabase/sql/supabase-migration-homepage-giveaway.sql) |

Migrarea a fost aplicată pe 19 noiembrie 2026. Butonul pornește afișat, iar `public_homepage()` întoarce alegerea salvată. RPC-ul de scriere verifică sesiunea de admin și înregistrează schimbarea în `admin_events`.

---

## Migrări aplicate — alerta de inactivitate și istoricul probelor (12 octombrie 2026)

Planul `docs/plans/2026-10-11-2142-feat-alerta-inactivitate-si-istoric-probe-plan.md`. Ambele doar adaugă (tabele, coloane nullabile, funcții, triggere), deci au fost aplicate înaintea botului nou, fără efect asupra botului vechi:

1. `supabase/sql/supabase-migration-sala-inactivitate.sql` (`sala_07_inactivitate`) — `public.inactivity_reviews` (un ciclu de alertă pe membru, cel mult unul activ) și funcțiile `public.inactivity_*`: candidații zilei (3 săptămâni cu antrenamente fără „Da"), decizia atomică (prima câștigă), întreținerea zilnică și rezultatul scoaterii. Doar `service_role`.
2. `supabase/sql/supabase-migration-sala-istoric-probe.sql` (`sala_08_istoric_probe`) — `public.trial_events` scris de triggere AFTER pe `trial_prospects`, `trial_bookings`, `trial_questions`, `trial_messages`; coloanele `telegram_first_name` / `telegram_last_name` pe `trial_prospects`; cheia `events` în `runlift.admin_trial_data`. Cele 3 persoane existente au primit câte un eveniment „a pornit botul", marcat reconstituit.

Aplicate în producție pe 12 octombrie 2026 prin MCP `apply_migration`. Verificat după aplicare: `anon` nu citește tabelele și nu cheamă funcțiile, `service_role` da; 4 triggere active; un test într-o tranzacție anulată (mesaje oprite + repornite) a scris exact 2 evenimente și n-a lăsat nimic; 3 candidați la alertă în ziua aplicării. Corpul live al `admin_trial_data` era identic cu instantaneul înainte de înlocuire. Instantaneele `sala.sql` și `runlift.sql` regenerate (diferența e exact migrarea; `scripts/schema-snapshot-sala.sql` include acum tabelele noi, funcțiile `inactivity_*` și coloanele identity); `MIGRARI_NEAPLICATE` golită.

---

## Migrare aplicată — ordinea homepage-ului și locul antrenamentelor (11 octombrie 2026)

`supabase/sql/supabase-migration-homepage-ordine-locatie.sql` adaugă `runlift.homepage_settings` (un rând, `trial_first`), `runlift.public_homepage()` (ordinea + `public.bot_config.location`, pentru site) și `runlift.admin_set_homepage_order()` (comutatorul din tabul Coming Soon). Nu atinge `public.bot_config`. Se poate rula de mai multe ori.

Aplicată în producție pe 11 octombrie 2026 prin MCP `apply_migration` (`runlift_homepage_ordine_locatie`). Verificat după aplicare: `public_homepage()` ca `anon` întoarce `trial_first: false` și locul din Sala → Bot; `anon` nu citește tabelul direct; un token invalid e refuzat cu `invalid_token`, fără să schimbe ordinea. Instantaneul `runlift.sql` regenerat (diferența față de cel vechi e exact migrarea; `sala.sql` neatins, `public.bot_config` doar citit); scoasă din `MIGRARI_NEAPLICATE`.

---

## Migrări aplicate — antrenamente de probă (8 octombrie 2026)

PR #64 introduce tabelele `public.trial_*` și funcțiile aferente. Aplicate în producție într-o singură tranzacție, cu funcția dezactivată, în ordinea:

1. `supabase/sql/supabase-migration-sala-probe.sql`
2. `supabase/sql/supabase-migration-trial-messages.sql`
3. `supabase/sql/supabase-migration-trial-review-fixes.sql`

A treia migrare adaugă confirmarea atomică a răspunsurilor, eliberarea mesajelor suspendate, verificarea versiunii prezenței și oprirea înscrierilor când drepturile botului nu sunt confirmate. Livrează apoi aplicația și botul compatibile; [instrucțiunile de activare](docs/features/antrenament-proba.md) descriu verificările necesare. Snapshot-urile live sunt regenerate după aplicare. Webhook-ul include `chat_join_request`; botul rulează commitul `eee0861`. Activarea înscrierilor așteaptă condițiile reale și organizatorul.

---

## Migrări aplicate în proiect (istoric live)

Aplicate prin MCP `apply_migration` (tracked în istoricul Supabase). **Cele Run + Lift** au
prefix `runlift_`:

| Versiune | Nume | Schema | Ce face |
|---|---|---|---|
| 20260720091858 | `runlift_01_schema_tables` | runlift | Tabelele Run + Lift în schema nouă |
| 20260720092132 | `runlift_02_data_registrations` | runlift | Date: înscrieri |
| 20260720092315 | `runlift_03_data_registrations_backup` | runlift | Date: arhiva de înscrieri |
| 20260720092410 | `runlift_04_data_rest` | runlift | Date: restul (config, șabloane, admin) |
| 20260720092534 | `runlift_05_functions` | runlift | Funcțiile (`public_stats`, `confirm_signup`, `template_lookup`, `admin_*`, …) |
| 20260720092558 | `runlift_06_triggers_rls_grants` | runlift | Triggere, RLS, grants |
| 20260804113546 | `runlift_align_dynamic_event_edition` | runlift | Ediția curentă citită dinamic din `app_config` |
| 20260921… | `runlift_training_reels` | runlift | Tabel `training_reels` (clipurile de antrenament — ordine, legendă, link, vizibilitate) + `public_training_reels()` și RPC-urile `admin_*_training_reel(s)`. Fișierele rămân în `public/reels/`, produse cu `npm run reel`. Vezi `supabase/sql/supabase-migration-training-reels.sql` |
| 20260807… | `runlift_waitlist_autopromote` | runlift | Auto-promovare din waitlist la ștergerea unei înscrieri (trigger + `event_capacity` + email via pg_net). Vezi `supabase/sql/supabase-migration-waitlist-autopromote.sql` |
| 2026…      | `runlift_registration_guards` | runlift | Cap capacitate + deadline pe `registrations` (trigger BEFORE INSERT → `event_full`/`registration_closed`), doar pt. formularul public; add/promote/auto-promote sar prin flag de bypass. `app_config.registration_deadline`. Vezi `supabase/sql/supabase-migration-registration-guards.sql` |
| 2026…      | `runlift_admin_events_and_edit` | runlift | Tabel `admin_events` (audit) + logare în auto-promovare; RPC `admin_list_events` (feed backoffice) + `admin_update_registration` (editare in-place, păstrează `created_at`). Vezi `supabase/sql/supabase-migration-admin-events-edit.sql` |
| 2026…      | `runlift_unsubscribe` | runlift | Dezabonare din emailurile în masă: `dezabonat_la` + `token_unsub` pe `registrations`/`launch_notifications`, RPC public `unsubscribe`, recipients (`edition2_recipients`/`waitlist_recipients`) exclud dezabonații + întorc `token_unsub`. Vezi `supabase/sql/supabase-migration-unsubscribe.sql` |
| 2026…      | `runlift_reminder_idempotent` | runlift | Reminder pre-eveniment idempotent: `broadcast_once` + `maybe_send_reminder` (fereastră de timp, server-only) + chei `event_start`/`reminder_offset_hours`. Armarea cron: `supabase/sql/supabase-cron-reminder-ARM.sql` (manual). Vezi `supabase/sql/supabase-migration-reminder-idempotent.sql` |
| 20260827   | `runlift_event_config` | runlift | Configurarea ediției trece în DB: tabelul `event_config` (document `jsonb` per rând, stări `draft`/`published`/`superseded`, RLS fără politici), validarea `event_config_validate`, citirea publică `public_config()` și RPC-urile `admin_get_event_config` / `admin_save_event_config_draft` / `admin_publish_event_config` / `admin_restore_event_config`. Publicarea scrie în ACEEAȘI tranzacție cele cinci scalare din `app_config` citite de guard-uri — de aici încolo nu mai există desincronizare de aliniat manual. Vezi `supabase/sql/supabase-migration-event-config.sql` |
| 20260827   | `runlift_event_config_seed_editia5` | runlift | Seed-ul ediției 5 transcris din `src/shared/content/edition.ts`, ca rând `published`. NU trece prin publicare: verifică întâi că scalarele din `app_config` sunt deja de acord cu documentul și crapă la nepotrivire (`seed_drift`). |
| 20260827   | `runlift_server_assigned_edition` | runlift | Politica RLS de insert public pe `registrations` si `event_waitlist` cere `editie = current_event_edition()` - clientul nu-si mai alege editia. Vezi `supabase/sql/supabase-migration-server-assigned-edition.sql` |
| 20260827   | `runlift_event_config_validate_duplicate_si_checkin` | runlift | `event_config_validate` respinge si o sectiune duplicata in `layout` (s-ar randa de doua ori) si un `checkinFrom` malformat - alinierea serverului la regulile formularului din admin. |
| 20260827   | `runlift_admin_get_event_config_vede_ciornele` | runlift | `admin_get_event_config` nu mai filtreaza pe editie: filtra pe cea curenta si astfel nu vedea ciorna editiei URMATOARE, care are alt numar. Ciorna disparea din UI si `?config=draft` cadea pe publicat. |
| 20260827   | `runlift_forteaza_editia_la_insert` + `runlift_forteaza_editia_respecta_bypass` | runlift | Trigger BEFORE INSERT care IMPUNE editia curenta pe inserarile publice (un tab vechi aterizeaza corect in loc sa fie respins). Respecta `runlift.guard_bypass`, altfel `admin_promote_waitlist` - care insereaza cu editia intrarii din waitlist, posibil arhivata - ar fi mutat oamenii in editia curenta. Vezi `supabase/sql/supabase-migration-server-assigned-edition.sql` |
| 20260827   | `runlift_publish_upsert_toate_scalarele` | runlift | Publicarea/revenirea scriu toate cele cinci scalare prin UPSERT (`scrie_scalarele_editiei`), nu `update` pe doua dintre ele: un rand lipsa ar fi lasat publicarea sa raporteze succes fara sa schimbe nimic. |
| 20260827   | `runlift_event_config_validate_search_path` | runlift | `event_config_validate` primește `search_path` pinuit și apeluri `jsonb` calificate `pg_catalog`, ca restul funcțiilor din schemă. |
| 20260827   | `runlift_reels_si_coming_soon` | runlift | `event_config_validate` acceptă cheia opțională `reels` (banda de clipuri Instagram: plafon 12, cod `^[A-Za-z0-9_-]{5,32}$` pentru că ajunge în `src`-ul unui iframe, `kind` din `(reel,p)`, fără duplicate) și secțiunea `reels` în `layout`. Plus `admin_set_coming_soon(token, show, launch_at, next_edition_at)`: petice exact trei chei pe rândul `published`, revalidează, și scrie un rând NOU (vechiul trece pe `superseded`), deci rămâne reversibil din „Versiuni anterioare". NU atinge `app_config` — niciunul din cele cinci scalare nu derivă din cheile astea. Vezi `supabase/sql/supabase-migration-reels-si-coming-soon.sql` |
| 20260904184209 | `runlift_remindere_si_renuntare` | runlift | **Remindere:** orarul devine `config.reminders` (listă în documentul de ediție, editabilă din /admin → „Eveniment"), validat de `event_config_validate` (plafon 5, avans întreg 1–720, fără avansuri duplicate, șablon din listă închisă) și copiat de `scrie_scalarele_editiei` în `app_config.reminder_schedule` — al ȘASELEA scalar. `maybe_send_reminder` parcurge orarul, cu cheie de idempotență per (ediție, avans) și fereastră de declanșare `[scadență, scadență + 2h]` în loc de `[start − avans, start]` întreagă; duce cheia șablonului în apelul de broadcast. Șablon nou `bulk_participant_reminder_final`. **Renunțare:** `token_renunt` + `renuntat_la` pe `registrations`, RPC public `decline_spot` (setează `deleted_at` → declanșează auto-promovarea existentă; refuză edițiile încheiate și cursele începute), jurnal `admin_events` cu tip `renuntare`. `edition2_recipients`, `admin_list_registrations` și `confirm_lookup` întorc `token_renunt` (pentru `{link_renunt}`). Șabloanele de reminder + promovare pierd „Check-in de la {ora_checkin}." și capătă linkul. Vezi `supabase/sql/supabase-migration-remindere-si-renuntare.sql` |
| 20260917 | `runlift_turnstile_lockdown` | runlift | **Aplicată pe 17 septembrie 2026**, ultima din deploy-ul anti-bot, după ce `submit-form` era deployat și o înscriere reală trecuse prin el. Scoate politicile și grant-urile de INSERT pentru `anon` de pe `registrations`, `event_waitlist` și `launch_notifications`: singura cale de scriere publică rămâne funcția Edge `submit-form`, care verifică tokenul Turnstile înainte de insert. Verificat după aplicare: insert direct cu cheia publishable → `42501 permission denied` pe toate trei; `public_stats` și `submit-form` răspund normal; bundle-ul de producție nu conține niciun `fetch` spre `/rest/v1/*`. Trigger-ele guard rămân active. Rollback în DOI pași (întâi frontendul, apoi SQL-ul) la finalul fișierului. Vezi `supabase/sql/supabase-migration-turnstile-lockdown.sql` |
| 20260917 | `runlift_waitlist_cap_din_config` | runlift | `waitlist_cap()` întorcea `10` scris în cod, iar `scrie_scalarele_editiei()` nu ducea niciodată `slots.waitlist` în `app_config` — câmpul „listă de așteptare" din /admin era decorativ pentru baza de date. Acum funcția citește `app_config.waitlist_capacity` (plasă: 10), publicarea scrie cheia, iar migrarea o aduce la zi din documentul deja publicat. Al ȘAPTELEA scalar derivat. Vezi `supabase/sql/supabase-migration-waitlist-cap-din-config.sql` |
| 20260917 | `runlift_reminder_orar_robust` | runlift | `maybe_send_reminder()` avea plasa pentru „orar care nu e listă", dar nu ajungea la ea: `value::jsonb` arunca excepție înainte, iar funcția e chemată de `pg_cron` din 15 în 15 minute — reminder netrimis, tăcut. Conversia stă acum într-un bloc cu `exception`. Restul funcției, neschimbat. Vezi `supabase/sql/supabase-migration-reminder-orar-robust.sql` |
| 20260825   | `runlift_soft_delete_registrations` | runlift | Ștergere logică pe `registrations` (`deleted_at`) + undo real (`admin_undelete_registration`, păstrează `id`/`created_at`) + gardă de capacitate pe `admin_add_registration` + jurnal de scrieri în `admin_events` (feed neplafonat). Indexul de unicitate devine PARȚIAL (`where deleted_at is null`), auto-promovarea trece de pe `AFTER DELETE` pe `AFTER UPDATE OF deleted_at`, iar `registrations_backup_sync` propagă `deleted_at` și pe ramura UPDATE. Vezi `supabase/sql/supabase-migration-soft-delete-registrations.sql` |
| 20260907033347 | `runlift_undo_waitlist` | runlift | Ștergere logică pe `event_waitlist` (`deleted_at`) + `admin_undelete_waitlist` (reversare, păstrează `created_at` și poziția FIFO). Indexul de unicitate devine PARȚIAL. **`event_waitlist_cap()` numără doar rândurile active** — altfel cele șterse ar fi ocupat în continuare plafonul de 10, tăcut. Toți cei opt cititori ai tabelului sunt actualizați sau notați explicit ca neschimbați. Vezi `supabase/sql/supabase-migration-undo-waitlist.sql` |
| 20260907033437 | `runlift_rejucare` | runlift | `email_log.sablon` (fără el, rejucarea unei difuzări ar ghici între două șabloane ale aceleiași audiențe) + `admin_replay_lookup`, care spune ce mod / ce șablon / ce destinatar, sau de ce nu se poate. Destinatarul se rezolvă din starea de ACUM: `participanti` din `registrations`, **`asteptare` din `launch_notifications`** (acolo își ia destinatarii `waitlist_recipients()`). `admin_list_email_log` duce coloana mai departe. Vezi `supabase/sql/supabase-migration-rejucare.sql` |
| 20260907033532 | `runlift_escaladare` | runlift | `operator_email()` + `escaladeaza()` (dedup prin `broadcast_once`, tot corpul într-un bloc cu `exception` ca alerta să nu poată anula tranzacția care a chemat-o, ambele revocate de la `anon`/`authenticated`), escaladare din triggerul de auto-promovare, și trigger nou `registrations_locuri_epuizate_trg`. Cere precondiția `runlift_undo_waitlist`. **A fost inert până pe 17 septembrie 2026**, când s-a scris `app_config.operator_email` — până atunci fiecare escaladare ieșea tăcut pe prima ramură. Vezi `supabase/sql/supabase-migration-escaladare.sql` |
| 20260919124301 | `runlift_antrenament_saptamanii` | runlift | Antrenamentul saptamanii: tabelul `weekly_workout` + cele patru RPC-uri. Vezi `supabase/sql/supabase-migration-antrenament-saptamanii.sql` |
| 20260920120025 | `runlift_program_antrenamente` | runlift | Antrenamentul devine **program numerotat**: `numar` (pozitia, 1...N fara goluri), `activ` → `vizibil` (per saptamana), unicitatea trece pe un publicat per numar. Trei functii sterse inainte de recreare (retur/semnatura schimbate), doua noi (`admin_move_`/`admin_delete_weekly_workout`), `public_weekly_workout()` → `public_weekly_workouts()`. Renumerotarea trece prin interval-tampon negativ: indexul unic e PARTIAL, deci neamanabil. Vezi `supabase/sql/supabase-migration-program-antrenamente.sql` |
| 20261003090408 | `sala_01_copie_siguranta` | sala_copie_20261003 | **Prima migrare a grupului de antrenament** (fostul gym-app + botul), înainte de mutarea lui în adminul Run + Lift — planul `docs/plans/2026-10-03-1107-feat-botul-si-prezentele-in-admin-plan.md`. Copie a celor opt tabele din `public` (`members` 35, `payments` 16, `training_sessions` 22, `attendance` 449, `attendance_log` 642, `bot_config` 1, `bot_actions` 3, `telegram_unmatched` 1 rânduri) într-o schemă SEPARATĂ, neexpusă prin API (cererea REST răspunde `PGRST106`), cu drepturile revocate. Nu atinge tabelele originale. Instantaneul lor pentru teste: `supabase/schema/sala.sql`, generat de `scripts/schema-snapshot-sala.sql`. Vezi `supabase/sql/supabase-migration-sala-copie-siguranta.sql` |
| 20261003090943 | `sala_02_functii_admin` | runlift + public | **Adminul ajunge la tabelele grupului.** Douăsprezece funcții `runlift.admin_sala_*` (SECURITY DEFINER, verifică tokenul de sesiune): citirea în bloc pentru ecrane, rezumatul pentru cardul de pe pornire, prezența de mână (jurnal cu sursa `manual`), anularea/reactivarea unei zile, setările botului (validate: zile 0–6 fără dubluri, ore `HH:MM`, prag 0–999, text de sondaj ≤ 80/32 caractere, gol = textul de azi), pornit/oprit, comenzile `send_poll`/`send_summary`/`send_reminder`/`send_message`, scoaterea din grup (refuză adminii și membrii fără cont de Telegram), editarea, legarea, crearea și unirea membrilor. Fiecare scriere lasă un rând `sala_*` în `admin_events`, cu numele adminului (`sala_jurnal`); fluxul de activitate al edițiilor nu le arată (listă albă). Plățile nu apar în nicio citire. Patru coloane noi, nule: `bot_config.poll_title`/`poll_yes_label`/`poll_no_label` și `training_sessions.poll_wording` (copia textului cu care a plecat sondajul) — botul de acum nu le citește. **Închide `public.merge_members`**: SECURITY DEFINER, fără verificare de apelant, executabilă de oricine prin PUBLIC; acum doar `postgres` + `service_role` (gym-app o cheamă cu cheia de service, deci nu e afectat). `get_advisors`: nicio clasă nouă de problemă. Instantaneele `runlift.sql` și `sala.sql` regenerate. Vezi `supabase/sql/supabase-migration-sala-functii-admin.sql` |
| 20261003173839 | `sala_03_corecturi` | runlift | Corecturile din review-ul ramurii, doar `create or replace` pe funcții existente (fără coloane, fără drepturi noi). `admin_list_events` nu mai întoarce rândurile `sala_*` — limita de 200 se aplica înaintea listei albe din client, deci prezențele marcate de mână împingeau renunțările afară din „Activitate recentă". `admin_sala_rezumat` spune `poll_sent` (cardul nu mai arată „0 vin" pentru un antrenament fără sondaj). `admin_sala_salveaza_config` nu mai scrie `enabled` peste un rând existent — îl schimbă doar comutatorul. `admin_sala_comanda` refuză sondajul/reminderul „acum" pentru un mâine anulat (`antrenament_anulat`) și nu mai pune a doua oară în coadă o comandă la fel care așteaptă. Anularea unei zile fără rând ia ora și locul din setările botului. `get_advisors`: nicio clasă nouă. Instantaneul `runlift.sql` regenerat (`sala.sql` neatins: tabelele din `public` nu se schimbă). Vezi `supabase/sql/supabase-migration-sala-corecturi.sql` |
| 20261003175122 | `sala_04_mai_putine_date` | runlift | A doua rundă din review, tot doar `create or replace`. `admin_sala_date` nu mai trimite telefonul și emailul membrilor (niciun ecran nu le arată). `admin_sala_porneste_bot` creează rândul de setări dacă lipsește, în loc să raporteze o oprire care n-a schimbat nimic. `admin_sala_salveaza_config` taie orice spațiu alb din jurul textelor, nu doar spațiile. Instantaneul `runlift.sql` regenerat. `scripts/schema-snapshot-sala.sql` prinde de acum și triggerele tabelelor grupului (azi nu există niciunul, deci `sala.sql` nu se schimbă). Vezi `supabase/sql/supabase-migration-sala-mai-putine-date.sql` |
| 20261004192325 | `sala_05_scoateri` | runlift | A treia rundă din review, doar `create or replace` pe `admin_sala_date`. Întoarce și `scoateri`: ultima comandă `kick_member` a fiecărui membru, oricât de veche. Până acum ecranele o căutau doar printre ultimele 30 de `comenzi`, deci după 30 de comenzi mai noi o scoatere eșuată dispărea din „Scoateri eșuate” și nu se mai putea reîncerca. Fără coloane și fără drepturi noi. Corpul din producție are același md5 ca instantaneul `runlift.sql` (actualizat). `get_advisors`: nicio clasă nouă. Vezi `supabase/sql/supabase-migration-sala-scoateri.sql` |
| 20261007142209 | `sala_06_ziua_din_telegram` | runlift + public | **Ziua de antrenament condusă din Telegram** (planul `docs/plans/2026-10-06-2353-feat-ziua-de-antrenament-din-telegram-plan.md`, U1), aplicată pe 7 octombrie 2026 la două minute după ce botul nou (`b24b6b1`) a trecut de `/health` pe Railway — ordinea din `bot/README.md`, „Lansarea". Coada botului (`public.bot_actions`) primește `cancel_session`, `reactivate_session`, `move_session` și `add_session`. `admin_sala_seteaza_antrenament` ia un motiv opțional (≤ 200 de caractere) și, când starea se schimbă pe un antrenament cu sondajul deja în grup, pune în coadă anunțul anulării sau al reactivării; o anulare și o reactivare a aceleiași zile, ambele în așteptare, se anulează reciproc. Semnătura veche, cu trei parametri, e ștearsă; drepturile noii semnături sunt cele ale celorlalte `admin_sala_*`. `admin_sala_date` spune pentru fiecare comandă `sursa`, `organizator` și `data`. Coada era goală la aplicare (doar comenzi `done`). `get_advisors`: nicio clasă nouă. Instantaneele `runlift.sql` și `sala.sql` regenerate (diferența față de cele vechi e exact migrarea); scoasă din `MIGRARI_NEAPLICATE`. Vezi `supabase/sql/supabase-migration-sala-ziua-din-telegram.sql` |

**Verificarea copiei de siguranță, înainte de U11.** Criteriul din plan („niciun tabel nu are mai puține
rânduri decât în copie") pică și fără pierderi: adminul șterge legitim rânduri (prezență golită,
unirea a doi membri, un cont necunoscut legat sau făcut membru). Se verifică pe cheia primară,
iar fiecare rând dispărut trebuie explicat:

- de un eveniment `sala_*` din `admin_events`;
- de bot, care șterge singur un cont din `telegram_unmatched` când îl leagă de un membru, fără
  eveniment `sala_*`;
- de gym-app, cât a rulat (până pe 25 decembrie 2026): ștergea plăți, iar „anularea” ștergerii le punea înapoi cu alt
  `id`. O plată din copie care lipsește poate fi deci una reintrodusă, nu una pierdută: caut-o
  după membru, sumă și dată înainte s-o numeri pierdere.

Numărul simplu de rânduri rămâne criteriu doar pentru `training_sessions`, `attendance_log` și
`bot_actions`, din care nimic nu șterge. `payments` se verifică tot pe cheie, ca mai jos:

```sql
-- Rânduri din copie care lipsesc acum, pe tabel (repetă pentru fiecare tabel cu `id`).
select 'members' tabel, c.id, c.full_name from sala_copie_20261003.members c
 where not exists (select 1 from public.members m where m.id = c.id)
union all
select 'attendance', c.id, null from sala_copie_20261003.attendance c
 where not exists (select 1 from public.attendance a where a.id = c.id)
union all
select 'telegram_unmatched', null, c.telegram_user_id::text from sala_copie_20261003.telegram_unmatched c
 where not exists (select 1 from public.telegram_unmatched u where u.telegram_user_id = c.telegram_user_id)
union all
select 'payments', c.id, null from sala_copie_20261003.payments c
 where not exists (select 1 from public.payments p where p.id = c.id);
-- Explicațiile: select tip, detaliu, created_at from runlift.admin_events
--   where tip in ('sala_prezenta', 'sala_unire', 'sala_legare', 'sala_membru_nou') order by created_at;
```

**Migrări ale altei aplicații** (schema `public`, gym-app + bot — **hands-off**):
`ironworks_initial_schema`, `monthly_summary_security_invoker`, `telegram_bot_phase1_attendance`,
`bot_config_singleton`, `member_attendance_stats_view`, `bot_actions_queue`, `member_is_admin_v2`,
`bot_actions_add_send_poll`, `bot_config_poll_details`, `merge_members_function`,
`stats_view_add_username`, `bot_actions_add_send_summary`, `attendance_log_and_reminder`,
`auto_reminder_config`, `bot_actions_payload_send_message`.

---

## Fișiere SQL „libere" din repo (istorice)

Toate stau în `supabase/sql/`, cu numele lor — numele rămâne cheia după care le cauți aici.
Rădăcina nu mai primește fișiere SQL: build-ul pică dacă apare unul (`scripts/rootSqlGuard.ts`).

**NU** stau într-un `supabase/migrations/` local: dosarul ăla e rezervat CLI-ului Supabase,
care ar trata conținutul ca migrări de aplicat, cu o convenție de nume pe timestamp — iar
repo-ul nu deține ciclul de viață al bazei partajate. Unele au fost scrise pentru proiectul
**VECHI** `iattqvakxcgepjiecgpf` (abandonat):

| Fișier | Proiect țintă | Ce face | Stare |
|---|---|---|---|
| `supabase/sql/supabase-migration-hyrox.sql` | vechi (`iattq…`) | Ediția 2: coloana `editie` + `data_nasterii` | istoric |
| `supabase/sql/supabase-migration-email.sql` | vechi (`iattq…`) | RPC `confirm_lookup` pt. emailul de confirmare | istoric |
| `supabase/sql/supabase-roteste-secretul.sql` | vechi (`iattq…`) | Rotirea secretului de broadcast (fix securitate) | istoric |
| `supabase/sql/supabase-migration-bulk-templates.sql` | **runlift** (curent) | Seed șabloane email + `event_badge` (ediția curentă) | activ ca seed |

Doar ultimul reflectă schema `runlift` curentă și e menținut la zi (seed pentru start curat de
ediție); restul sunt păstrate ca referință.

### `supabase/sql/supabase-cron-reminder-ARM.sql` — ARMAT

Constatat live pe 25 decembrie 2026: `pg_cron` e instalat, iar job-ul `runlift_reminder` e activ. Data armării nu e consemnată. Textul de mai jos e situația din septembrie.

**`pg_cron` nu e instalat în proiect** (`pg_available_extensions` → `installed_version: null`;
`cron.job` nu există). Verificat pe 4 septembrie 2026, cu ocazia migrării
`runlift_remindere_si_renuntare`.

Consecința, care nu se vede de nicăieri altundeva: **`maybe_send_reminder()` n-a rulat
niciodată**, la nicio ediție. Funcția există din `runlift_reminder_idempotent` (7 august), dar
nimic n-o cheamă — nu există nicio cheie `once_reminder_*` în `app_config`, deci nici un
reminder automat n-a plecat vreodată. Reminderele trimise până acum au fost difuzări MANUALE
din `/admin` → „Emailuri".

Orarul din `/admin` → Eveniment → Remindere e deci configurat, dar inert, până când cineva
rulează fișierul de armare (o singură dată pe proiect). `pg_net` **e** instalat (0.20.3), deci
auto-promovarea de pe lista de așteptare — care merge tot prin `net.http_post` — chiar
funcționează; doar cron-ul lipsește.

**Reverificat pe 16 septembrie 2026:** neschimbat. `pg_cron` tot `installed_version: null`,
tot zero chei `once_reminder_*`. În plus, `email_log` n-are **niciun** rând cu
`mod = 'broadcast'`, pe nicio ediție — confirmarea independentă că ceasul n-a plecat niciodată.
Reminderele edițiilor 5 și 6 apar ca `mod = 'admin'` (28 de rânduri pe ediția 6).

Ecranul nu mai afirmă însă contrariul. PR #27 (fără migrare — doar client) derivă starea fiecărui
reminder din `email_log`: un rând scadent fără urmă în jurnal se afișează `neplecat`, nu
`programat`. Tot acolo, difuzarea manuală a reminderelor a fost retrasă din backoffice, ca
armarea să nu se facă lângă un buton care trimite același text.

**Fereastra de armare e deschisă acum:** `app_config.event_start` e `2026-09-05`, în trecut, deci
nicio fereastră de reminder nu mai e deschisă și armarea nu poate trimite nimic. Se închide în
clipa în care se publică ediția 7.

### `supabase/sql/supabase-migration-reminder-binar.sql` — APLICAT 18 septembrie 2026

Al treilea șablon de reminder, `bulk_participant_reminder_binar`: întrebarea de la 72 de ore
(„mai vii?"), cu `{link_renunt}` ca singură acțiune. Nu adaugă schemă — un singur `insert` în
`runlift.email_templates`, idempotent prin `on conflict (cheie) do nothing`, ca să nu suprascrie
un text editat între timp din `/admin` → „Șabloane".

Clientul îl cunoaște deja (`REMINDER_TEMPLATE_KEYS`, `ETICHETE_SABLOANE`, help-ul din tabul
„Șabloane"), deci până la aplicare cheia apare în selectorul de orar fără să aibă text în DB.
**Aplică migrarea înainte de a pune un rând de orar pe ea.**

Aplicat pe 18 septembrie 2026 (insertul, direct în SQL — nu adaugă schemă). Tot atunci
`send-email` a primit cheia în `TEMPLATES_PERMISE` din modul `broadcast`: până atunci un rând
de orar pus pe „binar" pleca tăcut pe textul reminderului obișnuit. Alinierea celor două liste
o păzește `tests/unit/edge/sendEmail.test.ts`.

Rândul la `offsetHours: 72` nu vine din migrare — orarul e al operatorului și se scrie din
`/admin` la configurarea ediției.

### `supabase/sql/supabase-migration-antrenament-saptamanii.sql` — APLICAT 19 septembrie 2026

Antrenamentul săptămânii: tabelul `weekly_workout` (rânduri `published`/`superseded`, un singur
publicat), plus `admin_save_weekly_workout`, `admin_list_weekly_workout`,
`admin_restore_weekly_workout` și `public_weekly_workout`.

Nu atinge nimic existent — tabel nou, funcții noi, fără trigger și fără `app_config`. Se poate
aplica oricând, independent de celelalte migrări neaplicate.

Două reguli trăiesc în RPC pentru că formularul nu e singura cale spre tabel: salvarea cu
comutatorul pornit și corpul gol se refuză (`workout_empty`), iar o salvare care schimbă doar
comutatorul peticește rândul publicat în loc să scrie o versiune nouă. Vezi
`docs/plans/2026-09-19-1151-feat-antrenamentul-saptamanii-si-admin-cronologic-plan.md` (KTD5, KTD9).

Tabelul n-are `grant select` pentru `anon` deloc, pe lângă RLS fără politici — cu un strat mai
strict decât `event_config`, fiindcă nimic din el nu se citește vreodată direct din browser.

Instantaneul `supabase/schema/runlift.sql` conține migrarea, deci testele SQL o acoperă. **Un
instantaneu verde nu înseamnă bază migrată** — asta a fost verificat separat, în proiectul real.

Verificat la aplicare (19 septembrie 2026), direct în `ironworks-gym`:

| Ce | Așteptat | Găsit |
|---|---|---|
| Tabelul | există | da |
| RLS | pornit, fără politici | pornit, 0 politici |
| Indecși | pkey + publicat-unic + istoric | 3 |
| Funcții | 4 | 4 |
| `anon` poate face `select` pe tabel | nu | nu |
| `anon` poate chema `public_weekly_workout()` | da | da |
| `public_weekly_workout()` fără rânduri | `null` | `null` |
| `admin_save_weekly_workout` cu token inventat | refuz, fără scriere | refuzat, 0 rânduri |

Nu s-a scris niciun rând de test în producție — tabelul a rămas gol pentru primul antrenament
real.

**Înlocuită parțial** de `supabase-migration-program-antrenamente.sql` (mai jos): tabelul rămâne,
dar capătă `numar`, `activ` devine `vizibil`, iar trei dintre cele patru funcții sunt rescrise.

### `supabase/sql/supabase-migration-program-antrenamente.sql` — APLICAT 20 septembrie 2026

Antrenamentul săptămânii devine **program numerotat**: Săptămâna 1…N, parcurgibil de la început
de cine abia se apucă de alergat. Pe `weekly_workout` apare `numar int not null` (poziția în
program), `activ` se redenumește `vizibil` (per săptămână, nu pe toată pagina), iar unicitatea
trece de la „un singur publicat în tot tabelul" la „un singur publicat **per număr**".

Decizii: `docs/plans/2026-09-20-0838-feat-programul-antrenamentelor-pe-saptamani-plan.md`.

**Precondiție:** `supabase-migration-antrenament-saptamanii.sql`, deja aplicată pe 19 septembrie.

> ### ⚠️ ORDINE OBLIGATORIE: migrarea ÎNTÂI, merge-ul în `main` după
>
> Merge-ul în `main` **este** deploy-ul (Vercel, prin CI), dar migrarea se aplică
> manual. Cele două nu sunt atomice, iar ordinea decide cât durează stricăciunea:
>
> | Ordine | Fereastra de stricăciune |
> |---|---|
> | Migrare, apoi merge | **un ciclu de build+deploy** (sub 4 minute). Frontend-ul vechi cheamă `public_weekly_workout`, care tocmai a dispărut → `/antrenament` arată ecranul de eroare atâta timp |
> | Merge, apoi migrare | **nemărginită** — ține până când își amintește cineva să aplice SQL-ul |
>
> Partea tăcută a ordinii greșite e mai rea decât cea zgomotoasă. `/antrenament`
> cel puțin **eșuează vizibil**. Dar vechiul `admin_list_weekly_workout(uuid)` are
> aceeași semnătură ca noul, deci **încă rezolvă** — întoarce rânduri cu `activ` și
> fără `numar`, iar ecranul de admin randează un program greșit în loc să se
> oprească. (Clientul se apără acum de asta — vezi `listWeeklyWorkout` în
> `src/features/admin/zones/antrenamente/api.ts` — dar apărarea e a clientului nou, nu a celui deployat.)

**Premisă de date:** tabelul era **gol** în producție la scrierea migrării (verificat direct în
`ironworks-gym`, 20 septembrie 2026: 0 rânduri). De asta `numar int not null` se adaugă fără
`default` și fără backfill. Dacă între timp s-a scris primul antrenament real, adaugă coloana
fără `not null`, rulează `update runlift.weekly_workout set numar = 1 where numar is null;` și
abia apoi pune `not null` — e un pas în plus, nu alt plan. **Verifică asta înainte de aplicare.**

⚠️ **Trei funcții se șterg înainte de a fi recreate**, fiindcă `create or replace` nu schimbă
tipul de retur și nu înlocuiește o semnătură diferită — o *suprasolicită*. Fără `drop`,
`admin_save_weekly_workout` ar rămâne în două variante și PostgREST ar putea alege alta decât
cea vrută. `drop function` ia și grant-urile cu el, deci fiecare funcție recreată le primește
din nou. Un test din `tests/unit/sql/antrenament.test.ts` numără intrările din `pg_proc`.

`public_weekly_workout()` (singular) **dispare**; o înlocuiește `public_weekly_workouts()`, care
întoarce tot programul vizibil ca array (array gol, nu `null`, când nu e nimic de arătat).
Funcții noi: `admin_move_weekly_workout`, `admin_delete_weekly_workout`.

**Renumerotarea trece printr-un interval-tampon negativ, nu printr-un singur `update`.** Indexul
de unicitate e *parțial*, deci nu poate fi `deferrable` (numai constrângerile pot, iar o
constrângere unică parțială nu există în Postgres). Măsurat pe instantaneu: schimbul a două numere
dintr-un `update … case` pică cu `duplicate key`, la fel orice `numar + 1` pe mai multe rânduri;
`numar - 1` trece, dar doar fiindcă inserările lasă rândurile în ordine fizică crescătoare — o
coincidență, nu o garanție.

Aplicată ca `runlift_program_antrenamente` (`20260920120025`), prin MCP `apply_migration` — care
rulează deja în tranzacție, deci `begin;`/`commit;` din fișier au fost scoase la aplicare. Pentru
cine rulează fișierul de mână (SQL Editor), ele trebuie păstrate: acolo nimic altceva nu asigură
atomicitatea.

Verificat la aplicare (20 septembrie 2026), direct în `ironworks-gym`:

| Ce | Așteptat | Găsit |
|---|---|---|
| Rânduri în tabel, înainte de aplicare | 0 (premisa migrării) | 0 |
| Coloana `numar` | există, `not null` | da |
| Coloana `activ` | nu mai există | redenumită `vizibil` |
| Index `weekly_workout_un_singur_publicat` | dispărut | da |
| Index `weekly_workout_un_publicat_pe_numar` | prezent, unic parțial | da |
| Index `weekly_workout_program` | prezent | da |
| Funcții `*weekly_workout*` în `pg_proc` | 6 (nu 7, nu 4) | 6 |
| `admin_save_weekly_workout` | 5 argumente | `(uuid, uuid, text, text, boolean)` |
| `public_weekly_workout()` (singular) | nu mai există | da |
| RLS | pornit, fără politici | pornit, 0 politici |
| `anon` poate face `select` pe tabel | nu | nu |
| `anon` poate chema `public_weekly_workouts()` | da | da |
| `public_weekly_workouts()` pe tabel gol | `[]`, nu `null` | `[]` |
| `admin_save_weekly_workout` cu token inventat | refuz, fără scriere | refuzat, 0 rânduri |
| `get_advisors` (security) după DDL | doar tiparele preexistente ale schemei | doar ele |

Nu s-a scris niciun rând de test în producție — tabelul a rămas gol pentru prima săptămână reală.

### `supabase/sql/supabase-migration-clipuri-youtube.sql` — APLICAT 21 septembrie 2026

Clipurile de antrenament trec de la fișiere proprii la YouTube. `fisier` devine `youtube_id`,
`poster` dispare, constrângerea de cale se înlocuiește cu una pe forma identificatorului
(11 caractere), iar cheia din JSON-ul public devine `youtube`.

`url` nu se atinge: linkul de sub card rămâne Instagram. Vezi
`docs/plans/2026-09-21-1236-feat-clipuri-din-youtube-plan.md` (KD4).

**Semnătura salvării se schimbă**, deci `create or replace` ar fi lăsat două supraîncărcări.
`admin_save_training_reel` cu șapte argumente e ștearsă explicit înainte de a se crea cea cu
șase, iar grant-ul se reface pe semnătura nouă.

Aplicată cu tabelul GOL — verificat înainte (`select count(*) … → 0`), deci redenumirea n-a avut
rânduri de convertit și constrângerea nouă n-a avut ce respinge.

Verificat la aplicare (21 septembrie 2026), direct în `ironworks-gym`:

| Ce | Așteptat | Găsit |
|---|---|---|
| Coloane | fără `fisier`, fără `poster` | `id, numar, youtube_id, caption, url, vizibil, creat_la` |
| Constrângeri `check` | youtube + caption + url | exact cele trei |
| Indecși | pkey + numar-unic + youtube-unic | 3 |
| `admin_save_training_reel` | o singură semnătură | una, cu șase argumente |
| `get_advisors` (security) | doar tiparele preexistente ale schemei | doar ele |

Numele migrării în Supabase e `runlift_clipuri_din_youtube`. A fost aplicată întâi fără prefixul
`runlift_` și redenumită imediat, ca să nu rupă convenția din runbook.

**Fereastră de incompatibilitate, între aplicare și merge.** Migrarea a fost aplicată ÎNAINTE ca
frontendul nou să ajungă pe site. Cât timp `main` n-a primit branch-ul `feat/clipuri-din-youtube`:

- Pagina publică e neatinsă — banda e goală, deci RPC-ul întoarce `[]` indiferent de numele cheilor.
- **`/admin` → „Clipuri" NU poate salva.** Adminul livrat cheamă supraîncărcarea cu șapte argumente,
  care a fost ștearsă; PostgREST răspunde „function not found". Nu e o defecțiune de investigat, e
  fereastra asta. Se închide la merge.

Ordinea inversă (merge întâi, migrare după) ar fi rupt pagina publică în loc de un tab de admin pe
care îl folosește o singură persoană, deci a fost preferată asta. Fereastra se ține scurtă.

**Cum se dă înapoi.** Nu există migrare de retur separată, fiindcă tabelul era gol: nu se pierde
nimic. Dacă totuși trebuie întors (de exemplu branch-ul nu mai ajunge pe `main`), ăsta e inversul,
pas cu pas — de rulat ÎNTREG, într-o singură tranzacție:

```sql
alter table runlift.training_reels drop constraint training_reels_youtube_ok;
alter table runlift.training_reels rename column youtube_id to fisier;
alter table runlift.training_reels add column poster text not null default '';
alter table runlift.training_reels
  add constraint training_reels_fisier_ok check (fisier ~ '^/reels/[a-z0-9-]+\.mp4$'),
  add constraint training_reels_poster_ok check (poster = '' or poster ~ '^/reels/[a-z0-9-]+\.jpg$');
alter index runlift.training_reels_un_youtube rename to training_reels_un_fisier;
drop function runlift.admin_save_training_reel(uuid, uuid, text, text, text, boolean);
```

Apoi se rulează din nou `supabase-migration-training-reels.sql` (creează la loc cele patru funcții
cu forma veche și grant-urile lor; `create table if not exists` nu atinge tabelul existent) și se
regenerează instantaneul. **Inversul e valid doar cât timp tabelul e gol** — un rând cu identificator
YouTube n-ar trece constrângerea de cale.

### `supabase/sql/supabase-migration-anunt-istoric.sql` — APLICAT

Constatat live pe 25 decembrie 2026: `runlift.anunt_recipients(text[])` există, iar instantaneul îl conține. Data aplicării nu e consemnată. Textul de mai jos e cel de dinainte.

Anunțul de ediție nouă către toți participanții de până acum. Trei piese: `unsubscribe()` se
aplică persoanei (toate rândurile aceleiași adrese, în ambele tabele), `anunt_recipients()`
(nechemabilă cu cheia publică) și șablonul `bulk_participant_anunt`.

**Precondiție de producție, NU de schemă:** funcția Edge `send-email` deployată e din
4 septembrie 2026 — fără modurile `preview`, `replay`, `alert` (valul 5) și fără scrierea
`sablon` în jurnal. Redeploy-ul ei din `main` se face și se verifică ÎNAINTE (U0 din
`docs/plans/2026-09-17-1517-feat-anunt-catre-toti-participantii-plan.md`), apoi migrarea,
apoi deploy-ul cu modul `anunt`.

Pe 17 septembrie 2026, interogarea de control (fără funcție) dă **68** de destinatari. La
aplicare, compară `select count(*) from runlift.anunt_recipients()` cu ea și notează valoarea.

⚠️ Rescrie `unsubscribe()`, folosită de linkul din fiecare email deja trimis. Verifică
dezabonarea pe o adresă de test înainte să consideri migrarea aplicată (pașii sunt în coada
fișierului).

### `supabase/sql/supabase-migration-anunt-rejucare.sql` — APLICAT

Constatat live pe 25 decembrie 2026. Data aplicării nu e consemnată.

`admin_replay_anunt_lookup()` — rejucarea unui anunț eșuat, reluând subiectul și textul din
jurnal (operatorul își editează anunțul, deci șablonul ar retrimite alt mesaj).
**Precondiție:** `supabase/sql/supabase-migration-anunt-istoric.sql`, fiindcă citește `anunt_recipients()`.

### `supabase/sql/supabase-migration-undo-waitlist.sql` — APLICAT 7 septembrie 2026

Ștergere logică pe `event_waitlist` + `admin_undelete_waitlist`, cu paritate față de
`runlift_soft_delete_registrations`. Aplicat pe 7 septembrie 2026 ca `runlift_undo_waitlist` (`20260907033347`).

Ce atinge, cu enumerarea completă a cititorilor — un cititor uitat nu dă eroare, dă un rezultat
greșit în tăcere:

- `deleted_at` + index parțial pe `(lower(email), editie)`, ca re-înscrierea aceleiași adrese să
  nu pice pe un rând pe care nimeni nu-l mai vede;
- **`event_waitlist_cap()`** — plafonul de 10 număra TOATE rândurile ediției. Fără corecție,
  rândurile șterse ar fi continuat să ocupe plafonul: lista ar fi arătat 7 oameni în backoffice
  și ar fi respins al optulea cu `waitlist_full`. Plafonul se extrage în `runlift.waitlist_cap()`,
  citit acum din două locuri;
- `admin_delete_waitlist` (devine logică, cu jurnal), `admin_undelete_waitlist` (nou, reversare
  cu gărzi `waitlist_full` / `duplicate_email` / `not_found`);
- cititorii care trebuie să ignore rândurile retrase: `admin_list_waitlist`,
  `admin_promote_waitlist`, `auto_promote_from_waitlist`, `public_stats`, `admin_list_editions`.

Ce **nu** se schimbă, notat ca să nu pară scăpat: `admin_create_edition` (`max(editie)` trebuie
să vadă și rândurile șterse) și ștergerea FIZICĂ a rândului la promovare — manuală sau automată.
Un soft-delete acolo ar face `admin_undelete_waitlist` să readucă pe listă pe cineva deja înscris;
așa, undo-ul pe un rând promovat între timp întoarce `not_found`, iar backoffice-ul spune unde e
persoana.

### `supabase/sql/supabase-migration-rejucare.sql` — APLICAT 7 septembrie 2026

Rejucarea unei trimiteri eșuate prin fluxul modului ei. Aplicat pe 7 septembrie 2026 ca
`runlift_rejucare` (`20260907033437`). Funcția Edge — modul `replay`, care depinde de RPC-ul de
aici — **încă nu e deployată**: `supabase functions deploy send-email --no-verify-jwt`.

- **`email_log.sablon`** — coloană nouă. Fără ea, rejucarea unui `broadcast` ar trebui să ghicească
  șablonul din audiență, iar orarul de remindere are DOUĂ șabloane pentru aceeași audiență
  (`bulk_participant_reminder` și `…_final`). Ghicitul ar retrimite tăcut alt text decât cel eșuat.
  Rândurile vechi rămân cu `null`, iar ecranul spune de ce nu se pot rejuca.
- `log_emails` și `admin_list_email_log` duc coloana mai departe.
- **`admin_replay_lookup(token, log_id)`** — răspunde la „ce mod, ce șablon, ce destinatar, sau de
  ce nu se poate". Nu trimite nimic: decizia stă într-un singur loc, ca ecranul și funcția Edge să
  dea același verdict. Destinatarul se rezolvă din starea de ACUM, deci filtrul de dezabonare al
  difuzării se aplică și la rejucare — exact ce sărea retrimiterea oarbă prin modul `admin`.
  Atenție la audiențe: `participanti` se rezolvă din `registrations` (`lower(email)` + `editie`),
  dar **`asteptare` se rezolvă din `launch_notifications`**, nu din `event_waitlist` — acolo își ia
  destinatarii `waitlist_recipients()`, iar tabelul „de așteptare" al ediției e o populație
  complet diferită.

`info` rămâne exclus deliberat: cooldown-ul de 10 minute și `mark_confirmation_sent` fac din
rejucare o cerere nouă, nu o reparație.

### `supabase/sql/supabase-migration-escaladare.sql` — APLICAT 7 septembrie 2026

Anomaliile de flux ajung la operator fără să treacă printr-un login. Aplicat pe 7 septembrie 2026
ca `runlift_escaladare` (`20260907033532`), DUPĂ celelalte două — precondiția din capul fișierului
o impune. Funcția Edge — modul `alert` — **încă nu e deployată**:
`supabase functions deploy send-email --no-verify-jwt`.

**Cere un pas manual în plus.** Cheia `operator_email` din `app_config` NU e scrisă de migrare:

```sql
insert into runlift.app_config (key, value)
values ('operator_email', 'adresa@exemplu.ro')
on conflict (key) do update set value = excluded.value;
```

Până atunci `escaladeaza()` nu face nimic — deliberat. O migrare care ar inventa o adresă ar
trimite alerte către nimeni, cu aerul că sistemul e armat.

Cele trei anomalii, toate de server (o eroare de JS de client sau o violare de CSP **nu** produc
niciun email — `monitoring.ts` rămâne neatins):

- **confirmare / promovare eșuată** — din funcția Edge, unde eșuează. Confirmarea e
  „fire-and-forget" din client, deci un eșec e azi invizibil pentru toată lumea;
- **promovare automată** — din trigger, într-un apel `pg_net` PROPRIU, separat de cel care duce
  emailul către persoană. Dacă acela pică, exact atunci contează cel mai mult ca operatorul să
  afle; o escaladare atârnată de același apel ar tăcea fix în cazul pe care există ca să-l prindă;
- **locuri epuizate** — trigger `AFTER INSERT` pe `registrations`. Din cele două praguri posibile
  s-a ales momentul UMPLERII, nu prima intrare pe lista de așteptare: e momentul în care operatorul
  mai poate face ceva (deschide locuri), și cade înainte ca cineva să fie întors.

Garda de deduplicare pe `(ediție, tip, cheie)` refolosește `broadcast_once` — fără ea, o funcție
care eșuează în buclă ar trimite un email la fiecare încercare și l-ar antrena pe operator să
ignore canalul. Cheia se consumă la apel, nu la trimitere, deci **toate** gărzile (adresă, secret)
stau înaintea ei; altfel o anomalie și-ar arde cheia fără să escaladeze și n-ar mai putea escalada
niciodată. `escaladeaza()` și `operator_email()` sunt amândouă revocate de la `anon`/`authenticated`
și acordate explicit lui `service_role`.

Întregul corp al lui `escaladeaza()` stă într-un bloc cu `exception`, nu doar apelul HTTP: ambele
apelante sunt triggere, deci o eroare din canalul de alertare ar urca prin trigger și ar anula
tranzacția declanșatoare — o înscriere reală respinsă fiindcă n-a mers alerta despre ea.

**Ordinea e obligatorie.** Fișierul începe cu o precondiție care crapă dacă
`supabase/sql/supabase-migration-undo-waitlist.sql` n-a rulat: `auto_promote_from_waitlist()` citește
`event_waitlist.deleted_at`, iar Postgres nu verifică corpul unei funcții plpgsql la creare — în
ordine greșită migrarea ar trece tăcut și ar exploda abia la prima renunțare reală, în tranzacția
participantului.

**Rămâne descoperit:** o promovare automată al cărei apel `pg_net` de escaladare pică el însuși.
Prinderea ei cere o reconciliere periodică (`admin_events` vs. `email_log`), deci un ceas — adică
U1 din plan.

---

## Runbook: cum adaug o migrare nouă (runlift)

1. Scrie SQL-ul (DDL) și aplică-l prin MCP `apply_migration`, cu **nume prefixat `runlift_`**
   (ex. `runlift_07_add_column_x`). Toate obiectele în schema `runlift`.
2. **Nu atinge schema `public`** (gym-app / bot Telegram).
3. Adaugă un rând în tabelul de mai sus (versiune, nume, ce face).
4. Dacă schimbi tabele expuse: verifică RLS + grants pentru rolul `anon` (insert public) și
   rulează `get_advisors` (security) după DDL.

## Legătura cu ediția

Sursa de adevăr a ediției e rândul `published` din `runlift.event_config`, editabil din
`/admin` → tabul „Eveniment". Publicarea (`admin_publish_event_config`) scrie în ACEEAȘI
tranzacție cele **șase** valori din `app_config` pe care le citesc guard-urile și cron-ul
(`current_event_edition`, `current_launch_edition`, `event_capacity`, `registration_deadline`,
`event_start`, `reminder_schedule`) — deci nu mai există drift de aliniat manual, iar
`sync-edition` a fost șters.

`src/shared/content/edition.ts` a rămas instantaneul de build (primul cadru + meta de share). Un test
opt-in (`npm run test:integration`) verifică relația care poate încă să se rupă: scalarele din
`app_config` trebuie să urmeze documentul publicat.

### Feedback și profiluri în Telegram — APLICAT 6 decembrie 2026

[Aplicați migrarea](supabase/sql/supabase-migration-sala-feedback.sql) în proiectul Supabase folosit de grupul din parc. Tabelele și funcțiile sunt accesibile doar rolului de serviciu. Răspunsurile de feedback nu conțin identificatori de membri. Profilurile și răspunsurile sunt în tabele separate. Testele încarcă migrarea peste instantaneele schemei.

### Feedback și invitații din admin — APLICAT 6 decembrie 2026

Aplicați [migrarea pentru admin](supabase/sql/supabase-migration-sala-feedback-admin.sql)
după [migrarea de feedback](supabase/sql/supabase-migration-sala-feedback.sql) și înainte de
activarea procesului Telegram pentru invitații. Migrarea adaugă raportul anonim, citirea
profilului după contul Telegram legat și coada de invitații. Funcțiile din `runlift` cer un
token de organizator. Numai rolul de serviciu poate prelua și actualiza invitații prin
funcțiile din `public`.

Invitațiile în așteptare expiră după 30 de minute. O trimitere fără rezultat după cinci minute
apare drept neconfirmată, iar botul nu o preia din nou. Testele folosesc baza locală PGlite
și date fictive.

Înainte de a scoate migrările din lista de încărcare a testelor, adăugați în
`scripts/schema-snapshot-sala.sql` obiectele de feedback din `public` și funcțiile
`claim_telegram_feedback_invite` și `finish_telegram_feedback_invite`. Regenerați ambele
instantanee de schemă.

### Urări aniversare în Telegram — APLICAT 6 decembrie 2026

Aplicați [migrarea pentru aniversări](supabase/sql/supabase-migration-sala-aniversari.sql)
după migrarea de feedback și după actualizarea botului. Migrarea preia datele și opțiunile deja
salvate în profil. Tabelele sunt rezervate rolului de serviciu, iar RPC-urile din admin cer un token
de organizator și contul Telegram legat de membru.
