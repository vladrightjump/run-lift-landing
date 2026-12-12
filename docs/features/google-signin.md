# Conectare Google pentru Run + Lift

## Organizatori

Google este opțional și se aprobă individual. La `/admin`, alege Google dacă ai deja aprobarea. Prima dată, verifică adresa afișată, introdu numele și parola de organizator și apasă **Asociază și intră**. Confirmarea expiră în 15 minute. De atunci, același cont Google deschide direct panoul. O adresă de sportiv nu conferă drepturi de organizator.

Parola rămâne disponibilă. Pentru schimbarea sau pierderea contului Google, ieși din panou și alege **Elimină asocierea cu Google**. Confirmă parola. Se închid toate celelalte sesiuni ale organizatorului. Pentru alt cont Google este necesară o aprobare nouă. Sesiunile noi durează 12 ore indiferent de metoda de autentificare. După cinci parole greșite accesul cu parolă se blochează 15 minute.

### Activarea Google pentru un administrator principal

1. Folosește propriul cont Google la `/cont` pentru a crea un profil verificat.
2. Autentifică-te cu parola ta de organizator la `/admin`. În **Antrenamente → Conturi**, caută adresa ta și deschide **Profil și activitate**.
3. Alege **Permite Google pentru contul meu de organizator**. Verifică atent adresa și confirmă parola proprie. Această acțiune rezervă identitatea Google pentru organizatorul conectat. Nu o folosi pe profilul altcuiva.
4. Deconectează-te din panou și alege Google la autentificare. Confirmă utilizatorul și parola pentru prima asociere. Verifică în **Conturi** starea afișată lângă numele tău.

Eliminarea asocierii din formular închide celelalte sesiuni și păstrează permisiunea de a reconecta aceeași identitate cu parola. Pentru schimbarea identității rezervate este necesară și revocarea aprobării în baza de date. Administratorii adăugați din profiluri se conectează cu email și parolă.

### Drepturi individuale

În **Antrenamente → Conturi**, caută un profil verificat. Un cont nou are doar acces la evenimentele lansate. Dacă nu există un eveniment activ, secțiunea lipsește din profil. Istoricul rămâne disponibil în panoul organizatorilor. Linkul de înscriere dispare la termenul limită.

- **Membru în grup** confirmă apartenența la grup pe site. Cererile din pagina grupului nu acordă automat acces. Telegram se gestionează separat.
- **Program în parc** arată antrenamentele din următoarele 14 zile. Poate fi activat independent de grup.
- **Online și jurnal** acordă acces la programul personal și la jurnal. Retragerea păstrează istoricul.
- **Administrator** deschide întregul panou, inclusiv gestionarea membrilor, evenimentelor, donațiilor și botului. Numai administratorii principali pot acorda sau retrage acest drept. Fiecare decizie cere confirmarea parolei proprii și se înregistrează în jurnal. Retragerea închide imediat sesiunile de administrator și păstrează contul de sportiv.

Un profil Google fără parolă își poate seta o parolă folosind **Ai uitat parola?** la `/cont`. După acordarea dreptului, noul administrator folosește emailul și parola la `/admin`. O sesiune obișnuită de sportiv nu deschide panoul.

## Sportivi

Vezi și [înregistrarea prin email și parolă](member-password.md), disponibilă în același profil.

La `/cont`, continuă cu Gmail sau Google Workspace. Folosește adresa proprie pentru a vedea participările înregistrate cu ea. Un profil nou începe fără acces la programul grupului și jurnal. Aprobarea din **Antrenamente → Conturi** este separată pentru fiecare. Jurnalul personal se deschide din profil. Pagina `/antrenamente-online` cere o sesiune de sportiv și acces online activ. Pe un dispozitiv comun, apasă **Deconectare** la final.

## Configurare

1. Aplică migrarea privată pentru conturi și apoi `supabase-migration-google-signin.sql`. Lasă vechiul flux Supabase Auth oprit. Browserul nu primește sesiuni Supabase Auth. Rolurile din schema publică rămân neschimbate.
2. În [Google Auth Platform](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), configurează un client de tip Web application cu originea JavaScript `https://parktraining.fit`. Pentru membri din afara organizației folosește public extern. Verifică disponibilitatea pentru utilizatori reali. Nu este necesar secretul OAuth.
3. Configurează ID-ul public în `GOOGLE_WEB_CLIENT_ID` în Supabase și publică funcția cu `supabase functions deploy google-signin --no-verify-jwt`. Funcția verifică semnătura Google, emitentul, destinatarul, vechimea și nonce-ul legat de rol. [Regulile Google pentru verificarea adresei](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) limitează accesul la istoricul de evenimente la căsuțe gestionate de Google.
4. Folosește același ID în `VITE_GOOGLE_WEB_CLIENT_ID` pe Vercel production, cu `VITE_MEMBER_ACCOUNTS` oprit. Reconstruiește site-ul. Testează autentificarea cu un cont propriu și deconectarea. Fără ID-ul frontend, site-ul păstrează accesul anterior.
5. Pentru oprire, dezactivează ambele variabile Google, reconstruiește site-ul și revocă sesiunile existente dacă este necesar. Nu rula din nou instalarea privată veche după migrarea Google. Profilurile Google sunt identificate după subiectul stabil din token și rămân separate de conturile Auth cu aceeași adresă.
