import shared5 from '../../../shared/ui/PublicControls.module.css';
import shared4 from '../../../shared/ui/PublicSurface.module.css';
import shared3 from '../../../shared/ui/PublicLayout.module.css';
import shared2 from '../../../shared/ui/PublicMotion.module.css';
import styles from './DespreNoiPage.module.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ABOUT_STORY, initialPageBlocks, isEditorialBlock, type SystemPageBlock } from '../../../shared/content/sitePages';
import { BaraSticla } from '../../../shared/ui/BaraSticla';
import { Button } from '../../../shared/ui/Button';
import { Field, FormError } from '../../../shared/ui/Field';
import { FormResult } from '../../../shared/ui/FormResult';
import { PaginaSticla } from '../../../shared/ui/PaginaSticla';
import { SectionHead } from '../../../shared/ui/SectionHead';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import { CardAntrenament } from '../../antrenament';
import { TrialTraining, usePublicTrialStare } from '../../trial';
import { useLaunchForm } from '../../inscriere';
import { useScrollReveal } from '../../../shared/lib/useScrollReveal';
import { useSpotlight } from '../../../shared/lib/useSpotlight';
import { useMagnetic } from '../../../shared/lib/useMagnetic';
import { Marquee } from '../../../shared/ui/Marquee';
import type { LaunchDraft } from '../../inscriere';
import { INSTAGRAM_URL, INSTAGRAM_HANDLE } from '../../../shared/lib/config';
// Antrenamentele, NU cursa: pagina asta descrie marțea și joia, care nu se mută
// odată cu ediția. Constantele `EVENT_*`/`MAP_*` sunt ale cursei — a le folosi
// aici a trimis oameni la locul greșit.
import { trainingPlace } from '../../../shared/content/format';
import { usePublicHomepage } from '../../../shared/lib/usePublicHomepage';
import { EDITION } from '../../../shared/content/edition';
import { HeroFilm } from '../components/HeroFilm';
import { SectionNav } from '../components/SectionNav';
import { ArrowDownRightIcon } from '@phosphor-icons/react/ArrowDownRight';
import { useTrainingReels } from '../../reels';
import { ReelsRail } from '../../reels';

const VALORI = [
  { titlu: 'Ne încurajăm', text: 'Când mai ai o repetare de făcut, ai lângă tine oameni care te încurajează.' },
  { titlu: 'În ritmul tău', text: 'La alergare îți alegi ritmul. La stații, adaptăm exercițiile și greutățile nivelului tău.' },
  { titlu: 'La prima întâlnire', text: 'Poți veni singur la o probă. Facem încălzirea împreună și ai ocazia să cunoști grupul înainte să decizi dacă revii.' },
];

const ACTIVITATI = [
  { titlu: 'Antrenamente în grup', text: 'În timpul săptămânii ne întâlnim pentru alergare și forță. Membrii anunță în sondajul din Telegram dacă vin la următoarea sesiune.', href: '#program', link: 'Program și hartă' },
  { titlu: 'Antrenamentul săptămânii', text: 'Publicăm pe site sesiunile de pregătire. Poți deschide o săptămână anterioară ca să repeți un antrenament.', href: '/antrenament', link: 'Deschide programul săptămânii' },
  { titlu: 'Un loc la prima probă', text: 'Poți veni la un antrenament ca să cunoști grupul. Ghidul îți arată cum alegi ziua în Telegram și ce poți face dacă ți se schimbă programul.', href: '#prima-vizita', link: 'Cum vii la o probă' },
];

const ETAPE = [
  { nr: '01', titlu: 'Încălzire', text: 'Mobilitate și alergare ușoară: pregătim corpul împreună.' },
  {
    nr: '02',
    titlu: 'Exerciții funcționale',
    text: 'Alternăm alergarea cu exerciții de forță. Într-o stație poți avea de împins, de tras sau de cărat o greutate.',
  },
  { nr: '03', titlu: 'Stretching', text: 'Revenire, întindere și un moment să ne cunoaștem mai bine.' },
];

/**
 * Programul. Locul vine din setările botului (vezi `trainingPlace`), deci nu mai
 * are voie să promită „în parc": antrenamentele se pot muta într-o sală. Cât
 * locul nu e încă știut, rândul „Unde" lipsește în loc să arate unul vechi.
 */
const orar = (unde: string | null) => [
  { k: 'Când', v: EDITION.training.days, accent: false },
  ...(unde ? [{ k: 'Unde', v: unde, accent: false }] : []),
  { k: 'Ora', v: EDITION.training.time, accent: true },
];

/**
 * Banda de sub hero. Zilele și ora sunt constante de build; locul vine din
 * setările botului.
 */
const marquee = (unde: string | null) => [
  'Alergare',
  'Forță',
  EDITION.training.days,
  EDITION.training.time,
  ...(unde ? [unde] : []),
];

const DEFAULT_BLOCKS = initialPageBlocks('about');
const SECTION_NAV: Partial<Record<SystemPageBlock['kind'], readonly [string, string]>> = {
  'about-story': ['poveste', ABOUT_STORY.title],
  'about-values': ['comunitate', 'Comunitatea'],
  'about-session': ['antrenament', 'Antrenamentul'],
  'about-visit': ['prima-vizita', 'Prima vizită'],
  'about-schedule': ['program', 'Program și hartă'],
  'about-news': ['informatii', 'Noutăți'],
};

export const DespreNoi = () => {
  const { draft, setField: setFieldBase, errors, state, submit, hpProps } = useLaunchForm('despre-noi');
  const [eroare, setEroare] = useState('');
  const reels = useTrainingReels();
  const proba = usePublicTrialStare();
  // Locul apare abia după răspunsul serverului (cel mult 2 s): după o mutare,
  // nimeni nu trebuie să vadă, nici o clipă, locul vechi din cod. Dacă serverul
  // nu răspunde, rămâne locul din cod.
  const setari = usePublicHomepage();
  const loc = setari.gata ? trainingPlace(setari.trainingLocation) : null;
  const initialHash = useRef(window.location.hash);
  const blocks = setari.pages?.about ?? DEFAULT_BLOCKS;
  const nav = useMemo(() => blocks.flatMap(block => {
    if (!block.visible || isEditorialBlock(block)) return [];
    const section = SECTION_NAV[block.kind];
    if (!section) return [];
    const label = block.kind === 'about-story' ? block.title?.trim() || section[1] : section[1];
    return [[section[0], label] as const];
  }), [blocks]);
  const hasSection = (id: string) => nav.some(([anchor]) => anchor === id);
  const numbered = blocks.filter(block => block.visible && !isEditorialBlock(block) &&
    (Boolean(SECTION_NAV[block.kind]) || (block.kind === 'reels' && reels.length > 0)));
  const nr = (kind: SystemPageBlock['kind']) => String(numbered.findIndex(block => block.kind === kind) + 1).padStart(2, '0');
  const [emailTrimis, setEmailTrimis] = useState('');

  useLayoutEffect(() => {
    if (!setari.gata || !initialHash.current) return;
    const hash = initialHash.current;
    initialHash.current = '';
    if (window.location.hash === hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
    }
  }, [setari.gata]);

  // Același strat de mișcare ca pe landing — pagina asta rămăsese cu un hero
  // animat și nimic sub el, deci se citea ca alt site.
  useScrollReveal(setari.gata);
  useSpotlight();
  useMagnetic();

  // La editarea unui câmp ștergem și eroarea inline (pe lângă marcajul de câmp).
  const setField = (name: keyof LaunchDraft, value: string) => {
    setFieldBase(name, value);
    setEroare('');
  };

  const handleSubmit = async () => {
    const outcome = await submit();
    switch (outcome.kind) {
      case 'success':
        setEmailTrimis(outcome.email);
        break;
      case 'invalid':
      case 'offline':
      case 'error':
        setEroare(outcome.message);
        break;
      // 'busy' → fără feedback
    }
  };

  const renderSystem = (block: SystemPageBlock) => {
    switch (block.kind) {
      case 'about-story': return (
        <section id="poveste" className={styles['dn-section']} data-css={"dn-section"}>
          <div className={styles['dn-container']} data-css={"dn-container"}>
            <SectionHead num={nr(block.kind)} hook="dn-section">{block.title?.trim() || ABOUT_STORY.title}</SectionHead>
            <div className={styles['dn-story']} data-css={"dn-story"}>
              <div className={styles.poveste}>
                {(block.body?.trim() || ABOUT_STORY.body).split(/\n{2,}/).map((text, index) => (
                  <p key={index} className={styles['dn-story-text']} data-css={"dn-story-text"}>
                    {text}
                  </p>
                ))}
              </div>
              <div className={styles['dn-values']} data-css={"dn-values"}>
                {VALORI.map((v) => (
                  <div key={v.titlu} className={`${shared4['e3-card']} ${shared4['e3-spot']} ${styles['dn-value-card']}`} data-css={"dn-value-card e3-spot"} data-reveal>
                    <div className={styles['dn-value-title']} data-css={"dn-value-title"}>{v.titlu}</div>
                    <p>{v.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      );
      case 'about-values': return (
        <section id="comunitate" className={styles['dn-section']} data-css={"dn-section"}>
          <div className={styles['dn-container']} data-css={"dn-container"}>
            <SectionHead num={nr(block.kind)} hook="dn-section">Comunitatea</SectionHead>
            <ul className={styles.activitati}>
              {ACTIVITATI.filter(item => !item.href.startsWith('#') || hasSection(item.href.slice(1))).map((activitate) => (
                <li key={activitate.href}>
                  <h3>{activitate.titlu}</h3>
                  <p>{activitate.text}</p>
                  <a className={styles.legatura} href={activitate.href}>{activitate.link} →</a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      );
      case 'about-session': return (
        <section id="antrenament" className={styles['dn-section']} data-css={"dn-section"}>
          <div className={styles['dn-container']} data-css={"dn-container"}>
            <SectionHead num={nr(block.kind)} hook="dn-section">Cum arată un antrenament</SectionHead>
            <div className={styles.etape}>
              {ETAPE.map((e) => (
                <div key={e.nr} className={`${shared4['e3-card']} ${shared4['e3-spot']} ${styles['dn-step']}`} data-css={"dn-step e3-spot"} data-reveal>
                  <span className={styles['dn-step-nr']} data-css={"dn-step-nr"}>{e.nr}</span>
                  <div className={styles['dn-step-titlu']} data-css={"dn-step-titlu"}>{e.titlu}</div>
                  <p>{e.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      );
      case 'reels': return (
        <ReelsRail
          reels={reels}
          num={nr(block.kind)}
          headline="Cum arată la noi"
          body="Antrenamentele, filmate pe teren. Dacă vrei să vezi cum e înainte să vii, aici e."
        />
      );
      case 'about-visit': return (
        <section id="prima-vizita" className={styles['dn-section']} data-css="dn-section">
          <div className={styles['dn-container']}>
            <SectionHead num={nr(block.kind)} hook="dn-section">Prima vizită</SectionHead>
            <div className={styles.intrebari}>
              <details open className={styles.intrebare}>
                <summary>Cum rezerv o probă?</summary>
                <p>Când înscrierile sunt deschise, apasă „Aleg ziua în Telegram”. În conversația privată cu botul apeși Start, citești condițiile, îți scrii numele și alegi o sesiune. Confirmarea și mesajul de reamintire vin în aceeași conversație.</p>
              </details>
              <details className={styles.intrebare}>
                <summary>Ce fac dacă mi se schimbă programul?</summary>
                <p>Revino la confirmarea din Telegram. De acolo poți anula rezervarea și alege o altă zi disponibilă.</p>
              </details>
              <details className={styles.intrebare}>
                <summary>Cum intru în grup după probă?</summary>
                <p>După ce organizatorul confirmă că ai participat, botul te întreabă dacă vrei să continui. Dacă alegi „Da, vreau să continui”, botul verifică cererea și îți trimite invitația în grupul de antrenament.</p>
              </details>
            </div>
            {proba.config
              ? <TrialTraining config={proba.config} embedded />
              : proba.gata && <p className={styles.disponibilitate}>Programul probelor nu este disponibil momentan. {hasSection('informatii') && <a href="#informatii">Ține-mă la curent</a>}</p>}
          </div>
        </section>
      );
      case 'about-schedule': return (
        <section id="program" className={styles['dn-section']} data-css={"dn-section"}>
          <div className={styles['dn-container']} data-css={"dn-container"}>
            <SectionHead num={nr(block.kind)} hook="dn-section">Unde ne antrenăm</SectionHead>
            <div className={styles.loc}>
              <div>
                <div data-reveal className={styles.orar}>
                  {orar(loc?.where ?? null).map((row) => (
                    <div
                      key={row.k}
                      className={styles['dn-orar-row']} data-css="dn-orar-row"
                    >
                      <span className={styles.orarEticheta}>
                        {row.k}
                      </span>
                      <span className={row.accent ? `${styles.orarValoare} ${styles['dn-accent']}` : styles.orarValoare}>
                        {row.v}
                      </span>
                    </div>
                  ))}
                </div>
                {loc && (
                  <Button
                    size="small"
                    variant="secondary"
                    href={loc.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${shared5['e3-shine']} ${shared5['e3-mag']} ${styles.directii}`} data-css="e3-cta e3-shine e3-mag"
                  >
                    Deschide în Google Maps →
                  </Button>
                )}
              </div>
              {/* `position: relative` ancorează butonul de direcții peste hartă. */}
              <div data-reveal className={styles.harta}>
                {/* Cutia își păstrează mărimea; harta intră când locul e știut. */}
                {loc && (
                  <>
                    <iframe
                      title={`${loc.where}: hartă`}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      allowFullScreen
                      src={loc.embedSrc}
                      className={styles.hartaCadru}
                    />
                    <Button
                      size="small"
                      className={styles['dn-map-link']} data-css={"dn-map-link"}
                      href={loc.directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Direcții ↗
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      );
      case 'about-news': return (
        <section className={styles['dn-section']} data-css={"dn-section dn-section-form"} id="informatii">
          <div className={styles['dn-form-grid']} data-css={"dn-form-grid"}>
            <div>
              <SectionHead num={nr(block.kind)} hook="dn-section">Vrei mai multe informații?</SectionHead>
              <p className={styles['dn-form-intro']} data-css={"dn-form-intro"} data-reveal>
                Lasă-ne datele tale și îți scriem când organizăm următorul antrenament deschis.
              </p>
            </div>

            {state === 'success' ? (
              <FormResult title="Te-am notat!" titleLevel="h3" data-css="dn-success">
                <p>
                  Ți-am trimis un email pe <strong>{emailTrimis}</strong>. Apasă pe linkul din el ca
                  să confirmi înscrierea. Ne vedem la antrenament!
                </p>
              </FormResult>
            ) : (
              <form
                className={styles['dn-form']} data-css={"dn-form"}
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmit();
                }}
              >
                {/* Capcană anti-bot — invizibilă; verificată pe server. */}
                <input type="text" {...hpProps} />
                <div className={styles['dn-form-row']} data-css={"dn-form-row"}>
                  <Field
                    label="Nume"
                    type="text"
                    placeholder="Nume"
                    autoComplete="family-name"
                    value={draft.nume}
                    onChange={(e) => setField('nume', e.target.value)}
                    invalid={errors.nume}
                    data-css={`dn-field${errors.nume ? ' invalid' : ''}`}
                  />
                  <Field
                    label="Prenume"
                    type="text"
                    placeholder="Prenume"
                    autoComplete="given-name"
                    value={draft.prenume}
                    onChange={(e) => setField('prenume', e.target.value)}
                    invalid={errors.prenume}
                    data-css={`dn-field${errors.prenume ? ' invalid' : ''}`}
                  />
                </div>
                <Field
                  label="Email"
                  type="email"
                  placeholder="email@exemplu.md"
                  autoComplete="email"
                  value={draft.email}
                  onChange={(e) => setField('email', e.target.value)}
                  invalid={errors.email}
                  data-css={`dn-field${errors.email ? ' invalid' : ''}`}
                />
                <Field
                  label="Telefon"
                  type="tel"
                  placeholder="069 123 456"
                  autoComplete="tel"
                  value={draft.telefon}
                  onChange={(e) => setField('telefon', e.target.value)}
                  invalid={errors.telefon}
                  data-css={`dn-field${errors.telefon ? ' invalid' : ''}`}
                />

                {eroare && <FormError data-css="dn-error">{eroare}</FormError>}

                <Button type="submit" fullWidth className={shared5['e3-shine']} data-css="dn-submit e3-shine" disabled={state === 'loading'}>
                  {state === 'loading' ? 'Se trimite…' : 'Ține-mă la curent'}
                </Button>
              </form>
            )}
          </div>
        </section>
      );
      case 'training-card': return <CardAntrenament label="Programul grupului" />;
      default: return null;
    }
  };

  return (
    <PaginaSticla lunga className={styles['dn-root']} data-css="dn-root">
      {/* Firul de progres al paginii, ca pe landing. Decorativ — dublează bara
          nativă de scroll, în culoarea brandului. */}
      <div className={shared2['e3-progress']} data-css={"e3-progress"} aria-hidden="true" />
      <BaraSticla className={styles['dn-topbar']} data-css="dn-topbar">
        <a className={styles['dn-logo']} data-css={"dn-logo"} href="/">
          Run <span className={styles['dn-accent']} data-css={"dn-accent"}>+</span> Lift
        </a>
        {setari.gata && nav.length > 0 && <SectionNav sections={nav} />}
        {setari.gata && hasSection('prima-vizita') && <a className={styles['dn-topbar-cta']} data-css="dn-topbar-cta" href="#prima-vizita">
          Vin prima dată <ArrowDownRightIcon size={18} weight="bold" aria-hidden="true" />
        </a>}
      </BaraSticla>

      <main>
      <section className={styles['dn-hero']} data-css={"dn-hero"}>
        <HeroFilm />
        <div className={styles['dn-hero-fade']} data-css={"dn-hero-fade"} aria-hidden="true" />
        <div aria-hidden="true" className={styles.cortina} />
        {/* `e3-hero-copy` retrage textul la ieșirea din ecran. */}
        <div className={styles['dn-hero-inner'] + ' ' + shared3['e3-hero-copy']} data-css={"dn-hero-inner e3-hero-copy"}>
          <p className={styles['dn-kicker']} data-css={"dn-kicker"}>Cine suntem</p>
          <h1 className={styles['dn-hero-title']} data-css={"dn-hero-title"}>
            {/* Cuvintele cresc din linia de bază prin mască, ca pe landing. */}
            <span className={shared2['e3-word'] + ' ' + styles.cuvant1} data-css={"e3-word"} >
              Comunitatea
            </span>
            <br />
            <span className={shared2['e3-word'] + ' ' + styles['dn-accent'] + ' ' + styles.cuvant2} data-css={"e3-word dn-accent"} >
              Run + Lift
            </span>
          </h1>
          <p className={styles['dn-hero-sub']} data-css={"dn-hero-sub"}>
            Facem antrenamente de grup în Chișinău. Alergăm împreună, apoi lucrăm la forță. Poți începe cu o sesiune de probă.
          </p>
          <a href={hasSection('program') ? '#program' : '/antrenament'} className={styles.programLink}>Vezi programul <ArrowDownRightIcon size={20} aria-hidden="true" /></a>
        </div>
      </section>

      <div className={styles.banda}><Marquee items={marquee(loc?.where ?? null)} /></div>

      {setari.gata && <PublishedPageBlocks blocks={blocks} renderSystem={renderSystem} />}

      </main>

      <footer className={styles['dn-footer']} data-css={"dn-footer"}>
        <span className={styles['dn-footer-brand']} data-css={"dn-footer-brand"}>
          Run <span className={styles['dn-accent']} data-css={"dn-accent"}>+</span> Lift
        </span>
        <a
          className={styles['dn-footer-link']} data-css={"dn-footer-link"}
          href={INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Instagram {INSTAGRAM_HANDLE}
        </a>
        <a className={styles['dn-footer-link']} data-css={"dn-footer-link"} href="/antrenament">
          Antrenamentul săptămânii →
        </a>
        <a className={styles['dn-footer-link']} data-css={"dn-footer-link"} href="/confidentialitate">
          Confidențialitate
        </a>
      </footer>
    </PaginaSticla>
  );
};
