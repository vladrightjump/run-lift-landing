import { useEffect, type ReactNode } from 'react';
import { Bara } from '../../../shared/ui/Bara';
import { Pagina } from '../../../shared/ui/Pagina';
import { OPERATOR, SERVICII, SITUATII, TERMENE, VERSIUNE } from '../content';
import styles from './ConfidentialitatePage.module.css';

const TITLU = 'Politica de confidențialitate · Run + Lift';
const Email = () => <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;

const Sectiune = ({ id, titlu, children }: { id: string; titlu: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-titlu`} className={styles.sectiune}>
    <h2 id={`${id}-titlu`}>{titlu}</h2>
    {children}
  </section>
);

/** Perechi „ce” și „cum”: pe telefon una sub alta, altfel pe două coloane. */
const Perechi = ({ randuri }: { randuri: string[][] }) => (
  <dl className={styles.perechi}>
    {randuri.map(([nume, text]) => <div key={nume}><dt>{nume}</dt><dd>{text}</dd></div>)}
  </dl>
);

export const ConfidentialitatePage = () => {
  useEffect(() => {
    const inainte = document.title;
    document.title = TITLU;
    // Pagina se încarcă la cerere, deci browserul a căutat ancora înainte să existe secțiunea.
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    return () => { document.title = inainte; };
  }, []);

  return <Pagina className={styles.pagina}>
    <Bara className={styles.antet}><a href="/">Run <b>+</b> Lift</a></Bara>

    <main className={styles.continut}>
      <h1>Politica de confidențialitate</h1>
      <p className={styles.versiune}>În vigoare din <time dateTime={VERSIUNE.iso}>{VERSIUNE.text}</time></p>
      <p className={styles.intro}>Run + Lift folosește datele tale ca să te înscrie la evenimente și antrenamente, să te anunțe și să-ți arate propriul progres. Nu le vindem și nu le folosim pentru reclame.</p>

      <Sectiune id="operator" titlu="Cine răspunde de datele tale">
        <p>Operatorul datelor este <strong>{OPERATOR.nume}</strong>, persoana care răspunde de comunitatea Run + Lift, cu adresa {OPERATOR.adresa}. În textul de mai jos, „noi” înseamnă această persoană și organizatorii care o ajută.</p>
        <p>Pentru orice întrebare despre datele tale scrie-ne la <Email />. Politica acoperă site-ul runlift.md, contul tău de pe site și botul de Telegram Run + Lift.</p>
      </Sectiune>

      <Sectiune id="date" titlu="Ce date păstrăm și de ce">
        <p>Păstrăm doar ce scrii tu, ce răspunzi la antrenamente, ce trimit organizatorii în legătură cu tine și, dacă îți conectezi ceasul, ce citim de la el.</p>
        <ul className={styles.situatii}>
          {SITUATII.map((s) => <li key={s.cand}>
            <h3>{s.cand}</h3>
            <dl>
              <div><dt>Ce date</dt><dd>{s.ce}</dd></div>
              <div><dt>De ce</dt><dd>{s.deCe}</dd></div>
              <div><dt>Temeiul</dt><dd>{s.temei}</dd></div>
            </dl>
          </li>)}
        </ul>
        <p>Câmpurile obligatorii din formulare sunt cele fără de care nu te putem înscrie. Când notezi un antrenament sau îi scrii antrenorului, organizatorii văd răspunsul cu numele tău. Formularul de feedback rămâne fără nume.</p>
        <p>Nu luăm decizii automate care te afectează.</p>
      </Sectiune>

      <Sectiune id="ceas" titlu="Datele de la ceasul tău">
        <p>Conectarea ceasului e în probă și se deschide pe rând. Dacă îți conectezi ceasul COROS sau Suunto, vezi în cont antrenamentele și date despre sănătate. Le citim din contul tău de la marca ceasului, după ce ne dai acces pe pagina ei, și ținem cheia de acces criptată. Le păstrăm numai cu acordul tău explicit, dat separat, înainte de conectare. Contul și antrenamentele merg la fel și fără ceas.</p>
        <ul className={styles.lista}>
          <li><strong>Ce păstrăm din antrenamente:</strong> felul, ora, durata, distanța, pulsul, caloriile, încărcarea, ritmul, cadența, puterea, urcarea și turele.</li>
          <li><strong>Ce păstrăm din restul zilei:</strong> pulsul la fiecare zece minute, somnul cu fazele lui, pulsul în repaus, variația pulsului (HRV), stresul, pașii, caloriile, încărcarea, recuperarea și nivelul de formă, dacă ceasul tău le trimite.</li>
          <li><strong>Ce nu păstrăm:</strong> traseul GPS.</li>
          <li><strong>De ce:</strong> ca să-ți vezi propriile date în timp. Nu punem diagnostice și nu dăm sfaturi medicale.</li>
          <li><strong>Cine le vede:</strong> doar tu. Organizatorii și ceilalți membri nu le văd în site. Cine întreține baza de date are acces tehnic, folosit doar pentru reparații.</li>
          <li><strong>Cum te oprești:</strong> apeși „Deconectează ceasul” în cont. Nu mai primim date noi și le ștergem pe cele păstrate la noi. Datele din aplicația ceasului rămân acolo.</li>
        </ul>
        <p>Nu folosim aceste date pentru reclame, nu le vindem și nu le dăm altcuiva, în afară de serviciile care ne țin site-ul în funcțiune, descrise mai jos.</p>
      </Sectiune>

      <Sectiune id="cine-vede" titlu="Cine mai vede datele tale">
        <ul className={styles.lista}>
          <li><strong>Organizatorii</strong> văd înscrierile, membrii grupului, prezențele, plățile și obiectivele. Nu văd recordurile, obiectivul lunar și notițele din jurnalul online.</li>
          <li><strong>Vizitatorii site-ului</strong> văd în lista evenimentului curent prenumele, inițiala numelui și echipa.</li>
          <li><strong>Membrii grupului</strong> văd prenumele celor care au răspuns „Vin”.</li>
        </ul>
        <p>Folosim și servicii care lucrează pentru noi sau pe care le deschizi din site:</p>
        <Perechi randuri={SERVICII} />
        <p>Unele dintre aceste companii pot prelucra date în afara Spațiului Economic European, inclusiv în Statele Unite. Contractele cu Supabase, care ține baza de date, și cu Resend conțin clauzele contractuale standard ale Comisiei Europene. Pentru oricare alt serviciu, scrie-ne și îți spunem ce garanție se aplică.</p>
        <p>Putem da date autorităților numai când legea ne obligă.</p>
      </Sectiune>

      <Sectiune id="termene" titlu="Cât timp le păstrăm">
        <p>Păstrăm datele numai cât avem nevoie de ele:</p>
        <Perechi randuri={TERMENE} />
      </Sectiune>

      <Sectiune id="drepturi" titlu="Drepturile tale">
        <p>Scrie-ne la <Email /> și îți răspundem în cel mult o lună. Poți cere:</p>
        <ul className={styles.lista}>
          <li>să vezi ce date avem despre tine și să primești o copie;</li>
          <li>să corectăm ce e greșit;</li>
          <li>să ștergem datele, inclusiv contul;</li>
          <li>să limităm folosirea lor sau să te opui folosirii lor;</li>
          <li>să primești datele într-un format pe care îl poți muta în altă parte.</li>
        </ul>
        <p>Acordul dat îl poți retrage oricând, la fel de ușor cum l-ai dat. Ce am făcut până atunci rămâne valabil. Din emailurile noastre te poți dezabona direct din mesaj.</p>
        <p>Dacă nu ești mulțumit de răspuns, poți depune o plângere la Centrul Național pentru Protecția Datelor cu Caracter Personal: str. Serghei Lazo 48, Chișinău, MD-2004, telefon <a href="tel:+37322820801">022 820 801</a>, <a href="mailto:centru@datepersonale.md">centru@datepersonale.md</a>.</p>
      </Sectiune>

      <Sectiune id="varsta" titlu="Vârsta minimă">
        <p>La evenimente te poți înscrie de la 14 ani. Sub 14 ani, acordul pentru date îl dă un părinte sau un reprezentant legal. Dacă afli că un copil ne-a trimis date fără acest acord, scrie-ne și le ștergem.</p>
      </Sectiune>

      <Sectiune id="browser" titlu="Ce rămâne în browserul tău">
        <p>Site-ul ține minte în browser că ești conectat și câteva preferințe. Numărătoarea vizitelor de la Vercel nu folosește cookie-uri. Harta, clipurile, intrarea cu Google și verificarea anti-robot pot folosi propriile cookie-uri, după regulile companiilor lor.</p>
      </Sectiune>

      <Sectiune id="siguranta" titlu="Siguranța">
        <p>Conexiunea la site e criptată, iar în afara listei publice de participanți datele se văd numai după conectare, de cine are dreptul. Dacă o breșă îți pune datele în pericol, anunțăm Centrul în cel mult 72 de ore și te anunțăm și pe tine când riscul e mare.</p>
      </Sectiune>

      <Sectiune id="schimbari" titlu="Schimbări">
        <p>Când schimbăm politica, punem sus data noii versiuni. Pentru o schimbare importantă îți scriem înainte.</p>
      </Sectiune>
    </main>

    <footer className={styles.subsol}><a className={styles.legatura} href="/">Înapoi la pagina principală</a></footer>
  </Pagina>;
};
