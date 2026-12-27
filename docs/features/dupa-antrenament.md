# După antrenament: cum a fost, note și răspunsuri

Botul întreabă grupul cum a fost, membrul îi poate scrie antrenorului, iar un organizator îi răspunde. Pornește din admin, la **Setări bot → Întreabă în grup cum a fost**, și e oprit la început.

## Cum merge

1. La două ore de la start, botul pune în grup un singur mesaj, fără sunet, cu patru butoane: Prea ușor, Numai bine, Greu, Prea greu. Dacă ora ar trece de 21:30, mesajul pleacă a doua zi la 08:30. Un antrenament anulat sau fără niciun „Vin” nu primește întrebarea.
2. O apăsare se salvează pe loc și se poate schimba 48 de ore de la start. Botul confirmă printr-o notificare pe care o vede doar cel care a apăsat.
3. **Scrie-i antrenorului** deschide chatul privat. Următorul mesaj, de cel mult 600 de caractere, devine notă. Sunt cel mult cinci note de om la un antrenament.
4. Nota ajunge la toți organizatorii, cu nume, zi și notare. **Răspunde** face din următorul mesaj al organizatorului răspunsul pentru membru. Contează primul răspuns; ceilalți află cine a răspuns.
5. Membrul primește răspunsul în privat. Îl vede și în cont, la **Acum → După antrenament**, de unde poate nota și scrie la fel ca din grup.

În admin, **Antrenamente → După antrenament** arată ultimele 60 de zile și orice notă mai veche fără răspuns. De acolo răspunsul se și corectează. Ecranul **Acum** spune câte note așteaptă.

## Cine ce vede

- Grupul vede întrebarea, nu și cine sau câți au răspuns.
- Organizatorii văd notarea și nota cu nume. Mesajul din grup, cel privat și contul spun asta.
- Formularul `/feedback` rămâne separat și fără nume.

## Decizii

- Întrebarea se trimite cel mult o dată. Un rând în `training_questions` se scrie înainte de trimitere, deci o repornire nu o repetă, iar un bot oprit mai mult de două ore o sare.
- La fel pentru note și răspunsuri: preluate o dată, nu se mai retrimit. Dacă Telegram refuză răspunsul, organizatorii primesc un mesaj, iar textul rămâne în cont.
- O notă nu pornește mesajele automate (`bot_dm_enabled`). Membrul primește doar răspunsul la ce a scris.
- Ce așteaptă botul să scrii stă în memorie 15 minute. După un deploy se apasă din nou butonul.
- La unirea a doi membri, notările și notele trec la cel păstrat.

Codul: `bot/src/training-feedback.ts`, `src/features/admin/zones/antrenamente/EcranDupaAntrenament.tsx`, `src/features/cont/components/DupaAntrenament.tsx` și [migrarea](../../supabase/sql/supabase-migration-dupa-antrenament.sql).
