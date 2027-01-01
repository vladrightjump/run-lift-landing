# Panoul personal din cont

`/cont` arată sportivului ce urmează, cum progresează și cine vine. Are patru taburi: **Acum**, **Progres**, **Grup** și **Cont**. Conturile cu acces la datele de la ceas au și [Sănătate](sanatate.md), iar taburile devin o bară care plutește.

## De unde vin datele

| Ce se vede | Sursa |
| --- | --- |
| Următoarele antrenamente | Rândurile din `public.training_sessions`; zilele fără rând se calculează din setările botului |
| Cine vine | Prenumele celor cu răspunsul „Vin”, vizibile numai celor din grup |
| Luna, totalul, seria, realizările, calendarul | Confirmările cu „Vin” din grup sau de pe site. Nu sunt o prezență verificată |
| De cât timp e în grup | Data la care a apărut în listă; fără legătură cu Telegram, data contului |
| Mesaje | Conversația cu organizatorii, aceeași din Telegram ([detalii](mesaje.md)) |
| Lista de obiective | `runlift.member_goals`, câte un rând pentru fiecare; cele active au 400 de caractere cu totul. Organizatorii le văd și răspund la ele |
| Obiectivul lunar și recordurile | Tabele private ale contului. Organizatorii nu le văd în admin |

## Legătura cu Telegram

Sunt două drumuri. Din bot, `/cont` deschide direct contul (vezi mai jos). Din site, un cont cu email se leagă așa: sportivul apasă **Conectează Telegram**, deschide botul cu un cod de unică folosință și confirmă adresa mascată a contului. Codul se cere când apare butonul, ca o singură apăsare să deschidă Telegram, și expiră după 15 minute. Un om din Telegram se leagă de un singur cont. Legătura se rupe din **Cont → Telegram**, dacă contul are email și accesul la grup nu a fost retras de un organizator.

Fără legătură se văd programul și cine vine, dar nu se poate răspunde și nu apar cifre.

## Intrarea din Telegram

- Omul scrie `/cont` botului, apasă butonul din postarea grupului sau pe cel din răspunsul la `/eu`. Botul trimite în privat un buton cu un link personal, valabil 10 minute și o singură dată. Un link nou îl anulează pe cel vechi.
- Pagina arată al cui e contul și intră abia după **Da, intră în cont**. Codul dispare din adresă imediat ce e citit. Sesiunea altui cont deschis pe același dispozitiv se închide.
- La prima intrare se creează contul, cu numele din grup și fără email. Contul nou cere ca omul să fie în grup; unul deja legat se deschide și după plecare.
- Organizatorul publică postarea în grup cu `/cont_grup`, după previzualizare.

## Obiectivele și răspunsul organizatorilor

- Un obiectiv se scrie în **Acum → Obiectivele mele** sau în bot, cu `/profil`. Toate ajung în aceeași listă. Cine nu are cont își găsește obiectivul acolo când îl deschide.
- Organizatorii le văd în admin, la **Antrenamente → Obiective**, câte un om, cu numărul de „Vin” din ultimele 30 de zile. Ecranul **Acum** spune câte așteaptă răspuns.
- Fiecare obiectiv are cel mult un răspuns, de 600 de caractere, semnat cu prenumele organizatorului. Îl văd doar membrul și organizatorii. Cine are Telegram primește un mesaj de la bot; o corectură nu mai trimite unul.
- Un obiectiv schimbat își păstrează răspunsul, cu textul la care se referea, și revine la „De răspuns”. Un obiectiv șters își șterge și răspunsul.
- **L-am atins** mută obiectivul la „Obiective atinse”. De acolo poate fi redeschis sau șters.
- `member_accounts.goal` rămâne lista celor active, câte unul pe rând. Triggerele țin cele două la zi, oricare s-ar schimba.
- Dacă un obiectiv din bot nu mai încape în cele 400 de caractere ale contului, îl văd doar organizatorii.

## Realizările

Stau în **Progres → Realizări**: întâi cele obținute, cu ziua lor, apoi ce urmează și cât mai e. Le văd doar omul și organizatorii, în admin, la **Membrii grupului → Profil**. Botul nu le anunță nici în grup, nici în privat.

Organizatorii aleg ce se dă în admin, la **Antrenamente → Realizări**. Lista e gata făcută: fiecare rând se pornește sau se oprește, i se pot schimba numărul, numele și mesajul din felicitare, iar la nevoie se adaugă altele. Un nume sau un mesaj gol se scrie singur.

| Realizare | Când se obține | Pornite la început |
| --- | --- | --- |
| Total | La atâtea antrenamente | 1, 10, 25, 50, 75, 100, 150 și 200 |
| Săptămâni la rând | La atâtea săptămâni cu cel puțin un antrenament. O săptămână fără antrenamente ținute nu rupe seria | 4, 12 și 26 |
| Toată luna | Pe 1 ale lunii următoare, dacă a venit la toate antrenamentele lunii și au fost destule | da, de la patru antrenamente |
| Luni întregi | La atâtea luni venite întregi, nu neapărat la rând | nu |
| Într-un an | La atâtea antrenamente din ianuarie încoace. Se poate lua din nou în fiecare an | nu |

- O schimbare se aplică imediat tuturor, și pentru antrenamentele de până atunci: o insignă oprită dispare și de la cine o avea, iar ecranul spune înainte de salvare de la câți. **Arată realizările în conturile membrilor** le ascunde pe toate, fără să piardă lista.
- Regulile stau în `runlift.achievement_settings`. Până la prima salvare e valabilă lista din cod, [`reguliRealizari.ts`](../../src/shared/lib/reguliRealizari.ts). Dacă serverul nu răspunde, contul nu arată nicio realizare, ca să nu apară una oprită.
- Se numără „Vin” la un antrenament care a avut loc. Un antrenament anulat nu contează, iar o corectură a prezenței schimbă și realizările, fiindcă ele se calculează la fiecare deschidere. În bază se salvează doar regulile.
- Luna de acum apare la „Urmează” doar cât timp omul a venit la toate. După un antrenament ratat dispare, fără vreun mesaj.
- O realizare din ultimele 35 de zile aduce o felicitare deasupra taburilor, până când omul o închide sau apasă **Vezi realizările**. Ce a închis se ține minte pe dispozitivul lui, deci pe alt telefon felicitarea apare încă o dată.
- Calculul e în [`realizari.ts`](../../src/shared/lib/realizari.ts), același pentru cont și admin.

## Rezumatul iulie–decembrie 2026

Cine are Telegram legat și cel puțin un „Vin” între 1 iulie și 31 decembrie 2026 vede cardul **Iulie–decembrie 2026**. Până pe 31 ianuarie 2027 inclusiv stă primul în **Acum**; după aceea, în **Progres**.

- De la 10 antrenamente în sus arată câte au fost, luna cea mai plină, cea mai lungă serie de săptămâni și câte realizări a obținut. La egalitate între luni, apare cea mai recentă. Sub 10 spune doar câte au fost.
- Îl vede doar omul. Nu arată locul în grup, media, absențele sau numele altcuiva.
- **Fă o imagine** desenează în browser un PNG de 1080 × 1920, cu prenumele, aceleași cifre, perioada și adresa site-ului. Imaginea pleacă de pe telefon doar dacă omul o trimite sau o salvează; pe server nu ajunge nimic.
- Cifrele se calculează la fiecare deschidere, deci o corectură a prezenței le schimbă și pe ele. Dacă realizările sunt oprite din admin sau regulile nu s-au încărcat, rândul lor lipsește.
- Perioada, pragul și ultima zi din **Acum** sunt constante în [`rezumat.ts`](../../src/features/cont/lib/rezumat.ts). „Toată luna decembrie” se obține pe 1 ianuarie, deci realizările se socotesc cu ziua de după perioadă. Totalurile pornesc de la zero în perioadă: aici merge, pentru că prezențele încep în iulie 2026, dar ediția următoare va avea nevoie de altă regulă.

Grupul află dintr-un mesaj trimis de un organizator cu `/mesaj`, cu linkul `https://t.me/<bot>?start=cont`.

## Feedbackul

Lângă obiective, cine are acces la grup poate trimite același formular ca `/feedback` din bot. Răspunsul intră în același raport din admin și se salvează fără cont și fără nume. O retrimitere după o eroare nu se numără de două ori.

Înscrierea la eveniment pornită din grup e descrisă în [eveniment-in-grup.md](eveniment-in-grup.md).

## Accesul la grup

Cine e în grupul Telegram și are contul legat are acces la grup pe site, fără cerere. Accesul se oprește când iese din grup. Dacă un organizator retrage accesul sau respinge cererea din Conturi, accesul rămâne oprit chiar dacă omul e în grup, până la o nouă aprobare. Un cont nelegat păstrează regulile dinainte: cerere și aprobare.

Programul online se cere și se aprobă separat.

## Emailul adăugat mai târziu

Din **Cont → Adaugă un email**, omul confirmă adresa cu un cod. Dacă adresa are deja cont, site-ul întreabă înainte să le unească. Rămâne contul cu email, cu parola, legătura Google, numele și obiectivele lui; din celălalt se adaugă istoricul și ce lipsește. O restricție de pe oricare cont rămâne valabilă. Unirea nu se poate anula.

Unirea e refuzată când contul cu email e legat de alt om din Telegram sau când unul dintre conturi are drepturi de organizator.

Fără email, deciziile organizatorilor ajung printr-un mesaj de la bot, chiar dacă mesajele despre antrenamente sunt oprite. Un mesaj care nu poate fi livrat nu se retrimite.

## Răspunsul de pe site

- Dacă ziua are deja rând, răspunsul intră în aceleași prezențe ca sondajul, iar botul redesenează mesajul din grup la următoarea trecere.
- Dacă ziua nu are încă rând, răspunsul așteaptă în `runlift.member_answers` și se copiază când botul creează rândul.
- Răspunsul de pe site pornește aceleași mesaje private ca votul din grup și apare în cronologia din admin.
- Cine a ieșit sau a fost scos din grupul Telegram nu mai vede cine vine și nu mai poate răspunde cât timp contul e legat. Istoricul lui rămâne vizibil în cont.
- Un antrenament anulat sau început nu mai primește răspunsuri.

## Lansare

Ordinea, verificarea și întoarcerea sunt în `MIGRATIONS.md`, „Panoul personal din cont” și „Intrarea din Telegram”.
