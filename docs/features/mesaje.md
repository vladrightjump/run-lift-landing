# Mesaje între organizatori și membri

Fiecare membru are o singură conversație privată cu organizatorii, aceeași în Telegram și în contul de pe site. Toți organizatorii o văd. Ceilalți membri nu o văd, iar în grup nu apare nimic din ea.

## Cum scrie un membru

- **În Telegram, în privat cu botul:** `/scrie`, butonul **Scrie organizatorilor** din postarea de grup sau **Răspunde** de sub un mesaj primit. Următorul lui mesaj pleacă.
- **Direct botului, fără comandă:** botul întreabă întâi „Trimit mesajul acesta organizatorilor?”. Câteva mesaje la rând pleacă împreună. Fără confirmare nu ajunge la nimeni.
- **Din cont:** **Acum → Mesaje → Scrie organizatorilor**.
- **Despre un antrenament:** **Scrie-i antrenorului**, sub [întrebarea de după antrenament](dupa-antrenament.md). Mesajul poartă ziua și notarea.

Fiecare organizator primește mesajul în privat, cu butonul **Răspunde**. Mesajul apare și în admin, la noutăți și în **Acum → De rezolvat**.

## Cum scrie un organizator

- **Din Telegram:** **Răspunde**, apoi textul. Dacă altcineva a răspuns între timp, vede ce.
- **Din admin, Antrenamente → Conversații:** răspunde într-o conversație sau, cu **Mesaj nou**, scrie unuia sau mai multor oameni. Fiecare primește copia lui, fără să știe de ceilalți. Dacă unul nu mai poate fi găsit, nu pleacă la nimeni și lista se actualizează.
- **Nu cere răspuns** închide un „mulțumesc” fără să trimită nimic.
- `/mesaje_grup` pregătește postarea care îi invită pe membri să scrie. Pleacă în grup numai după confirmare.

Sub fiecare mesaj trimis scrie unde a ajuns: „pleacă pe Telegram”, „ajuns pe Telegram”, „n-a ajuns pe Telegram”, „nu știm dacă a ajuns pe Telegram”, „doar în cont”, „văzut în cont”. Dacă Telegram refuză, organizatorii primesc și un mesaj de la bot.

## Pe unde ajunge

- În cont, mereu, dacă omul are cont legat de grup. Contul arată câte mesaje noi are; unul devine văzut când ajunge pe ecran.
- Pe Telegram, dacă a pornit mesajele botului cu `/start`. `/stop` oprește mesajele noi. În conversația lui i se poate scrie mai departe, dar numai o săptămână de la ultimul lui mesaj trimis din Telegram.
- Botul nu poate scrie primul. Cine n-a deschis botul și nu are cont apare în listă, dar nu poate fi bifat.

## Reguli

- Doar text, cel mult 1000 de caractere. Un membru trimite cel mult 20 de mesaje în 24 de ore.
- Un mesaj preluat de bot nu se retrimite, nici după o eroare; rămâne în admin și în cont. Aceeași trimitere repetată se scrie o singură dată (`request`).
- Un răspuns acoperă numai mesajele pe care organizatorul le vedea. Ce a venit după ele așteaptă mai departe.
- Cine pleacă din grup nu mai scrie și nu mai citește din cont. Organizatorii păstrează conversația.
- La unirea a doi membri, conversațiile devin una. La ștergerea unui membru se șterge și conversația lui.
- Adminul arată ultimele 50 de mesaje ale fiecăruia, iar contul ultimele 100.
- Ce așteaptă botul să scrii stă în memorie 15 minute. După un deploy se apasă din nou butonul.

Codul: `bot/src/member-messages.ts`, `src/features/admin/zones/antrenamente/EcranMesaje.tsx`, `src/features/cont/components/Mesaje.tsx`, `src/shared/ui/Conversatie.tsx` și [migrarea mesaje](../../supabase/sql/supabase-migration-mesaje.sql).
