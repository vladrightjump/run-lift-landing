# Conectare Google pentru Run + Lift

## Organizatori

Google este opțional și se aprobă individual. La `/admin`, alege Google dacă ai deja aprobarea. Prima dată, verifică adresa afișată, introdu numele și parola de organizator și apasă **Asociază și intră**. Confirmarea expiră în 15 minute. De atunci, același cont Google deschide direct panoul. O adresă de sportiv nu conferă drepturi de organizator.

Parola rămâne disponibilă. Pentru schimbarea sau pierderea contului Google, ieși din panou și alege **Elimină asocierea cu Google**. Confirmă parola. Se închid toate celelalte sesiuni ale organizatorului. Pentru alt cont Google este necesară o aprobare nouă. Sesiunile noi durează 12 ore indiferent de metoda de autentificare. După cinci parole greșite accesul cu parolă se blochează 15 minute.

### Aprobarea unui organizator

Aplică migrarea `supabase-migration-organizer-guard.sql` după migrarea pentru parole. Lista inițială este goală. Pentru o asociere existentă confirmată de proprietar, copiază perechea `user_id, subject` din `runlift.google_admin_links` în `runlift.organizer_google_access` doar pentru acel organizator.

Pentru o asociere nouă, organizatorul se conectează întâi prin Google la `/cont`. Verifică identitatea cu organizatorul pe un canal cunoscut. Folosește o conexiune privată la baza de date și parametri pentru numele de organizator și adresa Google confirmată. Verifică dacă rezultatul conține exact un rând. Nu publica valorile în depozit.

```sql
insert into runlift.organizer_google_access(user_id, subject)
select u.id, (select m.google_subject from runlift.member_accounts m
              where lower(m.member_email)=lower($2) and m.google_subject is not null)
from runlift.admin_users u where u.username=$1
returning user_id;
```

Organizatorul confirmă apoi parola la `/admin`. Aprobarea este verificată înainte de emiterea confirmării, la asociere și la fiecare autentificare Google. Pentru revocare completă, elimină aprobarea, asocierea și sesiunile organizatorului într-o singură tranzacție. Eliminarea din formular închide celelalte sesiuni și desface asocierea, dar păstrează permisiunea de a reconecta aceeași identitate cu parola.

## Sportivi

Vezi și [înregistrarea prin email și parolă](member-password.md), disponibilă în același profil.

La `/cont`, continuă cu Gmail sau Google Workspace. Folosește adresa proprie pentru a vedea participările înregistrate cu ea. Un profil nou începe fără acces la programul grupului și jurnal. Aprobarea din **Antrenamente → Conturi** este separată pentru fiecare. Jurnalul personal se deschide din profil. Programul public rămâne disponibil la adresa obișnuită. Pe un dispozitiv comun, apasă **Deconectare** la final.

## Configurare

1. Aplică migrarea privată pentru conturi și apoi `supabase-migration-google-signin.sql`. Lasă vechiul flux Supabase Auth oprit. Browserul nu primește sesiuni Supabase Auth. Rolurile din schema publică rămân neschimbate.
2. În [Google Auth Platform](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), configurează un client de tip Web application cu originea JavaScript `https://parktraining.fit`. Pentru membri din afara organizației folosește public extern. Verifică disponibilitatea pentru utilizatori reali. Nu este necesar secretul OAuth.
3. Configurează ID-ul public în `GOOGLE_WEB_CLIENT_ID` în Supabase și publică funcția cu `supabase functions deploy google-signin --no-verify-jwt`. Funcția verifică semnătura Google, emitentul, destinatarul, vechimea și nonce-ul legat de rol. [Regulile Google pentru verificarea adresei](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) limitează accesul la istoricul de evenimente la căsuțe gestionate de Google.
4. Folosește același ID în `VITE_GOOGLE_WEB_CLIENT_ID` pe Vercel production, cu `VITE_MEMBER_ACCOUNTS` oprit. Reconstruiește site-ul. Testează autentificarea cu un cont propriu și deconectarea. Fără ID-ul frontend, site-ul păstrează accesul anterior.
5. Pentru oprire, dezactivează ambele variabile Google, reconstruiește site-ul și revocă sesiunile existente dacă este necesar. Nu rula din nou instalarea privată veche după migrarea Google. Profilurile Google sunt identificate după subiectul stabil din token și rămân separate de conturile Auth cu aceeași adresă.
