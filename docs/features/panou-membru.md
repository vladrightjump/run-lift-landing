# Panoul personal din cont

`/cont` arată sportivului ce urmează, cum progresează și cine vine. Are patru taburi: **Acum**, **Progres**, **Grup** și **Cont**.

## De unde vin datele

| Ce se vede | Sursa |
| --- | --- |
| Următoarele antrenamente | Rândurile din `public.training_sessions`; zilele fără rând se calculează din setările botului |
| Cine vine | Prenumele celor cu răspunsul „Vin”, vizibile numai celor din grup |
| Luna, totalul, seria, insignele, calendarul | Confirmările cu „Vin” din grup sau de pe site. Nu sunt o prezență verificată |
| Obiectivul lunar și recordurile | Tabele private ale contului. Organizatorii nu le văd în admin |

## Legătura cu Telegram

Contul de pe site nu știe singur cine e omul din grup. Sportivul apasă **Conectează Telegram**, deschide botul cu un cod de unică folosință și confirmă adresa mascată a contului. Codul se cere când apare butonul, ca o singură apăsare să deschidă Telegram, și expiră după 15 minute. Un om din Telegram se leagă de un singur cont. Legătura se rupe din **Cont → Telegram**.

Fără legătură se văd programul și cine vine, dar nu se poate răspunde și nu apar cifre.

## Răspunsul de pe site

- Dacă ziua are deja rând, răspunsul intră în aceleași prezențe ca sondajul, iar botul redesenează mesajul din grup la următoarea trecere.
- Dacă ziua nu are încă rând, răspunsul așteaptă în `runlift.member_answers` și se copiază când botul creează rândul.
- Răspunsul de pe site pornește aceleași mesaje private ca votul din grup și apare în cronologia din admin.
- Cine a ieșit sau a fost scos din grupul Telegram nu mai vede cine vine și nu mai poate răspunde cât timp contul e legat. Accesul de pe site se retrage separat, din Conturi.
- Un antrenament anulat sau început nu mai primește răspunsuri.

## Lansare

Ordinea, verificarea și întoarcerea sunt în `MIGRATIONS.md`, „Panoul personal din cont”.
