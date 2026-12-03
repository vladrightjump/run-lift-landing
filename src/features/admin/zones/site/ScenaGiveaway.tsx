import { ArrowLeft, ArrowRight, Shuffle, Trophy } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { Dialog } from '../../../../shared/ui/Dialog';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import { extrageGiveaway, mesajRefuzGiveaway, type GiveawayAdmin, type StareExtragere } from './giveawayApi';
import styles from './ScenaGiveaway.module.css';

type Props = {
  giveaway: GiveawayAdmin;
  extrasId: string | null;
  instagram: string | null;
  eligibile: number;
  stare: string;
  reincarca: () => Promise<boolean>;
  onInapoi: () => void;
};

const ICON_ACTIUNE = { size: 19, 'aria-hidden': true } as const;
const DURATA_MINIMA_MS = 1450;
const nrParticipari = new Intl.NumberFormat('ro-MD');

export const ScenaGiveaway = ({ giveaway, extrasId, instagram, eligibile, stare, reincarca, onInapoi }: Props) => {
  const titluId = useId();
  const titluRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titluRef.current?.focus(); }, []);
  const { token, onAuthError } = useSesiuneAdmin();
  const scrie = useAdminMutation(extrageGiveaway);
  const inCurs = useRef(false);
  const [etapa, setEtapa] = useState<'pregatit' | 'extrage' | 'verifica' | 'neverificat'>('pregatit');
  const [mesaj, setMesaj] = useState('');
  const [reextragere, setReextragere] = useState<StareExtragere | null>(null);

  const extrage = etapa === 'extrage';
  const ocupat = extrage || etapa === 'verifica';
  const confirmat = giveaway.castigator !== null;
  const vazut = { extrasId, confirmat };
  const poateExtrage = ['inchis', 'extras', 'confirmat'].includes(giveaway.stare) && eligibile > 0;
  const areRezultat = instagram !== null;

  const verifica = async () => {
    if (inCurs.current) return;
    inCurs.current = true;
    setEtapa('verifica');
    const verificat = await reincarca();
    setEtapa(verificat ? 'pregatit' : 'neverificat');
    setMesaj(verificat ? '' : 'Rezultatul nu a putut fi verificat.');
    inCurs.current = false;
  };

  const porneste = async (anterior: StareExtragere) => {
    if (inCurs.current || etapa !== 'pregatit' || !poateExtrage) return;
    inCurs.current = true;
    setReextragere(null);
    setMesaj('');
    setEtapa('extrage');

    const inceput = performance.now();
    let refuz = '';
    try {
      await scrie(token, giveaway.id, anterior);
    } catch (error) {
      if (onAuthError(error)) {
        inCurs.current = false;
        setEtapa('pregatit');
        return;
      }
      refuz = mesajRefuzGiveaway(error);
    }

    const citire = reincarca();
    if (!refuz && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false) {
      const intarziere = Math.max(0, DURATA_MINIMA_MS - (performance.now() - inceput));
      await new Promise<void>((resolve) => window.setTimeout(resolve, intarziere));
    }
    const verificat = await citire;
    setEtapa(verificat ? 'pregatit' : 'neverificat');
    setMesaj(verificat ? refuz : 'Rezultatul nu a putut fi verificat. Verifică starea înainte de o nouă extragere.');
    inCurs.current = false;
  };

  const titluRezultat = confirmat ? 'Câștigător confirmat' : 'Participare extrasă';
  const indiciu = areRezultat
    ? (confirmat ? 'Confirmarea este înregistrată.' : 'Verifică eligibilitatea în Giveaway înainte de confirmare.')
    : (giveaway.stare === 'inchis' && eligibile === 0
      ? 'Nu există participări eligibile pentru extragere.'
      : poateExtrage ? 'Pornește extragerea când ești gata.'
        : 'Poți începe extragerea după închiderea înscrierilor.');

  return (
    <section className={styles.scena} aria-labelledby={titluId}>
      <header className={styles.antet}>
        <button type="button" className={styles.inapoi} onClick={onInapoi} disabled={ocupat}>
          <ArrowLeft size={17} aria-hidden="true" /> Înapoi la giveaway
        </button>
        <span className={styles.marca}>RUN <span>+</span> LIFT</span>
      </header>

      <div className={styles.continut}>
        <div className={styles.context}>
          <div>
            <p className={styles.campanie}>{giveaway.titlu}</p>
            <h2 className={styles.titlu} id={titluId} ref={titluRef} tabIndex={-1}>Extragerea<br />giveaway-ului</h2>
          </div>
          <dl className={styles.detalii}>
            <div>
              <dt>Participări eligibile</dt>
              <dd className={styles.numar}>{nrParticipari.format(giveaway.stare === 'incheiat' ? 0 : eligibile)}</dd>
            </div>
            <div>
              <dt>Starea campaniei</dt>
              <dd className={styles.stare}>{stare}</dd>
            </div>
          </dl>
        </div>

        <div className={styles.platou} data-extrage={extrage} data-rezultat={areRezultat && etapa === 'pregatit'}>
          <div className={styles.pista} aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <div className={styles.rezultat} role="status" aria-atomic="true">
            {ocupat ? (
              <>
                <span className={styles.simbol}><Shuffle size={28} aria-hidden="true" /></span>
                <p className={styles.etichetaRezultat}>{extrage ? 'Se alege o participare…' : 'Se verifică starea…'}</p>
              </>
            ) : etapa === 'neverificat' ? (
              <p className={styles.etichetaRezultat}>Rezultat în așteptare</p>
            ) : areRezultat ? (
              <>
                <span className={styles.simbol}><Trophy size={28} aria-hidden="true" /></span>
                <p className={styles.etichetaRezultat}>{titluRezultat}</p>
                <p className={styles.cont}>@{instagram}</p>
              </>
            ) : (
              <p className={styles.etichetaRezultat}>{poateExtrage ? 'Gata de extragere' : 'Extragere indisponibilă'}</p>
            )}
          </div>
        </div>
      </div>

      <footer className={styles.subsol}>
        <div className={styles.mesaje}>
          {mesaj && <p className={styles.eroare} role="alert">{mesaj}</p>}
          {!mesaj && !ocupat && <p>{indiciu}</p>}
        </div>
        <div className={styles.actiuni}>
          {etapa === 'neverificat' ? (
            <button className={styles.principal} type="button" onClick={() => void verifica()}>Verifică rezultatul</button>
          ) : areRezultat && !ocupat ? (
            <>
              {poateExtrage && (
                <button className={styles.secundar} type="button" onClick={() => setReextragere(vazut)}>
                  <Shuffle {...ICON_ACTIUNE} /> Reextrage
                </button>
              )}
              <button className={styles.principal} type="button" onClick={onInapoi}>
                {confirmat ? 'Vezi campania' : 'Verifică participarea'} <ArrowRight {...ICON_ACTIUNE} />
              </button>
            </>
          ) : (
            <button className={styles.principal} type="button" disabled={ocupat || !poateExtrage}
              onClick={() => void porneste(vazut)}>
              <Shuffle {...ICON_ACTIUNE} /> {extrage ? 'Se extrage…' : 'Extrage câștigătorul'}
            </button>
          )}
        </div>
      </footer>

      {reextragere && (
        <Dialog titlu="Reextragi?" rol="alertdialog" onInchide={() => setReextragere(null)}>
          {reextragere.confirmat && <p>Reextragerea anulează confirmarea câștigătorului.</p>}
          <p>Se alege o altă persoană dintre participările care nu au mai fost extrase.</p>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => setReextragere(null)}>
              Renunță
            </button>
            <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" onClick={() => void porneste(reextragere)}>
              Reextrage acum
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
};
