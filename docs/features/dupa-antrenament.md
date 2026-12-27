# După antrenament: cum a fost

Botul îi întreabă cum a fost pe oamenii aleși de organizatori, membrul îi poate scrie antrenorului, iar un organizator îi răspunde. În grup nu apare nimic. Totul se alege în admin, la **Antrenamente → După antrenament**; întrebarea automată e oprită la început.

## Cum merge

1. Organizatorul alege pe cine întreabă botul:
   - **automat**, după fiecare antrenament: pe toți cei cu „Vin” sau doar pe oamenii bifați, dacă au venit. Întrebarea pleacă la două ore de la start. Dacă ora ar trece de 21:30, pleacă a doua zi la 08:30;
   - **acum**, la un antrenament din ultimele 48 de ore, pe oamenii bifați dintre cei cu „Vin”. Mesajul pleacă într-un minut.
2. Omul întrebat vede întrebarea în cont, la **Acum → După antrenament**. Dacă a pornit mesajele botului, o primește și în privat, cu patru butoane: Prea ușor, Numai bine, Greu, Prea greu. O apăsare se salvează pe loc și se poate schimba 48 de ore de la start. Botul confirmă printr-o notificare pe care o vede doar cel care a apăsat.
3. **Scrie-i antrenorului** deschide un mesaj pentru organizatori, legat de antrenamentul acela. De aici înainte e o conversație obișnuită: [Mesaje](mesaje.md).

În admin, **Antrenamente → După antrenament** arată notările din ultimele 60 de zile.

## Cine ce vede

- Grupul nu vede nici întrebarea, nici răspunsurile.
- Organizatorii văd notarea cu nume. Mesajul privat și contul spun asta.
- Formularul `/feedback` rămâne separat și fără nume.

## Decizii

- Un om e întrebat cel mult o dată la un antrenament: rândul lui din `training_asks`. `told_at` se scrie înainte de trimitere, deci o repornire nu repetă mesajul. Un bot oprit mai mult de două ore sare întrebarea automată.
- Telegram nu lasă botul să scrie primul. Cine n-a deschis botul vede întrebarea doar în cont, iar adminul arată pe unde îi ajunge fiecăruia. Dacă pornește mesajele în cele 48 de ore, o primește și în privat.
- Răspunde numai cine a fost întrebat.
- La unirea a doi membri, întrebările, notările și locul din listă trec la cel păstrat.

Codul: `bot/src/training-feedback.ts`, `src/features/admin/zones/antrenamente/EcranDupaAntrenament.tsx` și `IntreabaOamenii.tsx`, `src/features/cont/components/DupaAntrenament.tsx` și migrările [dupa-antrenament](../../supabase/sql/supabase-migration-dupa-antrenament.sql) și [intreaba-in-privat](../../supabase/sql/supabase-migration-intreaba-in-privat.sql).
