# Sănătate: datele de la ceas în cont

Tabul **Sănătate** din `/cont` arată membrului somnul, pulsul, HRV și antrenamentele de la ceasul lui. Prima marcă e COROS. Tabul apare numai conturilor cărora li s-a dat acces (vezi „Pornirea”). Designul aprobat: <https://claude.ai/artifact/TAPvPLWThzwcBRPjs6gPq2>.

## Ce se vede

| Parte | Ce spune | De unde |
| --- | --- | --- |
| Săptămâna | Inelul se umple cu somnul, până la 9 ore; punctul înseamnă Run + Lift | `watch_days`, `watch_workouts` |
| Cadranul de 24 de ore | Somnul cu faze, pulsul zilei și antrenamentele; lupa spune pulsul de la ora aleasă | `watch_days.heart`, 144 de valori |
| „Fă asta întâi” | Un singur sfat, după somn, puls, HRV, starea aleasă și următorul Run + Lift | Calculat în pagină; starea aleasă nu se salvează |
| Tu față de tine | Valoarea zilei față de ultimele 28 de zile ale aceluiași om | `watch_days` |
| Ce ai făcut și când | Șase săptămâni, în minute | `watch_workouts` |
| Cât de greu a fost | Timpul ușor, mediu și greu, față de pulsul maxim al omului din 90 de zile. Cere trei antrenamente cu puls | `watch_workouts.heart`, o valoare pe minut |
| Run + Lift, atunci și acum | Pulsul la două antrenamente de grup | Antrenamentele care se suprapun cu unul din grup |

O valoare pe care ceasul n-o trimite deloc nu apare. Cine nu poartă ceasul noaptea vede pulsul, antrenamentele și ce lipsește.

## Ce se păstrează

| Date | Unde | De ce |
| --- | --- | --- |
| Acordul: când și pentru ce text | `runlift.watch_links` | Datele de sănătate cer acord explicit, dat separat |
| Accesul la contul COROS, criptat | `runlift.watch_links.tokens` | Cheia o creează baza singură și o ține în Supabase Vault, criptată la rândul ei. O citește numai funcția Edge |
| Somnul cu faze, pulsul în repaus, HRV, pulsul la zece minute | `runlift.watch_days` | Cadranul, fiolele, graficul |
| Antrenamentele: început, durată, distanță, puls pe minute | `runlift.watch_workouts` | Calendarul, efortul, comparația |

Nu se păstrează traseul GPS, coordonatele, locul, caloriile și scorurile COROS. La fiecare citire se șterge ce e mai vechi de 90 de zile. Deconectarea șterge tot, apoi retrage accesul la COROS. Ștergerea contului șterge și datele de la ceas, iar unirea a două conturi le mută.

Textul acordului e în `Conectare.tsx`, iar versiunea lui în `ACORD` din `src/features/sanatate/data/api.ts`. Se schimbă împreună.

## Cum circulă datele

1. **Conectarea.** Pagina cere funcției Edge `watch-coros` adresa de autorizare. Omul acceptă la COROS și se întoarce în `/cont` cu un cod. Pagina trimite codul cu sesiunea ei, iar baza verifică că aceeași sesiune a pornit cererea. Altfel, un link trimis de altcineva ar lega ceasul omului de contul străin.
2. **Aducerea datelor.** Când membrul deschide Sănătate, funcția citește zilele lipsă, câte 14, de la cea mai nouă. Ultimele patru zile se recitesc, fiindcă ceasul se poate sincroniza târziu. Nu rulează nimic în lipsa omului.
3. **Citirea.** Pagina citește numai rândurile contului deschis, prin `runlift.member_watch`. Organizatorii nu au nicio funcție care le citește.

Accesul dat de COROS permite și scrierea în contul omului. Funcția cheamă numai uneltele de citire dintr-o listă închisă. Răspunsurile COROS sunt texte, nu un format garantat: un text necunoscut oprește citirea și lasă în jurnal numai felul erorii.

**Neconfirmat:** fazele somnului și HRV-ul nopții sunt citite după exemplele din ghidul COROS. Primul cont de probă trebuie să aibă măcar o noapte cu ceasul la mână.

## Mutarea pe alt domeniu

Adresa nouă se adaugă în `ORIGINS` din `supabase/functions/watch-coros/handler.ts`, apoi funcția se deployează. Aplicația se înregistrează singură la COROS pentru adresa nouă, iar ceasurile legate deja rămân legate.

## Pornirea

`app_config.watch_access` decide cine vede tabul: lipsă înseamnă nimeni, o listă de id-uri înseamnă doar acele conturi, `all` înseamnă toți. Cine e deja conectat vede tabul oricum, ca să-și poată șterge datele. Pașii de lansare sunt în [MIGRATIONS.md](../../MIGRATIONS.md).
