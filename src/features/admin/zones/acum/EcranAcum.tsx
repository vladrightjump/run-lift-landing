import shared1 from '../../components/AdminStyles.module.css';
import comun from '../../../../shared/ui/Ascuns.module.css';
import styles from './EcranAcum.module.css';
import {
  useSala,
  useTrials,
  useObiective,
  useMesaje,
  trialNeedsAttention,
  trimiteComanda,
  marcheazaComandaVerificata,
  cereFiltruUrmatorul,
  type FiltruUrmatorul,
} from '../antrenamente';
import { useId } from 'react';
import type { EventConfig } from '../../../../shared/content/eventConfig';
import { cuDe } from '../../../../shared/lib/formatare';
import { useNow } from '../../../../shared/lib/useNow';
import { cardAntrenament, deRezolvat, evenimenteleSaptamanii, saptamana, aziLaChisinau, ultimulRaspuns, ziLunga, type ElementDeRezolvat, type EvenimentZi, type TipEveniment, type ZiCuEvenimente } from './acum';
import { Icon, type NumeIcon } from '../../../../shared/ui/Icon';
import { CardulAntrenamentului } from './CardulAntrenamentului';
import { CardulEditiei } from './CardulEditiei';
import { UltimaCopie } from './UltimaCopie';
import { copieDeRezolvat, useCopieBazei } from './copieBazei';
import { useEsteTelefon } from '../../../../shared/ui/useEsteTelefon';
import type { EcranAdmin, FazaSite, SemnaleAdmin } from '../../data/stareCurenta';
import { Button } from '../../../../shared/ui/Button';
import { Card } from '../../../../shared/ui/Card';

type Props = {
  semnale: SemnaleAdmin;
  faza: FazaSite;
  /** Configul publicat al ediției curente. */
  config: EventConfig;
  /** `null` cât timp lista de înscrieri n-a sosit. */
  inscrisi: number | null;
  asteptare: number | null;
  onEcran: (ecran: EcranAdmin) => void;
  onEditieNoua: () => void;
};

/**
 * Scrise întregi, nu compuse: garda de clase le caută literal. `CSS_*` țin
 * numele originale pentru `data-css`.
 */
const CLASA_EVENIMENT: Record<TipEveniment, string> = {
  trecut: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--trecut'],
  anulat: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--trecut'],
  sondaj: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--sondaj'],
  antrenament: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--antrenament'],
  termen: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--termen'],
  cursa: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--cursa'],
  anuntul: styles['admin-sapt-ev'] + ' ' + styles['admin-sapt-ev--anuntul'],
};
const CSS_EVENIMENT: Record<TipEveniment, string> = {
  trecut: 'admin-sapt-ev admin-sapt-ev--trecut',
  anulat: 'admin-sapt-ev admin-sapt-ev--trecut',
  sondaj: 'admin-sapt-ev admin-sapt-ev--sondaj',
  antrenament: 'admin-sapt-ev admin-sapt-ev--antrenament',
  termen: 'admin-sapt-ev admin-sapt-ev--termen',
  cursa: 'admin-sapt-ev admin-sapt-ev--cursa',
  anuntul: 'admin-sapt-ev admin-sapt-ev--anuntul',
};
// `admin-punct--trecut` n-are regulă: punctul trecut rămâne pe culoarea de bază.
const CLASA_PUNCT: Record<TipEveniment, string> = {
  trecut: styles['admin-punct'] + ' admin-punct--trecut',
  anulat: styles['admin-punct'] + ' admin-punct--trecut',
  sondaj: styles['admin-punct'] + ' ' + styles['admin-punct--sondaj'],
  antrenament: styles['admin-punct'] + ' ' + styles['admin-punct--antrenament'],
  termen: styles['admin-punct'] + ' ' + styles['admin-punct--termen'],
  cursa: styles['admin-punct'] + ' ' + styles['admin-punct--cursa'],
  anuntul: styles['admin-punct'] + ' ' + styles['admin-punct--sondaj'],
};
const CSS_PUNCT: Record<TipEveniment, string> = {
  trecut: 'admin-punct admin-punct--trecut',
  anulat: 'admin-punct admin-punct--trecut',
  sondaj: 'admin-punct admin-punct--sondaj',
  antrenament: 'admin-punct admin-punct--antrenament',
  termen: 'admin-punct admin-punct--termen',
  cursa: 'admin-punct admin-punct--cursa',
  anuntul: 'admin-punct admin-punct--sondaj',
};

/**
 * Acum (U8): ce urmează săptămâna asta și ce cere atenție, dintr-o privire.
 *
 * Desktop: săptămâna pe șapte coloane, dedesubt „De rezolvat", antrenamentul
 * următor și ediția. Telefon: săptămâna ca bandă, „De rezolvat",
 * antrenamentul și programul zilelor, unul sub altul.
 */
export const EcranAcum = ({ semnale, faza, config, inscrisi, asteptare, onEcran, onEditieNoua }: Props) => {
  const acum = new Date(useNow(30_000));
  const telefon = useEsteTelefon();
  const { date: sala, eroare, ocupat, fa } = useSala();
  const { date: trials } = useTrials();
  const { faraRaspuns } = useObiective();
  const { asteapta } = useMesaje();
  const copie = useCopieBazei(acum.getTime());
  const idSapt = useId();
  const idRez = useId();

  const s = saptamana(sala?.azi ?? aziLaChisinau(acum));
  const zile = evenimenteleSaptamanii(s, sala, { config, inscrisi, asteptare }, acum);
  const lista = deRezolvat(semnale, faza, sala, acum);
  const copiaCere = copie.stare && copieDeRezolvat(copie.stare, acum.getTime());
  if (copiaCere) lista.push(copiaCere);
  const trialAttention = trials ? trialNeedsAttention(trials) : 0;
  if (trialAttention) lista.push({ cheie: 'probe', titlu: `${trialAttention} de rezolvat la persoanele noi`, detaliu: 'Prezențe de confirmat, întrebări sau mesaje nelivrate.', urgent: true, actiune: { eticheta: 'Vezi persoanele', ecran: 'grup-probe' } });
  if (faraRaspuns) lista.push({ cheie: 'obiective', titlu: `${faraRaspuns} ${faraRaspuns === 1 ? 'obiectiv așteaptă' : 'obiective așteaptă'} răspuns`, detaliu: 'Scrie-le membrilor câteva cuvinte despre ce își propun.', urgent: false, actiune: { eticheta: 'Răspunde', ecran: 'grup-obiective' } });
  if (asteapta) lista.push({ cheie: 'mesaje', titlu: asteapta === 1 ? 'Un membru așteaptă răspuns' : `${cuDe(asteapta, 'membri')} așteaptă răspuns`, detaliu: 'V-au scris în privat, din Telegram sau din cont.', urgent: false, actiune: { eticheta: 'Răspunde', ecran: 'grup-mesaje' } });
  const viu = sala ? ultimulRaspuns(sala, acum) : null;

  const laEveniment = (e: EvenimentZi) => {
    if (!e.ecran) return;
    if (e.ecran === 'grup-prezente') cereFiltruUrmatorul('toti');
    onEcran(e.ecran);
  };
  const laFiltru = (f: FiltruUrmatorul) => {
    cereFiltruUrmatorul(f);
    onEcran('grup-prezente');
  };
  const laActiune = (el: ElementDeRezolvat) => {
    const a = el.actiune;
    if (!a || a.inAsteptare) return;
    if (a.reia) {
      const comanda = a.reia;
      void fa((t) => trimiteComanda(t, comanda), 'Comanda a plecat din nou spre bot.');
    } else if (a.ecran) {
      onEcran(a.ecran);
    }
  };

  const deRezolvatBloc = (
    <section className={styles['admin-acum-bloc']} data-css={"admin-acum-bloc"} aria-labelledby={idRez}>
      <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idRez}>
        De rezolvat
        {lista.length > 0 && <span className={shared1['admin-numar'] + ' ' + styles['admin-numar--titlu']} data-css={"admin-numar admin-numar--titlu"}>{lista.length}</span>}
      </h2>
      {lista.length === 0 ? (
        // Un panou care tace când totul e bine se citește ca „n-a apucat să
        // încarce". Spunem explicit că am verificat (R35).
        <p className={styles['admin-inbox-gol']} data-css={"admin-inbox-gol"}>Nimic de rezolvat acum.</p>
      ) : (
        <ul className={styles['admin-inbox']} data-css={"admin-inbox"}>
          {lista.map((el) => (
            <li key={el.cheie} className={styles['admin-inbox-rand']} data-css={"admin-inbox-rand"}>
              <span
                className={styles['admin-inbox-icon'] + (el.urgent ? ' ' + styles['admin-inbox-icon--urgent'] : '')}
                data-css={`admin-inbox-icon${el.urgent ? ' admin-inbox-icon--urgent' : ''}`}
              >
                <Icon nume={iconElement(el)} />
              </span>
              <div className={styles['admin-inbox-text']} data-css={"admin-inbox-text"}>
                <p className={styles['admin-inbox-titlu']} data-css={"admin-inbox-titlu"}>{el.titlu}</p>
                <p className={styles['admin-inbox-detaliu']} data-css={"admin-inbox-detaliu"}>{el.detaliu}</p>
              </div>
              <div className={styles['admin-inbox-actiuni']} data-css={"admin-inbox-actiuni"}>
                {el.actiune?.link && (
                  <Button compact variant="ghost" data-css="admin-buton" href={el.actiune.link} target="_blank" rel="noopener noreferrer">
                    {el.actiune.eticheta}
                  </Button>
                )}
                {el.actiune && !el.actiune.link && (
                  <Button compact variant="ghost" data-css="admin-buton"
                    disabled={el.actiune.inAsteptare || (Boolean(el.actiune.reia) && ocupat)}
                    onClick={() => laActiune(el)}
                  >
                    {el.actiune.reia && ocupat ? 'Se reia…' : el.actiune.eticheta}
                  </Button>
                )}
                {el.comandaDeVerificat && (
                  <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat}
                    title="Ascunde avertizarea din De rezolvat. Istoricul și starea Telegram rămân neschimbate."
                    onClick={() => {
                      const id = el.comandaDeVerificat;
                      if (id) void fa((t) => marcheazaComandaVerificata(t, id), 'Marcat ca verificat. Rezultatul rămâne în jurnal.');
                    }}>
                    Marchează ca verificat
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const cardAntr = (
    <CardulAntrenamentului
      card={sala ? cardAntrenament(sala, acum) : null}
      eroare={eroare}
      onFiltru={laFiltru}
      onSetari={() => onEcran('grup-bot')}
    />
  );

  const cardEd = (
    <CardulEditiei
      config={config}
      inscrisi={inscrisi}
      asteptare={asteptare}
      acum={acum}
      faza={faza}
      onParticipanti={() => onEcran('participanti')}
      onEditieNoua={onEditieNoua}
    />
  );

  return (
    <div className={styles['admin-acum']} data-css={"admin-acum"}>
      <p className={styles['admin-acum-sub']} data-css={"admin-acum-sub"}>
        Săptămâna {s.numar} · {s.interval}
        <span className={styles['admin-viu']} data-css={"admin-viu"}>
          <span className={styles['admin-viu-punct']} data-css={"admin-viu-punct"} aria-hidden="true" />
          Live
        </span>
        <UltimaCopie {...copie} acum={acum.getTime()} />
      </p>

      {telefon ? (
        <>
          <ol className={styles['admin-banda']} data-css={"admin-banda"} aria-label={`Săptămâna ${s.numar}`}>
            {zile.map((z) => (
              <li
                key={z.data}
                className={styles['admin-banda-zi'] + (z.azi ? ' ' + styles['admin-banda-zi--azi'] : '')}
                data-css={`admin-banda-zi${z.azi ? ' admin-banda-zi--azi' : ''}`}
              >
                <span className={styles['admin-banda-scurt']} data-css={"admin-banda-scurt"}>{z.scurt}</span>
                <span className={styles['admin-banda-numar']} data-css={"admin-banda-numar"}>{z.numar}</span>
                <span className={styles['admin-banda-puncte']} data-css={"admin-banda-puncte"} aria-hidden="true">
                  {z.evenimente.map((e) => (
                    <span key={e.cheie} className={CLASA_PUNCT[e.tip]} data-css={CSS_PUNCT[e.tip]} />
                  ))}
                </span>
                <span className={comun.ascuns} data-css={"admin-vh"}>{descriereZi(z)}</span>
              </li>
            ))}
          </ol>
          {viu && (
            <p className={styles['admin-acum-viu']} data-css={"admin-acum-viu"} aria-live="polite">
              {viu}
            </p>
          )}
          {deRezolvatBloc}
          {cardAntr}
          <section className={styles['admin-acum-bloc']} data-css={"admin-acum-bloc"} aria-labelledby={idSapt}>
            <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idSapt}>
              Programul săptămânii
            </h2>
            <ul className={styles['admin-agenda']} data-css={"admin-agenda"}>
              {zile.flatMap((z) =>
                z.evenimente.map((e) => (
                  <li
                    key={e.cheie}
                    className={
                      styles['admin-agenda-rand'] +
                      (z.data < s.zile.find((x) => x.azi)!.data ? ' ' + styles['admin-agenda-rand--trecut'] : '')
                    }
                    data-css={`admin-agenda-rand${z.data < s.zile.find((x) => x.azi)!.data ? ' admin-agenda-rand--trecut' : ''}`}
                  >
                    {e.ecran ? (
                      <button type="button" className={styles['admin-agenda-buton']} data-css={"admin-agenda-buton"} onClick={() => laEveniment(e)}>
                        <RandAgenda z={z} e={e} />
                        <Icon nume="dreapta" marime={18} />
                      </button>
                    ) : (
                      <div className={styles['admin-agenda-buton']} data-css={"admin-agenda-buton"}>
                        <RandAgenda z={z} e={e} />
                      </div>
                    )}
                  </li>
                ))
              )}
            </ul>
          </section>
          {cardEd}
        </>
      ) : (
        <>
          <Card as="section" className={styles['admin-sapt']} data-css={"admin-sapt"} aria-labelledby={idSapt}>
            <div className={styles['admin-sapt-cap']} data-css={"admin-sapt-cap"}>
              <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idSapt}>
                Săptămâna {s.numar}
              </h2>
              <span className={styles['admin-sapt-interval']} data-css={"admin-sapt-interval"}>{s.interval}</span>
            </div>
            <ol className={styles['admin-sapt-grila']} data-css={"admin-sapt-grila"}>
              {zile.map((z) => (
                <li
                  key={z.data}
                  className={styles['admin-sapt-zi'] + (z.azi ? ' ' + styles['admin-sapt-zi--azi'] : '')}
                  data-css={`admin-sapt-zi${z.azi ? ' admin-sapt-zi--azi' : ''}`}
                >
                  <p className={styles['admin-sapt-data']} data-css={"admin-sapt-data"}>
                    <span className={comun.ascuns} data-css={"admin-vh"}>{ziLunga(z.data)}, </span>
                    <span aria-hidden="true">{z.scurt}</span> <b>{z.numar}</b>
                    {z.azi && <span className={styles['admin-sapt-azi']} data-css={"admin-sapt-azi"}>azi</span>}
                  </p>
                  {z.evenimente.map((e) =>
                    e.ecran ? (
                      <button
                        key={e.cheie}
                        type="button"
                        className={CLASA_EVENIMENT[e.tip]}
                        data-css={CSS_EVENIMENT[e.tip]}
                        onClick={() => laEveniment(e)}
                      >
                        <b>{e.titlu}</b>
                        <span>{e.detaliu}</span>
                      </button>
                    ) : (
                      <div key={e.cheie} className={CLASA_EVENIMENT[e.tip]} data-css={CSS_EVENIMENT[e.tip]}>
                        <b>{e.titlu}</b>
                        <span>{e.detaliu}</span>
                      </div>
                    )
                  )}
                </li>
              ))}
            </ol>
            {viu && (
              <p className={styles['admin-acum-viu']} data-css={"admin-acum-viu"} aria-live="polite">
                {viu}
              </p>
            )}
          </Card>
          <div className={styles['admin-acum-coloane']} data-css={"admin-acum-coloane"}>
            {deRezolvatBloc}
            {cardAntr}
            {cardEd}
          </div>
        </>
      )}
    </div>
  );
};

const iconElement = (el: ElementDeRezolvat): NumeIcon =>
  el.cheie === 'nelivrate'
    ? 'mail'
    : el.cheie === 'bot' || el.cheie.startsWith('comanda-')
      ? 'bot'
      : el.cheie === 'asteptare'
        ? 'persoana'
        : 'atentie';

const descriereZi = (z: ZiCuEvenimente) =>
  `${ziLunga(z.data)} ${z.numar}${z.azi ? ', azi' : ''}${
    z.evenimente.length ? `: ${z.evenimente.map((e) => `${e.titlu}, ${e.detaliu}`).join('; ')}` : ''
  }`;

const RandAgenda = ({ z, e }: { z: ZiCuEvenimente; e: EvenimentZi }) => (
  <>
    <span className={styles['admin-agenda-cand']} data-css={"admin-agenda-cand"}>
      <b>
        {z.scurt} {z.numar}
      </b>
    </span>
    <span className={styles['admin-agenda-text']} data-css={"admin-agenda-text"}>
      <span className={styles['admin-agenda-titlu']} data-css={"admin-agenda-titlu"}>{e.titlu}</span>
      <span className={styles['admin-agenda-detaliu']} data-css={"admin-agenda-detaliu"}>{e.detaliu}</span>
    </span>
  </>
);
