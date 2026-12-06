# Studio de pagini pentru Runlift

## Direcție

Runlift are deja o listă cu ordinea secțiunilor din ediție și un comutator pentru cele două carduri dintre ediții. Fluxul nou aduce construcția paginii într-un singur loc, **Site → Pagini**. Administratorul alege o variantă de homepage, lucrează într-o listă de blocuri și vede conținutul pe telefon sau pe desktop înainte de publicare. Prima versiune acoperă ediția activă, înainte de lansare și între ediții.

## Decizii

- Folosește o listă ordonată cu inserare, mutare sus/jos, ascundere, afișare și eliminare. Tipurile de conținut sunt Banner, Text, Imagine și Îndemn la acțiune. Bannerul oferă bandă de anunț, imagine alăturată și afiș cu imagine pe fundal. Temele, imaginile Runlift și animațiile discrete sunt opțiuni discrete. Mișcarea se oprește când dispozitivul cere mișcare redusă.
- Hero-ul, navigarea, countdown-ul și regulile de înscriere rămân legate de faza evenimentului. Pe landing-ul activ, secțiunile existente din ediție apar în listă și se pot muta sau ascunde. Compoziția ediției rămâne valoarea implicită până la prima publicare din Pagini. În ziua cursei rămâne compoziția operațională. În celelalte două variante, blocurile editoriale apar după acțiunile și secțiunile esențiale.
- Folosește același renderer pentru conținutul editorial din preview și pagina publică. Blocurile conduse de sistem apar în preview prin etichete care indică sursa lor. În text și linkuri sunt acceptate câmpuri validate, fără HTML, scripturi sau imagini arbitrare.
- Documentul privat păstrează ciorna, ultima publicare și o revizie. Salvarea nu publică. Un conflict de revizie păstrează ciorna locală și oferă reîncărcarea voluntară. Citirea publică întoarce doar ultima compoziție publicată pentru fiecare variantă. O pagină fără publicare păstrează aspectul și regulile existente.

## Implementare și acceptare

1. Definește catalogul, contractul comun, migrarea și testele de permisiuni, coliziuni și compatibilitate.
2. Adaugă tabul Pagini și interfața cu listă, inspector și două lățimi. Probează selecția, reordonarea cu tastatura, câmpurile, redeschiderea ciornei, publicarea și protecția la ieșire.
3. Leagă rendererul de homepage, păstrând fazele operaționale și fallback-ul. Verifică paritatea de conținut, vizibilitate, lățime și mișcare redusă în browser pe date de test. Rulează verificările statice, testele și build-ul, apoi revizuiește fluxul de publicare și validarea URL-urilor.
