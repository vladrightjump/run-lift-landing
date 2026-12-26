# Domeniile de email: DMARC

DMARC spune serverelor de email ce să facă cu mesajele false trimise în numele domeniului. Se schimbă la furnizorul DNS, nu din cod.

## Starea de azi (26 decembrie 2026)

| Domeniu | Cine trimite | DMARC |
| --- | --- | --- |
| `parktraining.fit` | nimeni; site-ul a trimis de aici până la 26 decembrie 2026 | lipsește |
| `runlift.md` | site-ul, prin Resend (`noreply@runlift.md`), și răspunsurile de la `contact@runlift.md` | `p=none`, fără rapoarte |

Cât timp e `p=none` sau lipsește, oricine poate trimite un email care pare de la noi.

## Pasul 1: observare

Alege o adresă care primește rapoartele, pe domeniul `runlift.md`. Pune înregistrările TXT:

| Nume | Valoare |
| --- | --- |
| `_dmarc.parktraining.fit` | `v=DMARC1; p=none; rua=mailto:<adresa>` |
| `_dmarc.runlift.md` | `v=DMARC1; p=none; rua=mailto:<adresa>` |
| `parktraining.fit._report._dmarc.runlift.md` | `v=DMARC1` |

Ultima îi dă voie domeniului `runlift.md` să primească rapoartele celuilalt.

## Pasul 2: carantină

După cel puțin două săptămâni care cuprind un reminder și un anunț, uită-te în rapoarte. Dacă toate mesajele trimise de noi trec la DKIM sau SPF aliniat, schimbă `p=none` în `p=quarantine`, pe rând, întâi la `parktraining.fit`. Mesajele care nu trec ajung de atunci în spam.

La `runlift.md`, verifică întâi un răspuns trimis de la `contact@runlift.md`: în Gmail, „Afișează originalul” trebuie să arate DMARC: PASS.

## Pasul 3: respingere

După încă o lună fără mesaje bune oprite, `p=reject`.

**Întoarcere, la orice pas:** `p=none`.

**Verificare:** `dig +short TXT _dmarc.parktraining.fit`
