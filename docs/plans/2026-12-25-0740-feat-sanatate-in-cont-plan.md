# Sănătate în cont, cu date de la ceas

Fiecare membru își conectează ceasul și vede în `/cont` propriul somn, puls, HRV și propriile antrenamente. Prima marcă e COROS. Garmin și Suunto așteaptă cererile făcute în numele organizației.

Designul aprobat: <https://claude.ai/artifact/TAPvPLWThzwcBRPjs6gPq2>.

## Ce se păstrează

| Date | Unde | De ce |
| --- | --- | --- |
| Acordul: când și pentru ce text | `runlift.watch_links` | Datele de sănătate cer acord explicit, dat separat |
| Accesul la contul COROS, criptat | `runlift.watch_links.tokens` | Cheia stă în secretele funcției Edge, nu în bază |
| Somnul cu faze, pulsul în repaus, HRV, pulsul la 10 minute | `runlift.watch_days` | Cadranul, fiolele, graficul |
| Antrenamentele: început, durată, distanță, puls pe minute | `runlift.watch_workouts` | Calendarul, efortul, comparația |

Nu se păstrează: traseul GPS, coordonatele, locul, caloriile, scorurile COROS.

Pagina arată 90 de zile, deci mai mult de atât nu se păstrează. Deconectarea șterge tot, apoi retrage accesul la COROS. Ștergerea contului șterge și datele de la ceas.

## Cum circulă datele

1. **Conectarea.** Pagina cere funcției `watch-coros` adresa de autorizare. Omul acceptă la COROS și se întoarce în `/cont` cu un cod. Pagina trimite codul cu sesiunea ei, iar baza verifică că aceeași sesiune a pornit cererea. Altfel, un link trimis de altcineva ar lega ceasul omului de contul străin.
2. **Aducerea datelor.** Când membrul deschide Sănătate, funcția citește zilele lipsă, câte 14, de la cea mai nouă. Ultimele patru zile se recitesc, fiindcă ceasul se poate sincroniza târziu. Nu rulează nimic în lipsa omului.
3. **Citirea.** Pagina citește numai rândurile contului deschis, prin `runlift.member_watch`. Organizatorii nu au nicio funcție care le citește.

Accesul dat de COROS permite și scrierea în contul omului. Funcția cheamă numai uneltele de citire dintr-o listă închisă.

## Pornirea

`app_config.watch_access` decide cine vede tabul: lipsă înseamnă nimeni, o listă de id-uri înseamnă doar acele conturi, `all` înseamnă toți. Fără rândul acesta pagina contului arată ca înainte.

1. Migrarea, secretul `WATCH_TOKEN_KEY` și funcția Edge.
2. Merge-ul.
3. Un singur cont de probă, cu ceasul lui, ca să confirmăm formatul nopților (fazele somnului și HRV nu sunt în ghidul COROS).
4. Politica de confidențialitate pe site, cu datele organizației.
5. `all`.
