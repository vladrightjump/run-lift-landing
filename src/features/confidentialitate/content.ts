import { CONTACT_EMAIL } from '../../shared/lib/config';

/**
 * Politica descrie ce face codul. Când se schimbă ce păstrăm, cine vede sau ce serviciu folosim,
 * se schimbă și rândul de aici, împreună cu `VERSIUNE`. Datele de la ceas au și un acord separat,
 * în `sanatate/components/Conectare.tsx`: cele două texte numesc aceleași date.
 */
export const VERSIUNE = { iso: '2026-12-28', text: '28 decembrie 2026' };

/** Datele pe care operatorul le-a aprobat pentru pagina publică. */
export const OPERATOR = {
  nume: 'Vladislav Filip',
  adresa: 'str. Bariera Orhei 5/1, scara 1, MD-2059, Chișinău, Republica Moldova',
  email: CONTACT_EMAIL,
};

/** Când primim date, ce primim, pentru ce și pe ce temei. */
export const SITUATII = [
  { cand: 'Te înscrii la un eveniment sau pe lista de așteptare', ce: 'Nume, telefon, email, data nașterii, numele echipei', deCe: 'Îți ținem locul, verificăm vârsta minimă și te anunțăm despre eveniment. Organizatorii văd data nașterii și ca să știe când e ziua ta', temei: 'Înscrierea ta (contract); interesul nostru legitim pentru ziua de naștere' },
  { cand: 'Ceri să fii anunțat', ce: 'Nume, prenume, telefon, email', deCe: 'Îți scriem când se deschid înscrierile', temei: 'Acordul tău' },
  { cand: 'Îți faci cont', ce: 'Nume, email, parola (păstrată ca amprentă, nu o putem citi) sau legătura cu contul Google', deCe: 'Intri în cont și îți vezi istoricul', temei: 'Contul tău (contract)' },
  { cand: 'Folosești contul', ce: 'Obiective, recorduri, obiectivul lunar, jurnalul programului online', deCe: 'Îți arătăm progresul, iar organizatorii răspund la obiective', temei: 'Contul tău (contract)' },
  { cand: 'Vii la antrenamentele de grup', ce: 'Numele și contul de Telegram, răspunsurile „Vin” sau „Nu”, prezența, ziua de naștere, mesajele trimise organizatorilor prin bot sau din cont și răspunsurile lor', deCe: 'Organizăm antrenamentele și, dacă vrei, te felicităm', temei: 'Participarea ta în grup (contract); acordul tău pentru felicitări' },
  { cand: 'Donezi sau plătești', ce: 'Suma, data și felul plății, fără datele cardului', deCe: 'Ținem evidența banilor grupului', temei: 'Interesul nostru legitim' },
  { cand: 'Participi la un giveaway', ce: 'Nume, telefon, email, contul de Instagram', deCe: 'Tragem la sorți și contactăm câștigătorul', temei: 'Regulamentul acceptat (contract); acordul tău pentru alte mesaje' },
  { cand: 'Primești emailuri de la noi sau ne scrii', ce: 'Adresa, subiectul, textul și dacă mesajul a plecat', deCe: 'Știm ce ți-am trimis, nu trimitem de două ori și îți răspundem', temei: 'Interesul nostru legitim' },
  { cand: 'Trimiți un formular', ce: 'Adresa IP, folosită la verificarea anti-robot', deCe: 'Oprim înscrierile false', temei: 'Interesul nostru legitim' },
];

export const SERVICII = [
  ['Supabase', 'Baza de date și conturile, pe servere din Frankfurt, Germania'],
  ['Vercel', 'Găzduirea site-ului și numărarea vizitelor'],
  ['Railway', 'Găzduirea botului de Telegram'],
  ['Resend', 'Trimiterea emailurilor'],
  ['ImprovMX și Gmail', 'Primirea emailurilor pe care ni le scrii'],
  ['Cloudflare Turnstile', 'Verificarea anti-robot din formulare'],
  ['Cloudflare R2', 'Copia de siguranță a bazei, criptată, pe servere din Uniunea Europeană'],
  ['Google', 'Intrarea cu contul Google, dacă o alegi, harta locului și fonturile site-ului'],
  ['YouTube', 'Clipurile, când le pornești'],
  ['Telegram', 'Grupul și mesajele botului'],
  ['COROS sau Suunto', 'Datele ceasului tău, dacă îl conectezi'],
];

export const TERMENE = [
  ['Înscrierile la evenimente și lista de așteptare', '2 ani după eveniment'],
  ['Contul, obiectivele, recordurile și jurnalul', 'Până ceri ștergerea contului'],
  ['Prezențele și profilul din grup', 'Cât ești în grup și încă 1 an'],
  ['Donațiile și plățile', 'Cât ținem evidența banilor grupului sau cât cere legea'],
  ['Cererile de anunț', 'Până te dezabonezi'],
  ['Participările la giveaway', 'Până la încheierea lui. Rămân numele și Instagramul câștigătorului și contactele celor care au cerut vești'],
  ['Emailurile trimise', '1 an'],
  ['Datele de la ceas', 'Numai ultimele 90 de zile. Când deconectezi ceasul sau îți ștergem contul, ștergem tot'],
  ['Copia de siguranță', 'De regulă, o săptămână, până o înlocuiește cea nouă. Ce ștergem din bază rămâne în ea până atunci'],
];
