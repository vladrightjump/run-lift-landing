# Conectare Google pentru Run + Lift

## Organizatori

Google este opțional și se aprobă individual. La `/admin`, alege Google dacă ai deja aprobarea. Prima dată, verifică adresa afișată, introdu numele și parola de organizator și apasă **Asociază și intră**. Confirmarea expiră în 15 minute. De atunci, același cont Google deschide direct panoul. O adresă de sportiv nu conferă drepturi de organizator.

Parola rămâne disponibilă. Pentru schimbarea sau pierderea contului Google, ieși din panou și alege **Elimină asocierea cu Google**. Confirmă parola. Se închid toate celelalte sesiuni ale organizatorului. Pentru alt cont Google este necesară o aprobare nouă. Sesiunea se închide după 2 ore fără activitate și cel târziu la 12 ore după autentificare, indiferent de metodă. După cinci parole greșite accesul cu parolă se blochează 15 minute.

### Activarea Google pentru un administrator principal

1. Folosește propriul cont Google la `/cont` pentru a crea un profil verificat.
2. Autentifică-te cu parola ta de organizator la `/admin`. În **Antrenamente → Conturi**, caută adresa ta și deschide **Profil și activitate**.
3. Alege **Permite Google pentru contul meu de organizator**. Verifică atent adresa și confirmă parola proprie. Această acțiune rezervă identitatea Google pentru organizatorul conectat. Nu o folosi pe profilul altcuiva.
4. Deconectează-te din panou și alege Google la autentificare. Confirmă utilizatorul și parola pentru prima asociere. Verifică în **Conturi** starea afișată lângă numele tău.

Eliminarea asocierii din formular închide celelalte sesiuni și păstrează permisiunea de a reconecta aceeași identitate cu parola. Pentru schimbarea identității rezervate este necesară și revocarea aprobării în baza de date.

### Parola uitată

1. La `/admin`, alege **Ai uitat parola?** și confirmă cu contul Google asociat contului tău de organizator.
2. Scrie parola nouă, de cel puțin 12 caractere. Celelalte sesiuni ale tale se închid.

Confirmarea ține 10 minute. Merge numai pentru administratorii principali cu un cont Google asociat, deci cine are acces la acel cont Google poate schimba parola. Fără asociere, parola se schimbă din baza de date. Administratorii numiți își schimbă parola de sportiv la `/cont`.

### Invitația unui administrator

1. În **Antrenamente → Conturi**, un administrator principal alege **Invită un administrator**, scrie adresa Gmail a persoanei și confirmă cu parola proprie.
2. Trimite persoanei linkul `https://runlift.md/admin`. Linkul nu conține nimic secret și nu dă acces altcuiva: contează contul Google cu adresa invitată.
3. Persoana deschide linkul și alege Google. Primește drepturile de administrator, iar dacă nu avea profil, i se face unul. De acum intră la fel de fiecare dată.

Invitația ține 14 zile, se folosește o singură dată și se poate anula din aceeași listă. Merge numai cu adrese `@gmail.com`, unde Google confirmă că adresa e a contului. Dacă persoana își schimbă adresa contului Google, pierde drepturile și are nevoie de o invitație nouă.

### Drepturi individuale

În **Antrenamente → Conturi**, fiecare cont are trei căi și, separat, administrarea. Fiecare decizie cere confirmare, se înregistrează în jurnal, iar sportivul primește un email.

- **Evenimente** este activ implicit. Profilul arată înscrierile la toate edițiile și linkul de înscriere cât timp ediția curentă e deschisă. Oprirea ascunde secțiunea; înscrierile rămân în panou.
- **Grup** înseamnă apartenența la grup și programul din parc pentru următoarele 14 zile. Cererile vin din profil sau din linkul de pe homepage și apar primele în listă. Telegram se gestionează separat.
- **Online** acordă programul personal și jurnalul. Sportivul îl poate cere din profil sau de pe `/antrenamente-online`; cererea apare primele în listă, cu **Activează** sau **Respinge**. Retragerea păstrează istoricul.
- **Administrator** deschide întregul panou, inclusiv gestionarea membrilor, evenimentelor, donațiilor și botului. Numai administratorii principali pot acorda sau retrage acest drept, cu parola proprie. Retragerea închide imediat sesiunile de administrator și păstrează contul de sportiv. Pentru administrator nu se trimite email.

Comutatorul **Administrator** apare la conturile cu parolă; pentru celelalte se folosește invitația. După acordarea dreptului, noul administrator intră la `/admin` cu emailul și parola sau cu Google, dacă profilul lui e legat de un cont Google. O sesiune obișnuită de sportiv nu deschide panoul.

## Sportivi

Vezi și [înregistrarea prin email și parolă](member-password.md), disponibilă în același profil.

La `/cont`, continuă cu Gmail sau Google Workspace. Folosește adresa proprie pentru a vedea participările înregistrate cu ea. Un profil nou are evenimentele active și poate cere accesul în grup și la programul online. Aprobarea din **Antrenamente → Conturi** este separată pentru fiecare. Jurnalul personal se deschide din profil. Pagina `/antrenamente-online` cere o sesiune de sportiv și acces online activ. Pe un dispozitiv comun, apasă **Deconectare** la final.

## Aspectul butonului

Butonul e desenat de Google într-un iframe, deci CSS-ul nostru nu ajunge în interior. Folosim doar [opțiunile oficiale](https://developers.google.com/identity/gsi/web/reference/js-reference): tema `outline_dark` pe pagina întunecată a sportivilor și `outline` pe pagina deschisă a organizatorilor. Google îl desenează la 40px înălțime; îl mărim proporțional, cum permit [regulile de brand](https://developers.google.com/identity/branding-guidelines), până la înălțimea butonului principal al formularului. Dacă vizitatorul a mai intrat cu Google, butonul îi arată numele și adresa. Asta decide Google.

## Configurare

1. Aplică migrarea privată pentru conturi și apoi `supabase-migration-google-signin.sql`. Lasă vechiul flux Supabase Auth oprit. Browserul nu primește sesiuni Supabase Auth. Rolurile din schema publică rămân neschimbate.
2. În [Google Auth Platform](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), configurează un client de tip Web application cu originea JavaScript `https://runlift.md`. Pentru membri din afara organizației folosește public extern. Verifică disponibilitatea pentru utilizatori reali. Nu este necesar secretul OAuth.
3. Configurează ID-ul public în `GOOGLE_WEB_CLIENT_ID` în Supabase și publică funcția cu `supabase functions deploy google-signin --no-verify-jwt`. Funcția verifică semnătura Google, emitentul, destinatarul, vechimea și nonce-ul legat de rol. [Regulile Google pentru verificarea adresei](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) limitează accesul la istoricul de evenimente la căsuțe gestionate de Google.
4. Folosește același ID în `VITE_GOOGLE_WEB_CLIENT_ID` pe Vercel production, cu `VITE_MEMBER_ACCOUNTS` oprit. Reconstruiește site-ul. Testează autentificarea cu un cont propriu și deconectarea. Fără ID-ul frontend, site-ul păstrează accesul anterior.
5. Pentru oprire, dezactivează ambele variabile Google, reconstruiește site-ul și revocă sesiunile existente dacă este necesar. Nu rula din nou instalarea privată veche după migrarea Google. Profilurile Google sunt identificate după subiectul stabil din token și rămân separate de conturile Auth cu aceeași adresă.
