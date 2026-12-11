import cadruStyles from '../../../shared/ui/CadruScurt.module.css';
import { useState } from 'react';
import { initialPageBlocks, type SystemPageBlock } from '../../../shared/content/sitePages';
import { usePublicHomepage } from '../../../shared/lib/usePublicHomepage';
import { GroupPageLinks } from '../../../shared/ui/GroupPageLinks';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import { TrialTraining, usePublicTrial } from '../../trial';
import { INSTAGRAM_URL, INSTAGRAM_HANDLE } from '../../../shared/lib/config';
import type { WeeklyWorkout } from '../data/api';
import { CardSaptamana } from '../components/CardSaptamana';
import { CadruScurt, TitluScurt } from '../../../shared/ui/CadruScurt';
import { useProgramAntrenament } from '../data/queries';
import styles from '../styles/AntrenamentPage.module.css';

/**
 * „Antrenamentul săptămânii" — pagina care există ca să ai ce link trimite.
 *
 * Antrenamentul se publica în story pe Instagram și în grupul de Telegram.
 * Amândouă sunt închise sau trecătoare: story-ul moare în 24 de ore, grupul
 * ajunge doar la cine e deja înăuntru. Când cineva întreabă „ce antrenament e
 * săptămâna asta?", nu exista nimic de trimis. Pagina asta e răspunsul, la un
 * URL care nu se schimbă de la o săptămână la alta.
 *
 * De la 20 septembrie 2026 e și un PROGRAM, nu doar săptămâna curentă. Cine
 * abia se apucă de alergat n-avea de unde porni: antrenamentul săptămânii 9
 * nu-i folosește dacă n-a făcut 1–8. Cardul rămâne al săptămânii curente —
 * linkul trimis în story duce tot la el — iar programul stă într-un selector
 * sub el.
 *
 * Nu primește contextul ediției: nimic de pe ea nu derivă din ediție, iar un
 * provider pus peste tot ar fi însemnat un fetch fără consumator. De asta
 * `app/router.tsx` o trece pe lângă `EventConfigProvider`.
 */

/**
 * Săptămâna cerută prin fragment (`/antrenament#s1`), dacă e una reală.
 *
 * Fragmentul există ca să poți trimite pe cineva direct la Săptămâna 1 — exact
 * omul pentru care programul are rost. Unul care nu corespunde nimănui e
 * ignorat, nu tratat ca eroare: mutările și ștergerile renumerotează, deci un
 * `#s5` trimis luna trecută poate să nu mai însemne nimic, iar un link vechi
 * n-are voie să aterizeze pe un ecran stricat.
 */
const dinFragment = (hash: string, program: WeeklyWorkout[]): number | null => {
  const potrivire = /^#s(\d+)$/.exec(hash);
  if (!potrivire) return null;
  const numar = Number(potrivire[1]);
  return program.some((s) => s.numar === numar) ? numar : null;
};

/** Săptămâna curentă: cea mai mare dintre cele vizibile. Derivată, nu marcată. */
const curenta = (program: WeeklyWorkout[]): number =>
  program.reduce((max, s) => (s.numar > max ? s.numar : max), program[0].numar);

const DEFAULT_BLOCKS = initialPageBlocks('training');

function FirstVisit() {
  const trial = usePublicTrial();
  return trial ? <TrialTraining config={trial} /> : <a href="/despre-noi">Află cum vii prima dată</a>;
}

export const AntrenamentPage = () => {
  const homepage = usePublicHomepage();
  const blocks = homepage.pages?.training ?? DEFAULT_BLOCKS;
  const { data: program, isError: cerereEsuata } = useProgramAntrenament();
  // Eroarea contează doar cât timp n-avem program: un refresh picat n-are voie
  // să înlocuiască o săptămână deja afișată cu banda de eroare.
  const isError = cerereEsuata && program === undefined;
  // Fragmentul cu care a venit vizitatorul. După o alegere, fragmentul e al
  // nostru (`replaceState` de mai jos), deci nu se mai citește.
  const [fragment] = useState(() => window.location.hash);
  const [alesManual, setAlesManual] = useState<number | null>(null);

  const areProgram = !isError && program !== undefined && program.length > 0;
  const ales = areProgram ? (alesManual ?? dinFragment(fragment, program) ?? curenta(program)) : null;

  const alege = (numar: number) => {
    setAlesManual(numar);
    /**
     * `replaceState`, nu `pushState`: butonul „înapoi" trebuie să ducă înapoi
     * de unde a venit vizitatorul, nu să-l plimbe prin săptămânile pe care
     * le-a răsfoit.
     */
    window.history.replaceState(null, '', `#s${numar}`);
  };

  const saptamana = areProgram ? (program.find((s) => s.numar === ales) ?? null) : null;

  const hasWorkout = blocks.some(block => block.kind === 'workout' && block.visible);
  const requestedWeek = areProgram ? dinFragment(fragment, program) : null;
  const loading = <p className={cadruStyles['cs-sub']} data-css="cs-sub" role="status">Se încarcă…</p>;
  const workout = (
    <>
      {!isError && program === undefined && loading}

      {saptamana && <CardSaptamana numar={saptamana.numar} titlu={saptamana.titlu} corp={saptamana.corp} />}

      {/*
        Oprit, inexistent, sau doar versiuni vechi — pentru vizitator e
        aceeași situație, iar pagina răspunde în loc să dea 404: linkul
        trimis săptămâna trecută trebuie să rămână bun.
      */}
      {!isError && program?.length === 0 && (
        <p className={cadruStyles['cs-sub']} data-css="cs-sub">
          Nu e publicat niciun antrenament acum. Revino peste câteva zile sau vezi ce mai
          facem pe{' '}
          <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
            {INSTAGRAM_HANDLE}
          </a>
          .
        </p>
      )}

      {isError && (
        <p className={cadruStyles['cs-sub']} data-css="cs-sub" role="alert">
          Nu am putut încărca antrenamentul. Reîncarcă pagina în câteva momente.
        </p>
      )}
    </>
  );

  const renderSystem = (block: SystemPageBlock) => {
    switch (block.kind) {
      case 'workout': return workout;
      case 'workout-program': return <>
        {areProgram && (!hasWorkout || program.length > 1) && (
          <div className={styles.selector}>
            <label className={styles.selectorEticheta} htmlFor="an-saptamana">
              Vrei să începi de la capăt? Alege o săptămână.
            </label>
            <select id="an-saptamana" className={styles.selectorCamp}
              value={hasWorkout ? ales ?? '' : alesManual ?? requestedWeek ?? ''}
              onChange={event => alege(Number(event.target.value))}>
              {!hasWorkout && <option disabled value="">Alege o săptămână</option>}
              {program.map(s => (
                <option key={s.numar} value={s.numar}>
                  Săptămâna {s.numar}{s.titlu ? `: ${s.titlu}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
        {!hasWorkout && (!areProgram || alesManual !== null || requestedWeek !== null) && workout}
      </>;
      case 'trial': return <FirstVisit />;
      case 'group-links': return <GroupPageLinks />;
      default: return null;
    }
  };

  return (
    <CadruScurt meta="Run + Lift" subsol={false}>
      <TitluScurt>Antrenamentul săptămânii</TitluScurt>
      {homepage.onlineProgram && <p><a href="/antrenamente-online">Deschide programul HYROX</a></p>}
      {homepage.gata ? <PublishedPageBlocks blocks={blocks} renderSystem={renderSystem} /> : loading}
    </CadruScurt>
  );
};
