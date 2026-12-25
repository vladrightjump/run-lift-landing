import type { CSSProperties } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { CONTACT_EMAIL, INSTAGRAM_HANDLE, INSTAGRAM_URL } from '../../../shared/lib/config';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { useNow } from '../../../shared/lib/useNow';
import { Button } from '../../../shared/ui/Button';
import { usePublicTrialStare } from '../../trial';
import { useAparut } from '../lib/miscare';
import { linkRezervare, sesiuneaUrmatoare } from '../lib/rezervare';
import styles from './TrackFooter.module.css';

/** Subsolul homepage-ului: culoarele pistei, câte unul de link, iar în interior următoarea întâlnire. */
export function TrackFooter({ programUrl, schedule, trainingLocation }: { programUrl: string; schedule: string; trainingLocation: string | null }) {
  const acum = useNow(30_000);
  const { loc: subsol, aparut } = useAparut<HTMLElement>();
  const { config } = usePublicTrialStare();
  const loc = sesiuneaUrmatoare(config, acum)?.location || trainingLocation, rezervare = linkRezervare(config, acum);
  const culoare = [
    { href: '/despre-noi', nume: 'Despre noi', text: 'Cine suntem și cum a început' },
    programUrl && { href: programUrl, nume: 'Program online', text: 'Antrenamente pe săptămâni' },
    profilesEnabled && { href: '/cont', nume: 'Contul meu', text: 'Progresul și înscrierile tale' },
    { href: INSTAGRAM_URL, nume: 'Instagram', text: INSTAGRAM_HANDLE },
  ].filter((c) => !!c);

  return <footer ref={subsol} className={styles.footer} data-aparut={aparut}>
    <div className={styles.pista} style={{ '--cate': culoare.length } as CSSProperties}>
      <nav aria-label="Linkuri">
        {culoare.map(({ href, nume, text }, i) => <a key={href} className={styles.culoar} href={href} style={{ '--i': i } as CSSProperties}>
          <span className={styles.rand}><span aria-hidden="true" className={styles.numar}>{i + 1}</span><b>{nume}</b><span className={styles.despre}>{text}</span><ArrowRightIcon weight="bold" aria-hidden="true" /></span>
        </a>)}
      </nav>
      <div className={styles.interior}>
        <div className={styles.intalnire}>
          <div>{schedule && <p className={styles.program}>{schedule}</p>}{loc && <p>{loc}</p>}</div>
          {rezervare && <Button compact className={styles.buton} href={rezervare}>Rezervă primul antrenament <ArrowRightIcon weight="bold" aria-hidden="true" /></Button>}
        </div>
        <div className={styles.final}>
          <span className={styles.marca}>Run <b>+</b> Lift</span>
          <span><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a><a href="/confidentialitate">Confidențialitate</a></span>
        </div>
      </div>
    </div>
  </footer>;
}
