# Oameni: participanții și grupul, legați între ei

Ecranul `/admin#oameni` (Antrenamente → Oameni) pune într-o singură listă cine s-a înscris la evenimente și cine e în grupul Telegram. Codul e în [`zones/antrenamente/oameni`](../../src/features/admin/zones/antrenamente/oameni).

Cele două liste nu au nimic comun în afară de nume: membrii n-au email sau telefon, iar înscrierile n-au cont de Telegram. De aceea ecranul propune, iar organizatorul confirmă.

## Cine e același om

- Înscrierile se strâng când au același email sau telefon **și** un nume care se potrivește. Contactul singur nu ajunge: soții s-au înscris unul pe altul, cu adresele amestecate.
- Un nume doar asemănător (Victor, Victoria) nu trece peste două date de naștere diferite. Cu aceeași dată, ajunge un singur cuvânt comun.
- O a treia înscriere care seamănă cu doi oameni („Dima” între Alina Dima și Maxim Dima) nu îi face unul singur.
- Numele se compară fără diacritice, cu chirilicele transcrise, în orice ordine, cu inițiale și cu o literă greșită.
- Când s-a înscris cu mai multe nume, rândul le arată pe toate, ca să se vadă dacă au fost strânși doi oameni.

## Ce se propune

„De legat” arată doar perechile cu două semne: același nume, prenume și inițială sau numele de familie în `@utilizator`. Un formular trimis din contul de pe site legat de Telegram e cel mai bun semn, dacă și numele se potrivește; altfel ecranul spune că numele diferă, pentru că din contul lui un om își poate înscrie și soția. Un singur prenume comun nu ajunge, dar urcă omul sus în lista din „Leagă”. Se propun numai cei care sunt acum în grup.

## Legătura

Stă în `runlift.registration_members`, pe înscriere, nu pe email. Dispare odată cu înscrierea sau cu membrul, deci nu ține date peste termenul din politica de confidențialitate. O înscriere nouă a unui om deja legat intră singură lângă celelalte, după regulile de mai sus. La unirea a doi membri, legăturile trec pe cel păstrat.

## Ziua de naștere

Data salvată în Telegram câștigă. Altfel e data scrisă de cele mai multe ori la înscrieri; celelalte se arată alături. Data din înscriere nu se copiază în Telegram, deci botul nu felicită pe nimeni din cauza acestui ecran: pentru asta omul alege singur.
