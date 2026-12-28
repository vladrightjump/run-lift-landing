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

Se arată prima care există:

1. cea din fișa membrului, aceeași cu „Zi de naștere” din Membri;
2. cea scrisă de un organizator pentru cine a fost doar la evenimente;
3. cea scrisă de cele mai multe ori la înscrieri. Celelalte se arată alături.

„Zi de naștere” din listă o scrie sau o corectează pentru oricine, cu sau fără an, iar datele de la înscriere se aleg cu o apăsare. Pentru un membru se salvează în fișa lui. Pentru ceilalți stă în `runlift.registration_birthdays`, lângă înscrieri: ce a scris omul în formular nu se schimbă, iar data dispare odată cu înscrierea. După legare, următoarea salvare trece în fișa membrului.

Botul felicită numai membrii care și-au pornit singuri urările. Data din înscriere nu ajunge singură în fișă, iar când un membru cu urările pornite primește o dată de la organizator, dialogul spune că botul îl va felicita.
