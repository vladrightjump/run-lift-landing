import shared3 from '../../../shared/ui/PublicControls.module.css';
import styles from './registrationStates.module.css';
import { useEffect, useEffectEvent, useRef, type CSSProperties, type ReactNode } from 'react';
import { INSTAGRAM_URL } from '../../../shared/lib/config';
import { downloadEventIcs, shareSignup } from '../../../shared/lib/calendar';
import type { EventConfig } from '../../../shared/content/eventConfig';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Checkbox } from '../../../shared/ui/Field';
import { useCampNecontrolat } from '../hooks/useCampNecontrolat';
import type { Refuz } from '../hooks/useRegistration';
import { TEXT_FARA_LEGATURA } from '../lib/antiBot';

/**
 * Bucățile pe care le randează AMÂNDOUĂ suprafețele de înscriere: secțiunea 03
 * de pe landing (`RegistrationSection`) și formularul de sine stătător
 * (`RegistrationForm`, folosit de pagina `/inscriere` și de overlay).
 *
 * Aici stau bifa de acord, panoul fiecărei stări și textele. Ce ține
 * de CADRUL fiecărei
 * suprafețe — grila secțiunii, rezumatul „Pe scurt", numărătoarea inversă spre
 * pagina evenimentului — a rămas la ea acasă.
 *
 * Deliberat NU e o singură componentă cu cinci prop-uri booleene care să
 * randeze ambele suprafețe: cele două chiar diferă (vezi `TITLU_SUCCES`), iar
 * un asemenea comutator ar fi schimbat duplicarea pe ceva mai greu de citit.
 */

/* ---------- Texte pe care le spun ambele suprafețe, identic ---------- */

export const TEXT_INCARCARE = 'Se trimite înscrierea…';
const TEXT_EROARE_TITLU = 'Ceva n-a mers';
export const TEXT_SUCCES_ASTEPTARE =
  'Toate locurile sunt ocupate momentan. Te contactăm pe email sau telefon imediat ce se eliberează un loc, în ordinea înscrierii.';
const TEXT_ACORD =
  'Confirm că sunt apt din punct de vedere medical pentru efort fizic intens și accept regulamentul evenimentului. *';
const TEXT_ACORD_EROARE = 'Trebuie să accepți regulamentul ca să te poți înscrie.';
const TEXT_CONTACT = 'Contactează organizatorii';

/** Titlul și motivul ecranului „închis", per cauză. */
export const textInchis = (
  motiv: 'ended' | 'reg' | 'full'
): { titlu: string; mesaj: string } => {
  if (motiv === 'ended') {
    return {
      titlu: 'Evenimentul a avut loc',
      mesaj: 'Ne vedem la ediția următoare. Urmărește-ne pentru anunțuri.',
    };
  }
  if (motiv === 'reg') {
    return {
      titlu: 'Înscrierile s-au închis',
      mesaj:
        'Perioada de înscriere s-a încheiat. Scrie-ne pe Instagram: dacă se eliberează un loc, te anunțăm.',
    };
  }
  return {
    titlu: 'Locurile sunt pline',
    mesaj:
      'Toate locurile și lista de așteptare sunt ocupate. Scrie-ne pe Instagram dacă apare o disponibilitate.',
  };
};

/* ---------- Acordul și trimiterea ---------- */

export const BifaAcord = ({ eroare = false, bifat, onChange }: { eroare?: boolean; bifat: boolean; onChange: (bifat: boolean) => void }) => {
  const ref = useCampNecontrolat('checked', bifat);
  return (
    <Checkbox ref={ref} name="acord" className={styles.acord} error={eroare ? TEXT_ACORD_EROARE : undefined} defaultChecked={bifat} onChange={(e) => onChange(e.target.checked)}>
      {TEXT_ACORD}
    </Checkbox>
  );
};

/** Butonul de trimitere; textul se schimbă când înscrierea intră pe listă. */
export const ButonTrimite = ({ peListaDeAsteptare }: { peListaDeAsteptare: boolean }) => (
  <Button type="submit" size="large" className={shared3['e3-shine'] + ' ' + styles.trimite} data-css="e3-submit e3-shine">
    {peListaDeAsteptare ? 'Intră pe lista de așteptare' : 'Trimite înscrierea'}
  </Button>
);

/* ---------- Ilustrațiile de stare ---------- */

/**
 * Cât timp înscrierea e pe drum: o bară care se umple și se golește, nu un
 * cerc care se învârte.
 */
const BaraIncarcare = () => <div className={styles['bara-incarcare']} data-css={"e3-progress-bar"} aria-hidden="true" />;

/** Bifa de succes: cercul care pulsează o dată, apoi linia care se desenează. */
const BifaSucces = () => (
  <div className={styles.bifa}>
    <div className={styles['bifa-inel']} />
    <div className={styles['bifa-fundal']}>
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none">
        <path
          d="M10 23 L19 32 L34 13"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={styles['bifa-linie']}
        />
      </svg>
    </div>
  </div>
);

/** Cercul roșu cu „✕", pentru starea de eroare. */
const IconEroare = () => <div className={styles['semn-eroare']}><span>✕</span></div>;

/* ---------- Panoul care ia locul formularului ---------- */

type Stare = 'inchis' | 'asteapta' | 'reusit' | 'esuat';

const PANOU: Record<Stare, { clasa?: string; css: string; semn?: ReactNode }> = {
  inchis: { css: '' },
  asteapta: { clasa: styles.asteapta, css: ' e3-reg-panel-loading', semn: <BaraIncarcare /> },
  reusit: { css: ' e3-reg-panel-ok', semn: <BifaSucces /> },
  esuat: { clasa: styles.esuat, css: ' e3-reg-panel-err', semn: <IconEroare /> },
};

/** Semnul, titlul și explicația unei stări; acțiunile ei vin ca `children`. */
export const PanouStare = ({ stare, titlu, mesaj, compact = false, inVedere = false, onAdus, children }: {
  stare: Stare;
  titlu: ReactNode;
  mesaj?: ReactNode;
  /** Mai strâns, pe pagina `/inscriere` și în fereastra ei. */
  compact?: boolean;
  /** Răspunsul la o apăsare, în formularul care a trimis; celălalt nu mișcă pagina. */
  inVedere?: boolean;
  /** Anunță că a fost adus, ca o apariție de mai târziu să nu mai mute pagina. */
  onAdus?: () => void;
  children?: ReactNode;
}) => {
  const { clasa, css, semn } = PANOU[stare];
  const panou = useRef<HTMLDivElement>(null);
  const adus = useEffectEvent(() => onAdus?.());
  // Formularul era mai înalt decât panoul: de unde s-a apăsat, motivul poate rămâne deasupra ecranului.
  useEffect(() => {
    if (!inVedere) return;
    panou.current?.scrollIntoView?.({ block: 'center' });
    adus();
  }, [inVedere]);
  return (
    <Card
      ref={panou}
      highlighted={stare === 'reusit'}
      className={[styles.panou, compact && styles.compact, clasa].filter(Boolean).join(' ')}
      data-css={`e3-reg-panel${compact ? ' e3-reg-panel-compact' : ''}${css}`}
    >
      {semn}
      <div className={styles.titlu} data-css={`e3-reg-panel-title${stare === 'asteapta' ? ' e3-reg-panel-wait' : ''}`}>{titlu}</div>
      {mesaj && <p className={styles.mesaj} data-css="e3-reg-panel-msg">{mesaj}</p>}
      {children}
    </Card>
  );
};

/* ---------- Acțiunile de după succes ---------- */

/**
 * Calendarul și distribuirea. Nu apar pe lista de așteptare: n-ai ce pune în
 * calendar până nu se eliberează un loc.
 */
export const ActiuniSucces = ({ config }: { config: EventConfig }) => (
  <div className={styles.actiuni}>
    <Button size="small" onClick={() => downloadEventIcs(config)}>Adaugă în calendar</Button>
    <Button size="small" onClick={() => void shareSignup(config)}>Distribuie</Button>
  </div>
);

/** „Înscrie altă persoană" — readuce formularul gol. */
export const ButonReset = ({ peListaDeAsteptare, onClick, className }: {
  peListaDeAsteptare: boolean;
  onClick: () => void;
  className?: string;
}) => (
  <Button variant="ghost" className={className} data-css="e3-ghost" onClick={onClick}>
    {peListaDeAsteptare ? 'Adaugă altă persoană' : 'Înscrie altă persoană'}
  </Button>
);

/** Linkul spre Instagram de pe ecranul „închis". */
export const LinkContact = ({ size, className }: { size?: 'small'; className?: string }) => (
  <Button href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" size={size} className={className} data-css="e3-cta">
    {TEXT_CONTACT}
  </Button>
);

/**
 * Panoul unei trimiteri nereușite; butonul curăță erorile și readuce formularul.
 * Un refuz spune motivul lui pe ecranul care rămâne, nu doar în toast, și nu cere
 * aceeași trimitere dacă ar fi refuzată la fel.
 */
export const PanouEsec = ({ refuz, onRevino, inVedere, onAdus, compact, className }: {
  refuz?: Refuz;
  onRevino: () => void;
  inVedere: boolean;
  onAdus: () => void;
  compact?: boolean;
  className?: string;
}) => (
  <PanouStare stare="esuat" inVedere={inVedere} onAdus={onAdus} compact={compact} titlu={TEXT_EROARE_TITLU} mesaj={refuz?.mesaj ?? TEXT_FARA_LEGATURA}>
    {refuz?.fel === 'inchis' ? (
      <LinkContact size="small" className={className} />
    ) : (
      <Button size="small" className={className} data-css="e3-retry" onClick={onRevino}>
        {refuz?.fel === 'email' ? 'Schimbă emailul' : 'Încearcă din nou'}
      </Button>
    )}
  </PanouStare>
);

/** Bara de segmente care arată cât s-a ocupat din ediție. */
export const BaraLocuri = ({ total, ocupate, animat }: {
  total: number;
  ocupate: number;
  /** Pe landing segmentele se umplu în lanț; în formular apar dintr-o dată. */
  animat: boolean;
}) => (
  <div className={styles.locuri} aria-hidden="true">
    {Array.from({ length: total }, (_, i) => {
      const ocupat = i < ocupate;
      // Doar segmentele ocupate se umplu în lanț; cele goale sunt fundal, n-au ce
      // anunța. `--i` dă decalajul din CSS.
      const inLant = ocupat && animat;
      return (
        <div
          key={i}
          className={[styles.loc, ocupat && styles.ocupat, inLant && styles['in-lant']].filter(Boolean).join(' ')}
          data-css={inLant ? 'e3-slot-fill' : undefined}
          style={inLant ? ({ '--i': i } as CSSProperties) : undefined}
        />
      );
    })}
  </div>
);

/** Cutia cu locurile rămase: eticheta, contorul, bara și explicația de sub ea. */
export const CutieLocuri = ({ contor, children, dataCss }: { contor: ReactNode; children: ReactNode; dataCss?: string }) => (
  <div className={styles['cutie-locuri']} data-css={dataCss}>
    <div className={styles['antet-locuri']}>
      <span className={styles['eticheta-locuri']}>Locuri rămase</span>
      {contor}
    </div>
    {children}
  </div>
);
