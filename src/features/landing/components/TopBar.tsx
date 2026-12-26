import { profilesEnabled } from '../../../shared/lib/memberAccess';
import controls from '../../../shared/ui/PublicControls.module.css';
import { Bara } from '../../../shared/ui/Bara';
import { Button } from '../../../shared/ui/Button';
import styles from './TopBar.module.css';
import { useEditionStrings } from '../../../shared/lib/useEventConfig';
import { useCountdown } from '../../../shared/lib/useCountdown';

type Props = {
  cd: ReturnType<typeof useCountdown>;
  /** Deschide formularul ca overlay. Fără el, CTA-ul navighează la /inscriere. */
  onInscrie?: () => void;
  /** `false` ascunde butonul „Înscrie-te" (fereastra din ziua cursei). */
  showCta?: boolean;
};

/** Antetul sticky: brand, countdown „start în" și acțiuni. */
export const TopBar = ({ cd, onInscrie, showCta = true }: Props) => {
  const { EVENT_META } = useEditionStrings();

  return (
    <Bara className={styles['e3-topbar']} data-css="e3-topbar">
      <span className={styles['e3-topbar-brand']} data-css="e3-topbar-brand">Run <b>+</b> Lift</span>
      <div className={styles['e3-topbar-cd']} data-css={"e3-topbar-cd"}>
        {/* După ora de start countdown-ul ar sta pe patru zerouri, care arată
            a pagină stricată. Îl înlocuim cu starea „se întâmplă acum". */}
        {cd.done ? (
          <span className={styles['e3-topbar-live']} data-css={"e3-topbar-live"}>Live acum</span>
        ) : (
          <>
            <span className={styles.eticheta} data-css="e3-label">Start în</span>
            <div className={styles['e3-topbar-units']} data-css={"e3-topbar-units"} role="timer" aria-label="Timp rămas până la start">
              {[
                { v: cd.zile, l: 'z' },
                { v: cd.ore, l: 'h' },
                { v: cd.minute, l: 'm' },
                { v: cd.secunde, l: 's' },
              ].map((u) => (
                <span key={u.l} className={styles['e3-topbar-unit']} data-css="e3-topbar-unit">
                  {/* Cifra se rostogolește la fiecare schimbare: cheia include
                      valoarea, deci React remontează, iar animația de montare
                      din `.e3-digit` pornește din nou. Unitățile care nu s-au
                      schimbat păstrează aceeași cheie și stau pe loc. */}
                  <span className={styles['e3-digit']} data-css="e3-digit e3-num">
                    <span key={u.v}>{u.v}</span>
                  </span>
                  <span className={styles['e3-topbar-unit-l']} data-css={"e3-topbar-unit-l"}>{u.l}</span>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      <nav className={styles['e3-topbar-nav']} data-css={"e3-topbar-nav"} aria-label="Principal">
        <span className={styles['e3-topbar-meta']} data-css={"e3-topbar-meta"}>{EVENT_META}</span>
        <a href="/despre-noi" className={styles['e3-topbar-link']} data-css="e3-topbar-link">
          Despre noi
        </a>
        {profilesEnabled && <a className={styles['e3-topbar-link']} href="/cont" aria-label="Contul meu">Cont</a>}
        {showCta && (
          <Button
            size="small"
            href="/inscriere"
            onClick={(e) => {
              if (onInscrie) {
                e.preventDefault();
                onInscrie();
              }
            }}
            className={`${controls['e3-shine']} ${styles['e3-topbar-cta']}`} data-css={"e3-btn e3-btn-sm e3-cta e3-shine e3-topbar-cta"}
          >
            Înscrie-te
          </Button>
        )}
      </nav>
    </Bara>
  );
};
