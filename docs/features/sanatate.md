# Sănătate: datele de la ceas în cont

Tabul **Sănătate** din `/cont` arată membrului antrenamentele, caloriile, forma și odihna măsurate de ceasul lui. Tabul apare numai conturilor cărora li s-a dat acces (vezi „Pornirea”). Designul aprobat: <https://claude.ai/artifact/TAPvPLWThzwcBRPjs6gPq2>.

## Mărcile

Un cont are un singur ceas legat. „Schimbă ceasul” îl înlocuiește abia după ce noua marcă acceptă: zilele vechi se șterg, iar accesul la marca dinainte se retrage.

| Marca | Starea | Cum vin datele |
| --- | --- | --- |
| COROS | Merge | Le citim noi, prin serverul MCP al COROS |
| Suunto | Conectarea e scrisă, citirea nu | Le citim noi, prin serverul MCP al Suunto. El nu publică numele uneltelor și forma răspunsurilor. La prima citire jurnalul funcției primește lista uneltelor și forma răspunsurilor, fără valori (`watch-coros suunto …`). După ele se scrie citirea, în `suunto.ts` |
| Garmin | Scrisă după documentația publică, neîncercată | Le trimite Garmin singur, când se sincronizează ceasul, la o adresă pe care o știe numai el. `runlift.watch_push` le pune la omul cu acel id de Garmin. Zilele de dinainte de conectare nu vin |

Ce scrie în acord pentru fiecare marcă și domeniul pe care îl poate deschide pagina sunt în `src/features/sanatate/lib/marci.ts`. Adresele serverelor sunt în `supabase/functions/watch-coros/brands.ts`. Funcția își păstrează numele de la prima marcă, fiindcă adresa ei e deja folosită.

Garmin apare numai când funcția Edge are `GARMIN_CLIENT_ID` și `GARMIN_CLIENT_SECRET`, primite odată cu acceptarea în program. Adresa dată lui e `…/functions/v1/watch-coros/garmin/<GARMIN_PUSH_SECRET>`: documentația publică nu descrie o semnătură a pachetelor, deci adresa ține locul parolei și nu se scrie nicăieri în afară de portalul Garmin. La deconectare cerem Garmin să oprească trimiterea; ce mai vine între timp nu se păstrează. Accesul se pierde după vreo trei luni, așa că se reînnoiește o dată pe lună, când omul deschide pagina.

## Ce se vede

| Vederea | Parte | Ce spune |
| --- | --- | --- |
| Ziua | Săptămâna | Inelul se umple cu mișcarea, până la o oră; punctul înseamnă Run + Lift |
| | Cadranul de 24 de ore | Somnul cu faze, pulsul zilei și antrenamentele; lupa spune pulsul de la ora aleasă |
| | „Fă asta întâi” | Un singur sfat, după odihnă, încărcare, starea aleasă și următorul Run + Lift. Starea aleasă nu se salvează |
| | Ziua în cifre | Calorii active, pași, încărcare, recuperare, stres, puls, fiecare față de ultimele 28 de zile, și antrenamentele zilei |
| | Ce ai făcut și când, Cât de greu a fost | Șase săptămâni în minute; timpul ușor, mediu și greu al săptămânii alese |
| Antrenament | Săptămână de săptămână | Douăsprezece săptămâni de timp, încărcare, calorii, kilometri sau antrenamente, față de media celor patru dinainte |
| | În ce zone ai lucrat | Cinci zone de puls pentru săptămâna aleasă |
| | Toate antrenamentele | Lista cu filtre. Un rând deschide fișa: valorile, pulsul pe minute, zonele, turele |
| | Run + Lift, atunci și acum | Pulsul la două antrenamente care s-au suprapus cu unul din grup |
| Alergare | Forma ta, Cât ai scoate azi | Pragul, VO2 max, nivelul, față de acum patru săptămâni, și timpii estimați de COROS la 5, 10, 21 și 42 km |
| | Ritmul alergărilor, Kilometri pe săptămână | Fiecare alergare de cel puțin un kilometru, lângă ritmul de prag |
| Corp | Încărcarea ta | Încărcarea pe 7 zile, peste banda ei obișnuită |
| | Zi cu zi | Calorii, pași, recuperare sau stres în 30 de zile |
| | Tu față de tine | Somnul, pulsul în repaus și HRV față de ultimele 28 de zile |

Cum se calculează:

- **Zonele** pornesc de la pulsul de prag trimis de COROS, cu marginile lui Joe Friel: 85, 90, 95 și 100%. Ușor înseamnă sub 90%, greu de la 95%. Fără prag, efortul se împarte la 78 și 88% din pulsul maxim văzut în 90 de zile și cere trei antrenamente cu puls.
- **Banda încărcării** e între 0,8 și 1,3 din media COROS pe șase săptămâni.
- **Caloriile** sunt cele active; COROS nu trimite consumul în repaus. Pe săptămâni se adună cele de la antrenamente.
- Numele treptelor de recuperare (20, 70, 90%) și de stres (25, 50, 75) sunt ale COROS.

O valoare pe care ceasul n-o trimite deloc nu apare. Cine nu poartă ceasul noaptea vede pulsul, antrenamentele și ce lipsește.

## Ce se păstrează

| Date | Unde | De ce |
| --- | --- | --- |
| Acordul: când și pentru ce text | `runlift.watch_links` | Datele de sănătate cer acord explicit, dat separat |
| Accesul la contul de la marcă, criptat | `runlift.watch_links.tokens` | Cheia o creează baza singură și o ține în Supabase Vault, criptată la rândul ei. O citește numai funcția Edge |
| Somnul cu faze, pulsul în repaus, HRV, pulsul la zece minute | `runlift.watch_days` | Cadranul, fiolele, graficul |
| Pașii, caloriile, stresul, încărcarea, recuperarea, VO2 max și pragul, pe zi | `runlift.watch_days.stats` | Ziua în cifre, Corp, Alergare |
| Antrenamentele: început, durată, distanță, puls pe minute | `runlift.watch_workouts` | Calendarul, efortul, comparația |
| Caloriile, încărcarea, cadența, puterea, urcarea și turele fiecărui antrenament | `runlift.watch_workouts.details` | Săptămânile și fișa antrenamentului |
| Forma de acum și timpii estimați | `runlift.watch_links.fitness` | Alergare |

Nu se păstrează traseul GPS, coordonatele și locul. La fiecare citire se șterge ce e mai vechi de 90 de zile. Deconectarea șterge tot, apoi retrage accesul la marcă. Ștergerea contului șterge și datele de la ceas, iar unirea a două conturi le mută.

Textul acordului e în `Conectare.tsx` și în `lib/marci.ts`, iar versiunea lui în `ACORD` din `src/features/sanatate/data/api.ts` și în `runlift.watch_consent()`. Se schimbă împreună, iar politica din `src/features/confidentialitate` numește aceleași date. Cine a dat un acord mai vechi își vede datele de până atunci, dar nu mai primește zile noi până nu acceptă textul de acum; apoi toate cele 90 de zile se citesc din nou.

## Cum circulă datele

1. **Conectarea.** Pagina cere funcției Edge `watch-coros` adresa de autorizare. Omul acceptă la marcă și se întoarce în `/cont` cu un cod. Pagina trimite codul cu sesiunea ei, iar baza verifică că aceeași sesiune a pornit cererea. Altfel, un link trimis de altcineva ar lega ceasul omului de contul străin.
2. **Aducerea datelor.** Când membrul deschide Sănătate, funcția citește zilele lipsă, câte 14, de la cea mai nouă. Ultimele patru zile se recitesc, fiindcă ceasul se poate sincroniza târziu. Nu rulează nimic în lipsa omului.
3. **Citirea.** Pagina citește numai rândurile contului deschis, prin `runlift.member_watch`. Organizatorii nu au nicio funcție care le citește.

Accesul dat de COROS permite și scrierea în contul omului. Funcția cheamă numai uneltele de citire dintr-o listă închisă. Răspunsurile COROS sunt texte, nu un format garantat: un text necunoscut oprește citirea și lasă în jurnal numai felul erorii. Datele de performanță sunt opționale: când COROS refuză una sau textul ei nu se înțelege, restul zilei se salvează, iar în jurnal apare `watch-coros skip`.

**Neconfirmat:** fazele somnului și HRV-ul nopții sunt citite după exemplele din ghidul COROS. Primul cont de probă trebuie să aibă măcar o noapte cu ceasul la mână.

## Mutarea pe alt domeniu

Adresa nouă se adaugă în `ORIGINS` din `supabase/functions/watch-coros/handler.ts`, apoi funcția se deployează. Aplicația se înregistrează singură la fiecare marcă pentru adresa nouă, iar ceasurile legate deja rămân legate.

## Pornirea

`app_config.watch_access` decide cine vede tabul: lipsă înseamnă nimeni, o listă de id-uri înseamnă doar acele conturi, `all` înseamnă toți. În listă poate sta și o adresă de email: tabul se deschide când omul intră cu Google cu ea, apoi adresa se înlocuiește cu id-ul contului. Cine e deja conectat vede tabul oricum, ca să-și poată șterge datele. `app_config.watch_brands` decide ce mărci se pot conecta: lipsă înseamnă numai COROS, altfel o listă, de exemplu `coros, suunto`. O marcă nouă se deschide tuturor numai cu acordul ei și după ce politica de confidențialitate o numește. Pașii de lansare sunt în [MIGRATIONS.md](../../MIGRATIONS.md).
