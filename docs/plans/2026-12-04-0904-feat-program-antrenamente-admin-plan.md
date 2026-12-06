---
title: Programul săptămânal în Antrenamente
type: feat
date: 2026-12-04
topic: program-antrenamente-admin
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Programul săptămânal în Antrenamente

## Goal Capsule

Organizatorul pregătește, verifică și publică antrenamentul săptămânii din aceeași zonă în care urmărește grupul. Publicul deschide programul informativ de la linkul obișnuit. Următoarele etape pot introduce conturi și servicii plătite independent de înscrierea la evenimente.

## Product Contract

### Problem Frame

În admin, antrenamentele următoare, membrii, participarea și feedbackul stau în **Antrenamente**, iar editorul programului stă în **Site**. Editorul primește un singur text, deși organizatorul programează secvențe cu scop diferit. GetBetter arată o separare utilă între compunerea pe faze și felul în care clientul citește sesiunea. Runlift are deja o pagină publică și un editor cu previzualizare care pot susține această etapă.

### Approaches considered

| Variantă | Ce rezolvă | Efort și efect |
|---|---|---|
| Mutarea editorului | Găsești programul în aceeași zonă cu grupul. | Intervenție mică, cu aceiași pași la compunerea săptămânii. |
| Editor pe faze peste publicarea existentă | Compui și refolosești un antrenament, cu o previzualizare fidelă a paginii. | **Alegerea pentru această etapă.** Beneficiu imediat, cu aceleași linkuri și aceleași versiuni. |
| Platformă completă de coaching | Membrii primesc planuri, loghează rezultate și pot cumpăra acces. | Necesită identitate, programe distincte și drepturi de acces. Livrare în etape viitoare. |

### Requirements

- R1. Mută singura intrare pentru program în **Antrenamente → Program**. Păstrează cheia `/admin#antrenament` și pagina `/antrenament`, inclusiv linkurile către săptămâni anterioare.
- R2. Organizatorul poate folosi text liber sau câmpuri opționale pentru încălzire, alergare, forță, revenire și notițe. Textul existent se deschide întreg. La trecerea la faze, textul fără structură recunoscută ajunge integral în Notițe, unde poate fi repartizat de organizator.
- R3. Organizatorul poate porni o săptămână nouă din ultima săptămână salvată. Copia e ascunsă implicit și devine vizibilă numai prin acțiunea de publicare sau alegerea explicită a vizibilității. Sursa păstrează starea și versiunile sale.
- R4. Valoarea previzualizată este valoarea trimisă la salvare. Păstrează editarea, ordonarea, vizibilitatea, restaurarea, ștergerea și confirmarea la părăsirea unei schițe nesalvate.
- R5. Păstrează rolurile actuale pentru participare, membri și feedback în Antrenamente. Prezențele și răspunsurile din Telegram rămân distincte de rezultatele unui antrenament individual.

### Acceptance Examples

- AE1. Un link vechi `/admin#antrenament` deschide editorul cu fila Program activă în Antrenamente. O pagină publică veche afișează în continuare textul publicat anterior.
- AE2. Un organizator completează încălzirea și alergarea, iar cardul previzualizează aceste faze în ordine. Săptămâna salvată se poate redeschide pe faze, iar pagina publică afișează conținutul lizibil.
- AE3. Copierea ultimei săptămâni pregătește o săptămână nouă ascunsă. Nicio scriere nu se face până la comanda de salvare, iar o schiță existentă cere confirmare înainte de înlocuire.
- AE4. Un răspuns de salvare întârziat păstrează editările mai noi. Schimbarea filei sau restaurarea unei versiuni peste text nesalvat cere confirmare. Editorul blochează modificările în timpul restaurării și păstrează schița dacă restaurarea eșuează. La refuzul încărcării, arată o eroare cu opțiune de reîncercare.

### Scope and later milestones

1. **Acum.** Program săptămânal editabil pe faze, cu previzualizare și stare de publicare. Site-ul rămâne orientat spre informații și înscrieri la eveniment.
2. **Conturi și acces.** Identitate de membru verificată, legătură controlată cu registrul actual și acces personalizat la programe. Înscrierea publică la eveniment își păstrează drumul scurt.
3. **Servicii și progres.** Separă programele reutilizabile și versiunile lor de sesiunile și rezultatele participanților. Adaugă sesiuni ghidate, istoric și feedback personal pentru un grup pilot.
4. **Vânzare.** Adaugă oferta, plățile furnizorului confirmate de server, dreptul de acces, rambursările și suportul. Decide dacă merită o aplicație dedicată după ce utilizarea web arată ce trebuie să îmbunătățească.

## Planning Contract

- KTD1. Registrul `src/features/admin/navigatie/adminNavigatie.ts` deține locul filei. `AdminDashboard` transmite garda de ieșire folosită și de celelalte editoare. Păstrează `Următorul` ca prima filă și toate adresele existente.
- KTD2. Câmpurile de fază sunt o formă de editare a corpului săptămânii. Folosește titluri de fază pe linie separată și indentează rândurile de instrucțiuni, astfel încât textul rămâne lizibil și delimitarea se poate reface fără ambiguitate. Recunoaște numai textul ce se poate recompune fără diferențe. Păstrează corpul vechi exact în modul de text. Tabelul și RPC-urile săptămânale existente acoperă această funcție fără migrare.
- KTD3. Salvează și previzualizează același corp derivat din editor. Copierea este o operație locală până la salvarea unui rând nou. Protejează genul de editare care are loc în timp ce serverul salvează atât la prima salvare, cât și la corectarea unei versiuni.
- KTD4. Refolosește stilurile și bara de acțiuni ale panoului. Lista și editorul se așază alături unde încap și pe o coloană pe telefon. Actualizează progresul fazelor și previzualizarea la fiecare schimbare. Interacțiunile păstrează focusul și evită animarea repetată a conținutului.

## Implementation Units

### U1. Unește programul și operațiunile în aceeași zonă

Actualizează registrul, legarea editorului cu garda adminului și documentația scurtă din README. Confirmă adresele, zona activă și ruta publică.

### U2. Compune și refolosește săptămâna

Extinde `AdminAntrenamentTab` și adaugă un editor mic pentru faze. Integrează copierea, previzualizarea, confirmarea ieșirii, starea de încărcare și protecția schimbărilor din timpul salvării. Verifică păstrarea textului liber, instrucțiuni cu rânduri și titluri asemănătoare fazelor, serverul refuzat, o copie ascunsă și conținutul încărcat după salvare.

## Verification Contract

Rulează verificările de tipuri, lint, dependențe, teste unitare, build și Playwright pentru admin și `/antrenament`. Folosește datele simulate ale panoului pentru dovada de browser. Verifică la lățime de telefon absența derulării laterale și accesul la faze. Orice verificare indisponibilă trebuie numită înainte de predare.

## Definition of Done

Organizatorul găsește programul în Antrenamente și poate compune, refolosi, previzualiza și publica o săptămână. Navigarea și conținutul anterior sunt compatibile, iar controalele de participare, membri și feedback sunt accesibile în aceeași zonă.
