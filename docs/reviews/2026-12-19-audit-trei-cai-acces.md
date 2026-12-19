# Audit: cele trei căi ale unui sportiv (evenimente, grup, online)

Data: 19 decembrie 2026. Versiunea analizată: `main` la `59fd079` (după PR #132).

**Stare:** Vlad a aprobat modelul recomandat (D1a, D2, D3, D4). Implementat în același PR; vezi secțiunea 8. D5 (legătura cu Membri Telegram) rămâne deschis.

**Metodă:** pluginul Compound Engineering, ultima versiune (v3.41.0, commit `2797c4f`, 18 dec. 2026), citit din GitHub: fazele `ce-dogfood` (harta fluxurilor → matrice → browser real → persoane → raport) aplicate pe funcționalitate, nu pe un diff, plus lista `ce-code-review` pentru cod. Ecranele au fost randate pe build (`E2E_PREVIEW=1`, mod Google) cu rețeaua simulată prin MSW, la 390 px și 1440 px. Capturile stau în fișierele proiectului, `audit-trei-cai-2026-12-19/`.

Nu am validat: date din producție, butonul Google real, emailuri, botul.

## 1. Ce vrea produsul

Un cont de sportiv are trei căi, fiecare acordată sau retrasă din admin:

1. **Evenimente**: înscrierea la ediții și istoricul participărilor.
2. **Grupul din parc**: apartenența la grup și programul antrenamentelor din parc.
3. **Programul online**: programul personal HYROX și jurnalul.

## 2. Unde sîntem azi

| Cale | Ce există în baza de date | Cum se acordă | Ce vede sportivul |
| --- | --- | --- | --- |
| Evenimente | Nimic per cont. `account_portal` calculează `event_visible` din ediția curentă. | **Nu se acordă.** Toți o au, automat, cât timp ediția curentă nu s-a terminat. | Cardul „Evenimente” cu înscrierile ediției curente (după email). După terminarea ediției, cardul dispare cu totul, inclusiv pentru cine a participat. |
| Grup | Două câmpuri: `group_status` (none/pending/approved/declined) și `schedule_access`. | Două comutatoare: „Membru în grup” și „Program în parc”, independente. Cererea vine din `/cont?grup=1`. | „Membru” e doar o etichetă. Programul din parc apare numai cu `schedule_access`. |
| Online | `online` | Comutatorul „Online și jurnal”. Nu există cerere. | Cardul „Antrenamente online” și pagina `/antrenamente-online`. |
| Administrator | `admin_users.member_id` | Comutator, doar administratorii principali, cu parolă. | Acces la `/admin`. |

Pe scurt: **online** e deja o cale completă, **grupul** e împărțit în două comutatoare care nu au sens separat, iar **evenimentele** nu sînt încă o cale, ci o fereastră automată.

## 3. Fluxuri

```mermaid
flowchart TD
  A[Vizitator pe homepage] -->|Cont| B[/cont: Google sau email+parolă/]
  A -->|Solicită acces în grup| C[/cont?grup=1/]
  B --> D{Ce drepturi are?}
  D -->|niciunul, fără ediție activă| E[Card „Profilul meu” + Înapoi la site<br/>fără niciun pas următor]
  D -->|ediție activă| F[Card Evenimente + Înscrie-te]
  D -->|grup aprobat| G[Etichetă „Membru”, nimic altceva]
  D -->|program în parc| H[Lista antrenamentelor 14 zile]
  D -->|online| I[Deschide programul + progres]
  C --> J[Formular cerere] --> K[group_status=pending<br/>„Organizatorii verifică”]
  K --> L{Admin în Conturi}
  L -->|Aprobă| G
  L -->|Respinge| M[declined: cardul grupului dispare<br/>dacă nu revine pe ?grup=1]
  N[/antrenament public/] -->|Deschide programul HYROX| O[/antrenamente-online/]
  O -->|fără sesiune| B
  O -->|fără online| P[„Se activează de către organizatori”<br/>fără buton de cerere]
```

```mermaid
flowchart TD
  A[Admin: Antrenamente → Conturi] --> B[Rând cont: 4 comutatoare]
  B -->|Membru în grup| C[Dialog → confirmă]
  B -->|Program în parc| D[Dialog → confirmă]
  B -->|Online și jurnal| E[Dialog → confirmă]
  B -->|Administrator| F[Dialog + parolă]
  C & D & E --> G[Toast „Acces actualizat”]
  G -.->|nicio notificare| H[Sportivul află doar dacă revine în /cont]
```

## 4. Matrice și rezultate

| # | Cale | Scenariu | Rezultat | Constatare |
| --- | --- | --- | --- | --- |
| 1 | — | Cont nou, fără ediție activă (mobil, desktop) | Trece, cu tăietură | F4 |
| 2 | Evenimente | Cont nou, înscrieri deschise | Trece | — |
| 3 | Evenimente | Înscris, termen trecut, ediția încă activă | Trece | — |
| 4 | Evenimente | Înscris, ediția s-a terminat | Eșuează față de țintă | F1 |
| 5 | Evenimente | Admin acordă sau retrage evenimentele | Lipsește | F1 |
| 6 | Grup | Cerere din homepage, cont fără nume | Trece | — |
| 7 | Grup | Cerere trimisă → „În verificare” | Trece, cu tăietură | F6 |
| 8 | Grup | Aprobat fără program în parc | Eșuează față de țintă | F2 |
| 9 | Grup | Aprobat cu program în parc | Trece | — |
| 10 | Grup | Program în parc fără apartenență | Trece tehnic, model confuz | F2 |
| 11 | Grup | Cerere respinsă, intrare normală în `/cont` | Eșuează | F3 |
| 12 | Online | Activ, cu istoric, profil + `/antrenamente-online` | Trece | — |
| 13 | Online | Fără acces, vine de pe `/antrenament` | Fundătură | F5 |
| 14 | Online | Fără sesiune pe `/antrenamente-online` | Trece | — |
| 15 | Toate | Toate trei active, desktop | Trece | — |
| 16 | Admin | Listă mixtă, mobil și desktop | Trece, cu tăieturi | F7, F8, F10 |
| 17 | Admin | Notificarea sportivului după o decizie | Lipsește | F6 |

## 5. Constatări

| # | Constatare | Severitate |
| --- | --- | --- |
| F1 | **Evenimentele nu sînt o cale controlabilă.** Nu există câmp per cont, admin nu poate acorda sau retrage. Vizibilitatea depinde doar de ediția curentă și expiră la finalul ei; cine a participat pierde și istoricul din profil. | Mare |
| F2 | **Grupul e împărțit în două comutatoare.** „Membru în grup” aprobat singur afișează doar „Ești membru al grupului” (captura 05), fără program, fără Telegram, fără pas următor. „Program în parc” poate fi dat fără apartenență. Aprobarea unei cereri nu activează programul, deci integrarea unui om cere două dialoguri. | Mare |
| F3 | **Respingerea e invizibilă.** Un cont `declined` care intră normal în `/cont` vede doar „Profilul meu” (captura 10). Mesajul „Cererea ta nu a fost aprobată” și reaplicarea apar doar cu `?grup=1`. | Medie |
| F4 | **Profilul fără drepturi e o fundătură.** Cardul „Profilul meu / Înapoi la site” nu spune ce poate obține omul și cum (captura 01). | Medie |
| F5 | **Online nu are cerere.** `/antrenamente-online` fără acces spune „se activează de către organizatori” fără niciun buton (captura 30). Linkul public „Deschide programul HYROX” de pe `/antrenament` duce oricui în această fundătură. | Medie |
| F6 | **Nicio notificare la acordare sau retragere.** Nu e email, nici mesaj de bot. Starea „În verificare” nu spune cât durează sau pe unde vine răspunsul. | Medie |
| F7 | Rândul de stare din admin arată doar grup și online, nu programul din parc sau evenimentele. Filtrele amestecă ordinea căilor. | Mică |
| F8 | Fiecare acordare cere un dialog de confirmare, deși nu ia nimic. Fără acțiuni în masă. Pentru retrageri dialogul e corect. | Mică |
| F9 | Două noțiuni de „membru”: **Conturi** (site) și **Membri** (lista Telegram, cu `leagaCont`). Aprobarea într-una nu se reflectă în cealaltă. | Mică |
| F10 | Pe mobil, cele patru comutatoare ocupă jumătate de ecran pe cont; lista cu multe conturi e lungă. Ar ajuta trei căi + un rând separat pentru administrator. | Mică |

Ce merge bine: online e complet și separat corect (retragerea păstrează istoricul), cererile în grup ies în evidență în admin, dialogurile marchează retragerile cu roșu, permisiunile sînt verificate pe server (`account_portal`, `admin_accounts`), nu doar ascunse în interfață.

## 6. Decizii pentru Vlad

**D1. Evenimentele ca a treia cale.** Opțiuni:
- (a) Câmp `events_access` implicit activ, cu comutator „Evenimente” în admin pentru retragere. Istoricul tuturor edițiilor rămâne în profil. **Recomandat**: păstrează comportamentul de azi pentru toți și dă controlul cerut.
- (b) Implicit inactiv, acordat manual. Blochează înscrierile publice, deci nu se potrivește cu `/inscriere` deschis.

**D2. Un singur comutator „Grup”.** Aprobarea dă apartenența și programul din parc împreună; `schedule_access` rămâne doar ca excepție ascunsă sau dispare. **Recomandat.**

**D3. Cerere și pentru online**, la fel ca la grup, cu buton pe `/antrenamente-online` și în profil, plus cerere vizibilă în Conturi.

**D4. Notificare la decizie**: email (există deja infrastructură pentru coduri) sau mesaj de bot dacă contul e legat de Telegram.

**D5. Legătura Conturi ↔ Membri Telegram**: aprobarea în grup să propună legarea cu membrul Telegram existent.

## 7. Pași următori propuși (după decizii)

1. Migrare: `events_access boolean default true` și `group_status='approved'` implică programul din parc (D1, D2). Actualizare `account_portal`, `admin_accounts`, catalog în `MIGRATIONS.md`.
2. Admin: trei comutatoare (Evenimente, Grup, Online) + rând separat Administrator; stare pe un rând cu toate trei; acordare fără dialog, retragere cu dialog (F7, F8, F10).
3. Profil: card „Ce poți debloca” pentru căile inactive, cu cerere pentru grup și online; mesajul de respingere vizibil mereu (F3, F4, F5).
4. Notificare email la aprobare (D4).
5. Teste: e2e pe cele trei căi, acordare și retragere, pe build.

## 8. Ce s-a implementat

| Constatare | Rezolvare |
| --- | --- |
| F1 | `events_access` implicit activ, comutator „Evenimente” în admin. Profilul păstrează toate edițiile, cu „Ediții anterioare”. |
| F2 | Un singur comutator „Grup”: aprobarea dă și programul din parc, retragerea le ia pe amândouă. Programul stă în cardul grupului. |
| F3 | Respingerea se vede mereu în profil, cu „Solicită acces în grup” disponibil fără parametru în adresă. |
| F4 | Profilul arată mereu cardurile grupului și online, cu ce se poate obține și butonul de cerere. |
| F5 | Cerere online din profil și de pe `/antrenamente-online`; banner de cerere în admin cu Activează / Respinge. |
| F6 | Email la fiecare decizie (modul `access` din `send-email`, texte fixe, cu secretul de difuzare). |
| F7 | Rândul de stare arată toate trei căile; filtre reordonate (cereri, grup, online, evenimente oprite, doar evenimente, administratori). |
| F8 | Dialogul rămâne la acordare, fiindcă acum pleacă un email; textul o spune. |
| F10 | Trei comutatoare pe un rând, administratorul dedesubt. Pe telefon eticheta stă deasupra comutatorului. |

Migrarea nu e aplicată încă: vezi `MIGRATIONS.md`.
