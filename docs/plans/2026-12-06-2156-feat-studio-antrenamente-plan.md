---
title: Studio de antrenamente și previzualizare pentru sportivi
type: feat
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-plan-bootstrap
execution: code
---

# Studio de antrenamente și previzualizare pentru sportivi

## Problemă și direcție

Prima versiune afișează trei statistici mari, patru acțiuni pe fiecare rând și mai multe câmpuri de text cu aceeași greutate. Previziunea se află după formular, departe de decizia de publicare. La lățime mică, lista precedă lucrul asupra săptămânii deschise. Din GetBetter merită preluate ordinea fazelor, accesul la context în timp ce scrii și o reprezentare distinctă a experienței sportivului. Runlift păstrează culorile, tipografia și controalele proprii. [GetBetter Club](https://getbetterclub.com/features/#phases)

| Direcție | Efect |
|---|---|
| Modernizarea formularului | Ridică finisajul vizual, cu aceiași pași pentru antrenor. |
| Studio cu faze și previzualizare comună | Face compunerea și verificarea două părți ale aceleiași sarcini. Include inserarea de intervale sau serii din câmpuri dedicate. |
| Constructor cu schemă separată pentru fiecare exercițiu | Susține ulterior cronometre și progres. Adaugă migrare, versiuni și un contract mai larg de publicare. |

A doua direcție livrează interacțiunile cerute în admin și folosește formatul existent al fazelor deja salvat în corpul săptămânii. Un model separat de exerciții rămâne o decizie pentru programe urmărite individual.

## Contract de produs

- R1. Pe desktop, biblioteca de săptămâni, editorul și previzualizarea au roluri vizuale distincte. Pe ecrane înguste, editorul are prioritate. Bara de jos oferă acces la previzualizare, iar butonul „Săptămâni” duce la bibliotecă. Operațiile secundare ale fiecărei săptămâni stau într-un meniu.
- R2. La deschiderea editorului, o săptămână nouă pornește pe faze. Dacă antrenorul lucrează în text liber, următoarea ciornă nouă păstrează preferința. Antrenorul vede faza activă și care faze conțin instrucțiuni. Poate schimba faza fără să piardă textul. Editorul liber rămâne accesibil și deschide direct săptămânile vechi.
- R3. În alergare poate adăuga un bloc cu repetări, distanță și pauză opțională. În forță poate adăuga un exercițiu cu serii, repetări și pauză opțională. Inserarea adaugă o linie la faza activă, păstrează instrucțiunile existente și se vede în previzualizare. Valorile incomplete sau invalide țin butonul dezactivat.
- R4. Previziunea folosește aceeași componentă cu pagina publică și se poate deschide înainte de salvare, în lățimi de telefon și desktop. Arată exact titlul, fazele și instrucțiunile care pleacă la publicare. Când conținutul lipsește, spune ce trebuie completat. Comutarea dispozitivului nu scrie date.
- R5. Cardul public prezintă fazele recunoscute drept secțiuni lizibile. Pentru textul vechi, corpul rămâne text cu aceleași rânduri. Linkurile, RPC-urile, vizibilitatea, versiunile și gărzile de editare se păstrează.

## Contract tehnic

`AdminAntrenamentTab` păstrează proprietatea asupra ciornei și a cererilor care scriu. Biblioteca primește datele și acțiunile existente. Editorul de faze deține selecția și intrările temporare pentru inserare. La schimbarea documentului, acestea se resetează, iar textul transmis editorului rămâne autoritatea. Codec-ul textului se mută în funcționalitatea de antrenament și e expus prin `index.ts`, astfel încât cardul public și adminul folosesc aceeași interpretare. Inserările sunt text editabil și nu au stare independentă după adăugare. Formatul salvat și ordinea fazelor rămân compatibile cu datele existente.

Dialogul refolosește `Dialog` pentru focus, Escape și izolarea tastaturii. Dimensiunile cardului depind de lățimea reală a containerului, inclusiv în previzualizare. Schimbarea fazei, procentul de completare și selecția dispozitivului folosesc tranziții scurte. Preferința de mișcare redusă le oprește. Informația rămâne disponibilă prin etichete, focus și text.

## Implementare și verificare

1. Mută codec-ul, compune cardul public structurat și verifică fidelitatea textului vechi și a fazelor salvate.
2. Construiește biblioteca, editorul și scena de previzualizare. Integrează inserările, preview-ul responsive, versiunile și semnalele de publicare.
3. Verifică în browser săptămâna existentă și cea nouă, trecerea între faze, două lățimi reale ale previzualizării, lipsa scrierilor la preview și publicarea aceleiași instrucțiuni. Verifică desktop 1280 px, telefon 375 px, tastatură și layout fără scroll lateral. Rulează tipurile, lint, teste și build.

Livrarea e completă când un antrenor poate compune o sesiune, verifica din editor ce vede publicul pe telefon și desktop, închide previzualizarea și reveni la propria ciornă. Revizia de produs evaluează ierarhia și înțelegerea acestor pași. Revizia tehnică evaluează codec-ul, comportamentul la schimbarea documentului și păstrarea contractului de publicare.

## Constatări din revizie

- Revizia de experiență a găsit că ordinea elementelor la tastatură pe telefon urmărea biblioteca înaintea editorului și că previzualizarea devenea greu de accesat în timpul editării. Ordinea documentului urmează acum ordinea afișată, iar previzualizarea se poate deschide din bara de jos.
- Revizia tehnică a găsit că trecerea la faze și înapoi putea modifica spațiile din textul vechi. Conversia păstrează acum sursa dacă fazele rămân intacte. Dialogul readuce focusul la butonul folosit pentru a-l deschide, inclusiv în Safari.
- Pentru o etapă cu programe individuale, conținutul publicat poate fi punctul de plecare pentru un model cu exerciții și versiuni stabile. Înscrierile la programe, progresul, feedbackul și accesul după plată pot evolua separat de formatul editorial folosit astăzi.
