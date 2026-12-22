# Conturi de sportiv

La [Contul meu](https://parktraining.fit/cont), alege **Creează un cont**, scrie adresa de email și apasă **Trimite codul**. Introdu codul de șase cifre și o parolă de 12–128 de caractere. După confirmare, completează profilul. Salvarea profilului și cererea pentru grup sunt acțiuni separate.

La următoarea vizită, folosește emailul și parola. **Ai uitat parola?** trimite un cod de resetare. Schimbarea parolei închide sesiunile anterioare. Un cod rămâne valabil 10 minute. Poți cere un alt cod după un minut. Folosește numai ultimul cod.

Google rămâne disponibil. Pentru adăugarea unei parole la un profil Google, confirmă prin email aceeași adresă. Primul acces Google cu o adresă verificată Gmail sau Workspace asociază profilul de email existent. Identitățile Google deja asociate se recunosc după identificatorul stabil. Schimbarea adresei la Google elimină parola veche la următoarea autentificare Google. Dacă două identități Google diferite prezintă aceeași adresă, accesul prin parolă se oprește pentru acea adresă până la clarificare.

## Cont creat la înscriere

În formularul de înscriere, bifa **Creează-mi și un cont** este opțională și pornește nebifată. Înscrierea se salvează prima. Abia apoi ecranul de confirmare cere codul din emailul „Run + Lift · Confirmă adresa de email” și o parolă nouă. Emailul cu detaliile evenimentului vine separat.

- Dacă omul renunță sau codul nu ajunge, locul la eveniment rămâne al lui și nu se creează niciun cont. Poate relua oricând de la /cont, cu același email.
- Aceeași opțiune apare și pentru lista de așteptare.
- Cine e deja conectat vede o notă cu link spre /cont, nu bifa. Cine are deja cont folosește **Intră în cont**.
- Numele din formular completează profilul numai dacă acesta nu are încă nume.
- Înscrierea apare în cont după adresa de email, deci contul trebuie să aibă aceeași adresă.
- Bifa apare numai când conturile Google sunt active (VITE_GOOGLE_WEB_CLIENT_ID).

## Cont deschis din Telegram

Membrii grupului pot intra fără email și parolă, cu un link personal din bot. Își pot adăuga apoi un email din tabul Cont, iar parola se setează prin **Ai uitat parola?**. Detaliile sunt în [panou-membru.md](panou-membru.md).

## Operare

- Migrarea pentru parole se aplică după cea pentru Google. Ambele metode folosesc sesiuni private Run + Lift. O sesiune se închide după 7 zile fără activitate și cel târziu la 30 de zile după autentificare. Conturile de organizator rămân în fluxul separat de la /admin.
- Funcția member-login verifică Turnstile pentru domeniul parktraining.fit și folosește Resend. Are nevoie de TURNSTILE_SECRET_KEY, RESEND_API_KEY și o cheie aleatorie privată MEMBER_CODE_KEY de cel puțin 32 de octeți. Rotația ultimei chei invalidează codurile emise. Nu pune aceste valori în variabile VITE.
- Funcția member-login trimite și codul pentru emailul adăugat dintr-un cont deschis. Codul e legat de sesiunea care l-a cerut și are aceleași limite.
- Codurile sunt verificate prin HMAC și consumate o singură dată. Sunt permise cinci încercări per cod, cinci mesaje pe oră și opt parole greșite în 15 minute pentru fiecare adresă. Parolele sunt derivate cu PBKDF2-HMAC-SHA256, 600.000 de iterații și salt individual. Datele de verificare rămân inaccesibile browserului.
- Publică funcția cu verificarea JWT a gateway-ului oprită pentru a primi cereri înaintea autentificării. Păstrează configurarea Google și Turnstile în Vercel. Lasă VITE_MEMBER_ACCOUNTS oprit. Variabila activează vechiul flux Supabase Auth al proiectului partajat.
