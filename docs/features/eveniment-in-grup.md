# Evenimentul în grupul Telegram

Drumul: postarea din grup → **Vin** → conversația cu botul → contul de pe site → formularul completat cu numele → profilul, unde apare înscrierea.

## Postarea

- Botul postează singur ediția publicată cu înscrierile deschise, o dată, între 09:00 și 21:00, dacă e pornit.
- Mesajul arată data, locul, locurile ocupate și cine vrea să vină. Se corectează singur. La închiderea înscrierilor dispar butoanele.
- Trimiterea se rezervă în bază înainte să plece. Una refuzată de Telegram se reia la 15 minute. Una neconfirmată nu se repetă, fiindcă poate fi deja în grup, iar organizatorii primesc un mesaj.

## „Vin” nu ocupă un loc

Răspunsul se salvează separat (`runlift.event_group_answers`). Locul îl dă numai formularul, cu telefonul, emailul, data nașterii și acordul cerute oricui. „Nu pot” după înscriere nu eliberează locul.

Un bot nu poate scrie primul unui om, deci **Vin** deschide conversația cu el, iar omul apasă Start. Linkul primit e cel din `/cont`: personal, o singură folosire, 10 minute. Cere confirmarea numelui, creează contul la nevoie, apoi duce la `/inscriere`.

## Înscrierea legată de cont

`submit-form` primește și sesiunea contului. După ce scrie rândul, cheamă `runlift.link_event_signup`, care leagă adresa din formular de cont pentru ediția curentă. Dacă legarea pică, înscrierea rămâne valabilă și doar nu apare în cont.

Adresa din formular nu e verificată, deci **nu devine emailul contului** și nu deschide alt cont. Cine are deja un loc și trimite formularul pentru altcineva nu primește a doua înscriere în contul lui.

Ordinea lansării e în `MIGRATIONS.md`, „Evenimentul în grupul Telegram”.
