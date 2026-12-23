import shared1 from '../../../shared/ui/PublicLayout.module.css';
import styles from './FormatSection.module.css';
import { useId, useState } from 'react';
import { ETAPE } from '../content/etape';
import { SectionHead } from '../../../shared/ui/SectionHead';
import { Tabs } from '../../../shared/ui/Tabs';

const TABURI = ETAPE.map((etapa, i) => ({
  id: String(i),
  content: (
    <>
      <span className={`${shared1['e3-num']} ${styles['e3-format-tab-nr']}`} data-css="e3-num e3-format-tab-nr" aria-hidden="true">
        {String(i + 1).padStart(2, '0')}
      </span>
      <span className={styles['e3-format-tab-name']} data-css="e3-format-tab-name">{etapa.nume}</span>
    </>
  ),
}));

type Props = {
  /** Numărul afișat al secțiunii — se schimbă când ordinea secțiunilor se schimbă. */
  num?: string;
};

/**
 * Secțiunea „Formatul" ca explorator: RUN / LIFT / REPEAT sunt tab-uri, iar
 * panoul arată ce face participantul în etapa aleasă.
 *
 * Toate panourile se randează în aceeași celulă de grilă, iar cele
 * neselectate sunt doar ascunse vizual: înălțimea rămâne a celui mai lung,
 * deci pagina nu sare când schimbi etapa.
 */
export const FormatSection = ({ num = '01' }: Props) => {
  const [ales, setAles] = useState(0);
  const baza = useId();
  const idTab = (i: number | string) => `${baza}-tab-${i}`;
  const idPanou = `${baza}-panou`;

  return (
    <section className={shared1['e3-sec']} data-css={"e3-sec e3-format"}>
      <div className={shared1['e3-wrap']} data-css={"e3-wrap"}>
        <div className={styles.introduction}>
          <SectionHead num={num}>Formatul</SectionHead>
          <p className={shared1['e3-lead']} data-css="e3-lead e3-format-intro">
            Aleargă. Ridică. Repetă. Segmente de alergare alternate cu stații de exerciții funcționale, în
            stil HYROX. Fără trucuri: doar tu, cronometrul și traseul. Stațiile și greutățile se adaptează
            nivelului tău de către antrenori la fața locului.
          </p>
        </div>

        <Tabs
          label="Etapele cursei"
          tabs={TABURI}
          selected={String(ales)}
          onSelect={(id) => setAles(Number(id))}
          tabId={idTab}
          panelId={() => idPanou}
          hook="e3-format"
        />

        <div className={styles.sequence} data-css="format-sequence">
          <div className={styles.visual} aria-hidden="true">
            <img
              key={ales}
              className={styles.photo}
              src={`/landing/${ETAPE[ales].nume.toLowerCase()}.webp`}
              alt=""
              width={800}
              height={450}
              loading="lazy"
              decoding="async"
              data-css="format-photo"
            />
          </div>
          <div className={styles['e3-format-stage']} data-css={"e3-format-stage"}>
            {ETAPE.map((etapa, i) =>
              i === ales ? (
                <div
                  key={etapa.nume}
                  role="tabpanel"
                  id={idPanou}
                  aria-labelledby={idTab(i)}
                  className={styles['e3-format-panel']} data-css="e3-format-panel"
                >
                  <Continut intro={etapa.intro} detalii={etapa.detalii} />
                </div>
              ) : (
                // Copia invizibilă rezervă înălțimea celui mai lung panou.
                <div
                  key={etapa.nume}
                  className={`${styles['e3-format-panel']} ${styles['e3-format-ghost']}`}
                  data-css="e3-format-panel e3-format-ghost"
                  aria-hidden="true"
                >
                  <Continut intro={etapa.intro} detalii={etapa.detalii} />
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

const Continut = ({ intro, detalii }: { intro: string; detalii: string[] }) => (
  <>
    <p className={styles['e3-format-panel-intro']} data-css={"e3-format-panel-intro"}>{intro}</p>
    <ul className={styles['e3-format-list']} data-css={"e3-format-list"}>
      {detalii.map((d) => (
        <li key={d}>{d}</li>
      ))}
    </ul>
  </>
);
