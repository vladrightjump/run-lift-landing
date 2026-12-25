# Sistemul de design

Site-ul și adminul folosesc aceleași nume de jetoane și aceleași componente. Diferă doar
valorile: site-ul e închis și aerisit, adminul e luminos și strâns.

- Valorile publice: [`tokens.css`](../src/shared/styles/tokens.css).
- Valorile adminului, sub aceleași nume: [`RadacinaAdmin.module.css`](../src/features/admin/components/RadacinaAdmin.module.css).
- Garda: [`jetoaneCss`](../tests/unit/jetoaneCss.test.ts). Pică la o valoare scrisă de mână.

Componentele nu știu pe ce temă stau. O componentă care are nevoie de altă culoare în admin
cere un jeton cu alt înțeles (`--color-action`), nu verifică unde se află.

## Jetoane

| Familie | Pentru ce | Trepte |
| --- | --- | --- |
| `--color-bg`, `-surface`, `-surface-hover` | fundalul paginii, al unei cutii, al unui rând sub mouse | |
| `--color-border`, `-border-control` | linia de despărțire; conturul unui câmp sau buton | |
| `--color-text`, `-text-soft`, `-muted` | textul, textul secundar, explicațiile | |
| `--color-accent`, `-accent-soft`, `-on-accent` | lime, varianta ei stinsă, textul de pe ea | |
| `--fill-accent` | limele lichid: cardul important și butonul de sticlă ales | |
| `--color-action`, `-on-action` | butonul principal: lime pe site, cerneală în admin | |
| `--color-warn`, `-danger`, `-danger-strong`, `-danger-soft` | atenție, eroare, ștergere | |
| `--fs-*` | mărimea textului | `3xs` 10 · `2xs` 11 · `xs` 12 · `sm` 13 · `md` 14 · `lg` 15 · `xl` 16 · `2xl` 17 · `3xl` 18 · `4xl` 20 · `5xl` 22 · `6xl` 24 · `7xl` 28 · `8xl` 34 |
| `--space-N` | spații; `N` e valoarea în pixeli | 2 4 6 8 10 12 14 16 20 24 28 32 40 48 64 |
| `--radius-*` | colțuri | `sm` 4 · `md` 6 · `lg` 10 · `xl` 16 · `2xl` 28 · `pill` |
| `--shadow-*` | umbre | `raised`, `overlay`, `accent`, `focus` |
| `--dur-*`, `--ease-*` | mișcare | `fast` 150 · fără sufix 200 · `slow` 300 · `reveal` 600 ms; `out`, `spring` |
| `--control-*`, `--button-*`, `--card-*` | mărimile controalelor, diferite pe site și în admin | |
| `--font-body`, `--font-display` | Archivo pentru text, Anton pentru titluri; Wix Madefor Display pe homepage | |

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
| `Tabs` | taburi după modelul WAI-ARIA | `variant`: `large`, `line`, `glass` |
| `SectionHead` | titlul numerotat al unei secțiuni publice | |
| `Dialog` | confirmare sau formular scurt peste pagină, cu focusul ținut înăuntru | `rol`: `dialog`, `alertdialog` |
| `MeniuActiuni`, `GrupRadio` | acțiunile unui rând și o alegere din câteva, în admin | |
| `Icon` | pictogramele | `marime` |
| `Toast`, `ToastAdmin` | mesajul scurt de pe site; cel din admin poate avea „Anulează” | |
| `AccessLayout`, `CadruScurt` | cadrul paginilor de autentificare; cel al paginilor scurte deschise din email | |
| `PaginaSticla`, `BaraSticla` | fondul cu lumină al unei pagini de sticlă și bara ei de sus | `lunga` pe `PaginaSticla` |

`compact` pe `Button`, câmpuri și `Card` dă litere de text și colțuri rotunjite: ecranele de
cont și adminul. Fără el, butonul are litere de afiș, ca pe site.

Nu există componente pentru tabele sau insigne: fiecare tabel din admin are altă structură, iar
o componentă comună ar fi ascuns-o. Dacă apar două la fel, atunci se scoate una.

### Sticla

Sănătate și paginile publice, fără homepage, eveniment și înscriere, au suprafețe de sticlă, din
[`Sticla.module.css`](../src/shared/ui/Sticla.module.css). O componentă le compune în clasa ei,
care dă colțurile și locul: `.panou { composes: sticla from '…/Sticla.module.css'; }`.

| Clasă | Pentru ce |
| --- | --- |
| `sticla` | panoul translucid, peste o lumină lină |
| `mata` | neclaritatea din spate, doar peste o fotografie sau un grafic; costă la fiecare cadru |
| `picatura` | butonul de sticlă; cu `aria-pressed` se umple cu lime |
| `pastila` | un link sau un buton scurt, scris pe o picătură |
| `lime` | cardul plin, unul singur pe ecran |
| `glisor` | `<input type="range">` |

O pagină de sticlă stă în `PaginaSticla`, care pune `data-forma="sticla"`. Atributul schimbă doar
jetoanele de formă (`--button-*`, `--field-*`, `--label-*`, `--card-*`, `--section-*`), deci
`Button`, `Field`, `Card` și `SectionHead` devin de sticlă fără vreo variantă nouă. O componentă
citește jetonul și nu întreabă pe ce pagină e. Lățimea conținutului vine din `cadru`
([`CadruSticla.module.css`](../src/shared/ui/CadruSticla.module.css)).

### Linii

Homepage-ul grupului are `data-forma="linii"`: fond alb rece, cerneală grafit, portocaliu și
Wix Madefor Display, fără sticlă. Tema schimbă culorile, fonturile și jetoanele `--glass-*` și
`--drop-*`, deci `Button`, `BaraSticla`, `sticla` și `picatura` devin plate fără variante noi.

- Portocaliul stă pe suprafețe, linii și semne. Ca text mic nu are destul contrast pe alb; pe el
  se scrie cu cerneală.
- `--lane-line` e linia culoarelor: sus, pe pista săptămânii și în subsol.
- Mișcarea stă în [`miscare.ts`](../src/features/landing/lib/miscare.ts): `useAparut` pornește o
  secțiune când ajunge pe ecran, `useLaDerulare` leagă o valoare CSS de derulare, iar `useViteza`
  grăbește coloanele de fotografii. Cu mișcarea redusă, totul e la vedere de la început.
- Blocurile publicate din admin rămân pe tema închisă, într-un panou cu `data-tema="public"`.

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
- **Un bloc al site-ului care apare și în admin** poartă `data-tema="public"` și își păstrează culorile.
- **Orice schimbare vizuală:** `npm run capturi` fotografiază fiecare pagină înainte și după, la
  390 și 1440px, și arată diferențele. O pagină sau o stare nouă înseamnă un rând în `tests/capturi/`.
