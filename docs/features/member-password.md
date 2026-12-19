# Conturi de sportiv

La [Contul meu](https://parktraining.fit/cont), alege **Creează un cont**, scrie adresa de email și apasă **Trimite codul**. Introdu codul de șase cifre și o parolă de 12–128 de caractere. După confirmare, completează profilul. Salvarea profilului și cererea pentru grup sunt acțiuni separate.

La următoarea vizită, folosește emailul și parola. **Ai uitat parola?** trimite un cod de resetare. Schimbarea parolei închide sesiunile anterioare. Un cod rămâne valabil 10 minute. Poți cere un alt cod după un minut. Folosește numai ultimul cod.

Google rămâne disponibil. Pentru adăugarea unei parole la un profil Google, confirmă prin email aceeași adresă. Primul acces Google cu o adresă verificată Gmail sau Workspace asociază profilul de email existent. Identitățile Google deja asociate se recunosc după identificatorul stabil. Schimbarea adresei la Google elimină parola veche la următoarea autentificare Google. Dacă două identități Google diferite prezintă aceeași adresă, accesul prin parolă se oprește pentru acea adresă până la clarificare.

## Operare

- Migrarea pentru parole se aplică după cea pentru Google. Ambele metode folosesc sesiuni private Run + Lift. O sesiune se închide după 7 zile fără activitate și cel târziu la 30 de zile după autentificare. Conturile de organizator rămân în fluxul separat de la /admin.
- Funcția member-login verifică Turnstile pentru domeniul parktraining.fit și folosește Resend. Are nevoie de TURNSTILE_SECRET_KEY, RESEND_API_KEY și o cheie aleatorie privată MEMBER_CODE_KEY de cel puțin 32 de octeți. Rotația ultimei chei invalidează codurile emise. Nu pune aceste valori în variabile VITE.
- Codurile sunt verificate prin HMAC și consumate o singură dată. Sunt permise cinci încercări per cod, cinci mesaje pe oră și opt parole greșite în 15 minute pentru fiecare adresă. Parolele sunt derivate cu PBKDF2-HMAC-SHA256, 600.000 de iterații și salt individual. Datele de verificare rămân inaccesibile browserului.
- Publică funcția cu verificarea JWT a gateway-ului oprită pentru a primi cereri înaintea autentificării. Păstrează configurarea Google și Turnstile în Vercel. Lasă VITE_MEMBER_ACCOUNTS oprit. Variabila activează vechiul flux Supabase Auth al proiectului partajat.
