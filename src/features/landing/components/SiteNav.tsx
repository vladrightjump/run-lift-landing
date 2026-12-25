import { useEffect, useRef, useState } from 'react';
import { ListIcon } from '@phosphor-icons/react/List';
import { XIcon } from '@phosphor-icons/react/X';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { intre01, useLaDerulare } from '../lib/miscare';
import { BaraSticla } from '../../../shared/ui/BaraSticla';
import { GiveawayLink } from './GiveawayLink';
import styles from './SiteNav.module.css';

/** Cât s-a parcurs din pagină, pentru linia de sub meniu. */
const turul = (linie: HTMLElement) => {
  const { scrollHeight, clientHeight } = document.documentElement;
  linie.style.setProperty('--tur', intre01(window.scrollY / Math.max(1, scrollHeight - clientHeight)).toFixed(4));
};

/**
 * Meniul. Când derulezi se strânge într-o capsulă, iar o linie arată cât ai parcurs din pagină. Pe ecrane înguste linkurile stau
 * sub butonul „Meniu"; contul rămâne la vedere. Butonul e înaintea linkurilor în DOM, ca Tab să
 * intre direct în meniul deschis.
 */
export function SiteNav({ homepage, programUrl, aboutHref, online }: {
  homepage: PublicHomepage; programUrl: string; aboutHref: string; online: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const tur = useRef<HTMLSpanElement>(null);
  useLaDerulare(tur, turul);
  // Meniul rămâne pe ecran la derulare, deci o atingere în afara lui îl închide.
  useEffect(() => {
    if (!open) return;
    const inAfara = (event: PointerEvent) => { if (!nav.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', inAfara);
    return () => document.removeEventListener('pointerdown', inAfara);
  }, [open]);
  return (
    <BaraSticla className={styles.header}>
      <a className={styles.brand} href="/" aria-label="Run + Lift, acasă">R<b>+</b>L</a>
      <nav ref={nav} className={styles.nav} aria-label="Navigare principală" onKeyDown={event => {
        if (event.key === 'Escape' && open) { setOpen(false); toggle.current?.focus(); }
      }} onBlur={event => {
        // `null` = click în gol sau Safari, care nu focalizează linkul apăsat: închiderea ar anula click-ul.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <button ref={toggle} type="button" className={styles.menuToggle} aria-expanded={open} aria-controls="meniu-principal" onClick={() => setOpen(!open)}>
          {open ? <XIcon aria-hidden="true" /> : <ListIcon aria-hidden="true" />}Meniu
        </button>
        <div className={styles.links} id="meniu-principal" data-open={open || undefined} onClick={() => setOpen(false)}>
          <a href={aboutHref}>Despre noi</a>
          {programUrl && <a href={programUrl}>Program online</a>}
          {homepage.onlineProgram && <a href="/antrenamente-online">Program HYROX</a>}
          {online && <a href="#antrenamente-online">Antrenamente online</a>}
          {homepage.giveawayVisible && <GiveawayLink />}
        </div>
        {profilesEnabled && <a className={styles.account} href="/cont">Contul meu</a>}
      </nav>
      <span ref={tur} className={styles.tur} aria-hidden="true" />
    </BaraSticla>
  );
}
