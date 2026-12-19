# Audit de design: conturi, Google, profil și drepturi în admin

Data: 19 decembrie 2026. Versiunea analizată: `main` la `9ede1dd` (după PR #131).

**Stare:** constatările marcate „Rezolvat” sînt implementate în același PR cu acest document. Celelalte sînt recomandări, neaprobate.

## 1. Ce am verificat

- PR-urile #126–#131, cu accent pe cele care schimbă interfața: #128 (conectare Google), #129 (conturi cu email și parolă, `AccessLayout`), #130 (drepturi individuale în Conturi). #126 (donații) și #127 (confirmări private) ating în principal botul și un ecran de admin nou; #131 este doar o corecție de bot.
- Ecranele randate local, cu rețeaua simulată prin harness-ul MSW din `tests/support`, la 390 px și 1440 px: `/cont` (conectare, eroare, creare cont, verificare cod, `?grup=1`), profilul complet și profilul nou, `/admin` (autentificare), `/admin#conturi` și dialogul de confirmare.
- Butonul Google a fost înlocuit în capturi de un stub; aspectul real îl desenează Google (`theme:outline`, `size:large`).
- Metoda: lista de revizuire a pluginului Compound Engineering (`ce-code-review`, persona `frontend-races-reviewer`; `ce-polish` cere sesiune live cu proprietarul, deci nu l-am rulat autonom) plus criteriile WCAG 2.2 AA aplicabile.

Nu am validat: butonul Google real în producție, cititoare de ecran reale, datele din producție.

## 2. Constatări și ce s-a schimbat

### Autentificare sportiv și Google (#128, #129)

| # | Constatare | Severitate | Stare |
| --- | --- | --- | --- |
| A1 | Cât timp formularul cu parolă se trimite, `GoogleLogin` era demontat (`!busy &&`): separatorul și butonul dispăreau, formularul sărea în sus, iar la revenire scriptul Google randa din nou butonul. La fel în `/admin` cu `!checking`. | Medie | Rezolvat: componenta rămâne montată, în `inert` și estompată. |
| A2 | Mesajul de eroare nu era legat de câmpuri: fără `aria-invalid`, fără `aria-describedby`, fără margine roșie la sportiv. | Medie | Rezolvat la sportiv și organizator. |
| A3 | Cerința „cel puțin 12 caractere” stătea doar în placeholder și dispărea la prima tastă. | Medie | Rezolvat: indicație permanentă sub câmp, legată cu `aria-describedby`. |
| A4 | Erorile Google aveau culoarea textului obișnuit și nu spuneau ce poate face omul. Pe fundalul luminos din admin, roșul hardcodat `#ffa79f` nu ar fi avut contrast. | Mică | Rezolvat: token `--access-danger` pe temă, mesaj cu alternativa (email/parolă sau utilizator/parolă). |
| A5 | Butonul „Arată” din admin nu își anunța starea. | Mică | Rezolvat: `aria-label` + `aria-pressed`. |
| A6 | „Elimină asocierea cu Google” stă pe ecranul de autentificare, vizibil oricui. | Mică | Recomandare: mutat într-o zonă de setări după autentificare. |
| A7 | Fluxul vechi `EmailLogin` (cod OTP) și `MemberLogin` (parolă) au stiluri și texte diferite. Opțiunea de cont din înscriere („cod pe email”) apare doar în modul vechi. | Mică | Recomandare: după ce modul Google devine singurul, eliminăm `EmailLogin` și aducem alegerea contului în formularul de înscriere. |

### Profilul sportivului (#129, #130)

| # | Constatare | Severitate | Stare |
| --- | --- | --- | --- |
| P1 | Toate stările aveau aceeași culoare de accent: „Retras” arăta la fel de pozitiv ca „Înscris”; cererea în grup era doar text. | Medie | Rezolvat: etichete cu ton (verde, chihlimbar, neutru). |
| P2 | Cu un număr impar de carduri pe jumătate de lățime rămânea o gaură în grilă pe desktop. | Mică | Rezolvat: ultimul card impar ocupă tot rândul. |
| P3 | Ordinea butoanelor era inversată doar vizual (`order:-1`), deci tabul nu urma ce se vede (WCAG 2.4.3). | Medie | Rezolvat: ordinea din DOM. |
| P4 | Eșecul salvării apărea ca `role=status`, cu aceeași culoare ca succesul. | Medie | Rezolvat: `role=alert` și culoare de eroare. |
| P5 | Istoricul afișa până la 200 de rânduri dintr-odată. | Mică | Rezolvat: ultimele 5, cu „Arată tot istoricul (N)”. |
| P6 | Încărcarea profilului era un rând de text. | Mică | Rezolvat: schelet discret, oprit la `prefers-reduced-motion`. |

### Conturi și drepturi în admin (#130)

| # | Constatare | Severitate | Stare |
| --- | --- | --- | --- |
| C1 | Comutatoarele aveau ca nume accesibil acțiunea („Retrage accesul în grup”), nu eticheta vizibilă („Membru în grup”), iar numele se schimba odată cu `aria-pressed`. Comanda vocală după textul văzut nu funcționa (WCAG 2.5.3), iar cititorul de ecran anunța starea de două ori. | Mare | Rezolvat: numele este eticheta vizibilă, starea vine din `aria-pressed`, acțiunea apare în `title` și în titlul dialogului. |
| C2 | Cererile în așteptare nu ieșeau în evidență; aprobarea însemna să ghicești că „Membru în grup” este butonul de aprobare. | Mare | Rezolvat: cererile vin primele, au chenar de atenție, obiectivul persoanei și butoane explicite „Aprobă accesul în grup” / „Respinge cererea”. |
| C3 | În dialog, „Confirmă” arăta identic cu „Renunță”, inclusiv la retragerea drepturilor de administrator. | Medie | Rezolvat: buton principal plin; acțiunile care iau un drept sînt roșii. |
| C4 | Pe telefon, cele patru comutatoare stăteau pe o coloană, iar lista devenea foarte lungă. | Mică | Rezolvat: două coloane până la 340 px. |
| C5 | Filtrul avea numărul doar pentru „Toate” și „Cereri”; lista goală nu oferea ieșire. | Mică | Rezolvat: număr la fiecare filtru, „Arată toate conturile” când căutarea nu găsește nimic. |
| C6 | Rândul de stare repeta comutatoarele în culoarea de accent. | Mică | Rezolvat: neutru, chihlimbar doar pentru cerere. |
| C7 | „Permite Google pentru contul meu” stă ascuns în „Profil și activitate”. | Mică | Recomandare: de mutat lângă lista administratorilor principali. |

## 3. Verificare

- `tsc -b`, `tsc -p tsconfig.tests.json`, `oxlint`, `depcruise`, `knip`: fără erori noi.
- Vitest: 178 fișiere, 2.740 de teste trecute.
- Playwright pe build (`E2E_PREVIEW=1`): `google.spec` (cu client Google de test), `admin-controale`, `accounts`, `member-release`, `admin-audit`, `online-program`, `mobil`, `inscriere-directa`, `admin` trecute.
- Testele care căutau comutatoarele după acțiune caută acum după eticheta vizibilă.
