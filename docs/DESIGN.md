# Sistemul de design

Site-ul, contul și adminul au aceeași paletă, aceeași literă și aceleași componente: tema „linii".
Diferă doar densitatea, mai strânsă în admin, și butonul principal: portocaliu pe site, cerneală
în admin. Tema închisă, cu lime, nu mai e folosită de nicio pagină; valorile ei sunt încă în
`tokens.css`, ca bază peste care „linii" își scrie culorile.

- Valorile publice, cu tema închisă și `[data-forma='linii']`: [`tokens.css`](../src/shared/styles/tokens.css).
- Câmpul, lista, bifa, glisorul și `<details>`: [`controale.css`](../src/shared/styles/controale.css).
- Densitatea și culorile proprii adminului: [`RadacinaAdmin.module.css`](../src/features/admin/components/RadacinaAdmin.module.css).
- Garda: [`jetoaneCss`](../tests/unit/jetoaneCss.test.ts). Pică la o valoare scrisă de mână.

Componentele nu știu pe ce temă stau. O componentă care are nevoie de altă culoare în admin
cere un jeton cu alt înțeles (`--color-action`), nu verifică unde se află.

## Jetoane

| Familie | Pentru ce | Trepte |
| --- | --- | --- |
| `--color-bg`, `-surface`, `-surface-hover` | fundalul paginii, al unei cutii, al unui rând sub mouse | |
| `--color-border`, `-border-control` | linia de despărțire; conturul unui câmp sau buton | |
| `--color-text`, `-text-soft`, `-muted` | textul, textul secundar, explicațiile | |
| `--color-accent`, `-accent-soft`, `-on-accent` | portocaliu (lime pe tema închisă), varianta lui stinsă, textul de pe el | |
| `--color-action`, `-on-action` | butonul principal: portocaliu pe site, cerneală în admin | |
| `--color-warn`, `-danger`, `-danger-strong`, `-danger-soft` | atenție, eroare, ștergere | |
| `--fs-*` | mărimea textului | `3xs` 10 · `2xs` 11 · `xs` 12 · `sm` 13 · `md` 14 · `lg` 15 · `xl` 16 · `2xl` 17 · `3xl` 18 · `4xl` 20 · `5xl` 22 · `6xl` 24 · `7xl` 28 · `8xl` 34 |
| `--space-N` | spații; `N` e valoarea în pixeli | 2 4 6 8 10 12 14 16 20 24 28 32 40 48 64 |
| `--radius-*` | colțuri | `sm` 4 · `md` 6 · `lg` 10 · `xl` 16 · `2xl` 28 · `pill` |
| `--shadow-*` | umbre | `raised`, `overlay`, `accent`, `focus` |
| `--dur-*`, `--ease-*` | mișcare | `fast` 150 · fără sufix 200 · `slow` 300 · `reveal` 600 ms; `out`, `spring` |
| `--control-*`, `--button-*`, `--card-*` | mărimile controalelor, diferite pe site și în admin | |
| `--font-body`, `--font-display` | Wix Madefor Display; Archivo și Anton pe tema închisă | |

Adminul are în plus câteva culori proprii (`--color-ink`, `--color-input`, `--color-graph`…).
O pagină publică nu le poate cere: garda pică.

### Ce poate rămâne număr

- un titlu de afiș, fluid (`clamp`) sau unic, de cel puțin 24px;
- un spațiu mai mare de 32px care nu e pe scară, linia de 1px și corecturile optice negative;
- un colț de 2px pe o dungă subțire și `50%` pe un cerc;
- durata unei animații unice, de la 400 ms în sus;
- inelele și liniile `inset` din `box-shadow`;
- culorile transparente, folosite ca voal peste o fotografie.

Orice altă excepție e scrisă pe nume în gardă, cu motivul ei. Lista se scurtează, nu crește.

### Praguri de ecran

480, 640, 760, 900 și 1100px. `@media` nu poate citi un jeton, deci numerele se scriu direct,
iar garda verifică să fie din listă.

## Componente

Toate sunt în [`src/shared/ui`](../src/shared/ui).

| Componentă | Când | Variante |
| --- | --- | --- |
| `Button` | orice buton; cu `href` devine link | `variant`: `primary`, `secondary`, `ghost`, `link`, `danger`, `danger-outline`; `size`: `small`, `normal`, `large`; `fullWidth` |
| `Field`, `TextareaField`, `SelectField`, `PasswordField`, `Checkbox` | un câmp cu eticheta, eroarea și indiciul lui | `error`, `hint`, `invalid` |
| `FormError` | eroarea întregului formular | |
| `FormResult` | răspunsul care ia locul formularului trimis | `titleLevel` |
| `Card` | o cutie | `highlighted`; `as`: `div`, `section`, `article` |
| `DateField`, `CampTimp` | o dată, o oră sau amândouă; `DateField` vine cu eticheta lui | `type`: `date`, `time`, `datetime-local` |
| `CampNumar` | un număr, cu minus și plus | |
| `Comutator` | ceva pornit sau oprit, care se aplică pe loc; într-un ecran cu bară de salvare, odată cu restul | |
| `Segmente` | câteva vederi sau formate lipite; cu `multe`, se pot aprinde mai multe | `multe` |
| `Calendar`, `Ceas` | piesele din care e făcut `CampTimp`, când stau direct în pagină | |
| `Tabs` | taburi după modelul WAI-ARIA | `variant`: `large`, `line`, `plutitor` |
| `SectionHead` | titlul numerotat al unei secțiuni publice | |
| `Dialog` | confirmare sau formular scurt peste pagină, cu focusul ținut înăuntru | `rol`: `dialog`, `alertdialog` |
| `MeniuActiuni`, `GrupRadio` | acțiunile unui rând și o alegere din câteva, în admin | |
| `Icon` | pictogramele | `marime` |
| `Notificare`, `NotificariZona` | ce s-a întâmplat fără tine: un card cu semn, titlu, detaliu și cel mult o acțiune; stă în pagină sau apare de la sine în zona din dreapta sus (sus, pe telefon) și pleacă după 8 secunde | `ton`: `accent`, `simplu`; `insigna` înlocuiește semnul rotund |
| `Insigna` | semnul unei realizări: un tur de pistă în jurul cifrei. Se pune și în `Notificare`, prin `insigna` | `obtinuta`; `noua` aleargă turul o dată; mărimea din `--insigna` |
| `Conversatie` | replicile dintre doi oameni, cele vechi strânse; aceeași în cont și în admin | `laVedere` |
| `Realizari` | lista realizărilor unui om, obținute și următoare, aceeași în cont și în admin | `subtitlu`: `h3`, `h4` |
| `Toast`, `ToastAdmin` | mesajul scurt de pe site; cel din admin poate avea „Anulează” | |
| `AccessLayout`, `CadruScurt` | cadrul paginilor de autentificare; cel al paginilor scurte deschise din email | |
| `Pagina`, `Bara` | fondul unei pagini publice, cu turnanta din colț, și bara ei de sus | |

`compact` pe `Button`, câmpuri și `Card` dă litere de text și colțuri rotunjite: ecranele de
cont și adminul. Fără el, butonul are litere de afiș, ca pe site.

Nu există o componentă pentru tabele: fiecare tabel din admin are altă structură, iar o componentă
comună ar fi ascuns-o. Dacă apar două la fel, atunci se scoate una.

### Tema „linii"

O pagină publică stă în `Pagina`, care pune `data-forma="linii"`; în admin, atributul stă pe
`<html>`. El schimbă doar jetoane, deci componentele nu întreabă pe ce pagină sunt.

- **Ce e ales** e cerneală plină, cu un semn portocaliu (`--semn-ales`). **Ce e acum** e portocaliu.
- Portocaliul stă pe suprafețe, linii și semne. Ca text mic nu are destul contrast pe alb; pe el
  se scrie cu cerneală. Un link e cerneală, subliniat cu portocaliu (`--link-line`).
- Eroarea și ștergerea sunt roșu rece, ca să nu semene cu portocaliul.
- Un panou de cerneală poartă `data-fond="cerneala"`: butoanele și textul din el se inversează singure.
- `--lane-line` e linia culoarelor: turnanta din colț, pista săptămânii și subsolul.

[`Suprafete.module.css`](../src/shared/ui/Suprafete.module.css) are suprafețele pe care o componentă
le compune în clasa ei: `cutie` (panoul alb), `mata` (lasă să se vadă ce e dedesubt, doar peste o
fotografie sau un grafic), `picatura` și `pastila` (butonul scurt), `aprins` (cardul portocaliu, unul
singur pe ecran). Lățimea conținutului vine din `cadru`
([`Cadru.module.css`](../src/shared/ui/Cadru.module.css)).

### Mișcarea

- Sub mouse, culoarea trece prin buton ca pe un culoar (`--button-run`). În câmpul în care scrii,
  linia portocalie se întinde pe dedesubt (`--field-run`).
- Ce e ales alunecă de la un loc la altul: pastila din `Segmente` și `Tabs`, discul din `Calendar`,
  alergătorii din `Ceas`.
- Pe homepage, [`miscare.ts`](../src/features/landing/lib/miscare.ts): `useAparut` pornește o
  secțiune când ajunge pe ecran, `useLaDerulare` leagă o valoare CSS de derulare, iar `useViteza`
  grăbește coloanele de fotografii.
- Cu mișcarea redusă, totul e la locul lui de la început.

### Data, ora și numerele

`CampTimp` și `CampNumar` țin dedesubt câmpul browserului, cu valoarea, validarea și tastatura lui.
Deasupra, data se citește în română, iar clicul deschide calendarul ori ceasul nostru: lângă câmp pe
calculator, foaie de jos pe telefon. Din taste se deschid cu Alt și săgeata în jos, F4 sau spațiu.

Cadranul din Sănătate își ia geometria din [`inel.ts`](../src/shared/lib/inel.ts): un tur are 24 de
unități, ca orele unei zile. Pista de pe homepage o are pe a ei, în
[`pista.ts`](../src/features/landing/lib/pista.ts).

### Exemple

```tsx
<Button size="large" onClick={trimite}>Înscrie-te</Button>
<Button variant="secondary" href="/despre-noi">Despre noi</Button>
<Button compact size="small" variant="danger-outline" onClick={sterge}>Șterge</Button>

<Field label="Prenume" name="prenume" error={erori.prenume} />
<SelectField compact label="Ediția" value={editie} onChange={alege}>…</SelectField>

<Card as="section" compact>…</Card>

<Tabs label="Contul meu" variant="line" tabs={file} selected={fila} onSelect={setFila}
  tabId={(id) => `tab-${id}`} panelId={(id) => `panou-${id}`} />
```

```css
.lista { display: grid; gap: var(--space-12); padding: var(--space-20); }
.nota { color: var(--color-muted); font-size: var(--fs-sm); }
```

## Când schimbi ceva

- **O culoare sau o mărime peste tot:** schimbi jetonul. Dacă e culoare, verifică și valoarea din
  tema adminului; garda cere ca fiecare culoare publică să aibă pereche.
- **O nuanță nouă:** caută întâi un jeton cu același înțeles. Dacă nu există, adaugă-l în ambele teme.
- **Orice schimbare vizuală:** `npm run capturi` fotografiază fiecare pagină înainte și după, la
  390 și 1440px, și arată diferențele. O pagină sau o stare nouă înseamnă un rând în `tests/capturi/`.
