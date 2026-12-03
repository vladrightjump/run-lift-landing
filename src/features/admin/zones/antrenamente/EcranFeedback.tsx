import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Dialog } from '../../../../shared/ui/Dialog';
import { GrupRadio } from '../../../../shared/ui/GrupRadio';
import { FEEDBACK_INVITE_BUTTON, FEEDBACK_INVITE_TEXT } from '../../../../../bot/src/lib/feedback-invitation';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import { useSesiuneAdmin } from '../../data/adminSession';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import sharedSala from './SalaStyles.module.css';
import styles from './EcranFeedback.module.css';
import type { SalaMembru } from './api';
import { cereFeedback, incarcaFeedback, mesajRefuzInvitatie, type FeedbackAdmin, type InvitatieFeedback, type PerioadaFeedback } from './feedbackApi';
import { dataScurta } from './sondaj';
import { useSala } from './useSala';

const SIMTIRI = ['Foarte bine', 'Bine', 'Așa și așa', 'Mai puțin bine'];
const TEME = ['Alergare', 'Forță', 'Tehnică', 'Sesiuni pentru începători', 'Ieșiri de grup', 'Altceva'];
const DESTINATAR_GRUP = 'Grupul din parc';
const STARI: Record<InvitatieFeedback['status'], string> = {
  pending: 'În coadă',
  sending: 'În curs',
  sent: 'Trimisă',
  failed: 'Netrimisă',
  unconfirmed: 'Livrare neconfirmată',
};
const REZULTATE: Record<string, string> = {
  telegram_rejected: 'Telegram a refuzat trimiterea.',
  group_unavailable: 'Grupul din Telegram nu a putut fi verificat.',
  member_unavailable: 'Membrul nu mai poate primi invitația în privat.',
  feedback_link_unavailable: 'Linkul către bot nu a putut fi pregătit.',
  expired: 'Invitația a expirat înainte de trimitere.',
  delivery_unconfirmed: 'Verifică destinația înainte de o nouă invitație.',
};

const dataOra = new Intl.DateTimeFormat('ro-MD', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Chisinau',
});

const poatePrimi = (m: SalaMembru) =>
  m.telegram_user_id !== null && m.bot_dm_enabled && m.status !== 'cancelled' &&
  m.telegram_membership !== 'left' && m.telegram_membership !== 'kicked';

export const EcranFeedback = () => {
  const { date: sala } = useSala();
  const [perioada, setPerioada] = useState<PerioadaFeedback>(30);
  const [invita, setInvita] = useState(false);
  const incarca = useCallback((token: string, signal: AbortSignal) => incarcaFeedback(token, perioada, signal), [perioada]);
  const { date, eroare, reincarca } = useAdminResource(incarca, undefined, {
    queryKey: ['antrenamente', 'feedback', perioada],
    resetKey: perioada,
  });
  const raport = date && date !== 'migrare_lipsa' ? date : null;

  return (
    <section className={styles['admin-feedback']} aria-labelledby="admin-feedback-titlu">
      <div className={styles['admin-feedback-antet']}>
        <h2 id="admin-feedback-titlu">Feedback</h2>
        <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
          disabled={!date || date === 'migrare_lipsa'} onClick={() => setInvita(true)}>
          Cere feedback
        </button>
      </div>

      <div className={styles['admin-feedback-antet']}>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {raport && <>{dataScurta(raport.from_date)} – {dataScurta(raport.through_date)}</>}
        </p>
        <div className={styles['admin-feedback-perioade']} role="group" aria-label="Perioadă feedback">
          {([30, 90] as const).map((zile) => (
            <button key={zile} type="button" className={sharedSala['admin-sala-filtru']} data-css="admin-sala-filtru"
              aria-pressed={perioada === zile} disabled={date === 'migrare_lipsa'}
              onClick={() => setPerioada(zile)}>{zile} de zile</button>
          ))}
        </div>
      </div>
      {raport ? (
        <>
          <RezumatFeedback date={raport} />
          <IstoricInvitatii invitatii={raport.invites} />
          {invita && <DialogInvitatie membri={sala?.membri ?? []} onInchide={() => setInvita(false)} onTrimis={() => void reincarca()} />}
        </>
      ) : (
        <div className={adminStyles['admin-banner']} data-css="admin-banner">
          <p role="status">{date === 'migrare_lipsa'
            ? 'Feedbackul va fi disponibil după aplicarea migrării bazei de date.'
            : eroare ? 'Feedbackul nu a putut fi încărcat.' : 'Se încarcă feedbackul…'}</p>
          {eroare && <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</button>}
        </div>
      )}
    </section>
  );
};

const RezumatFeedback = ({ date }: { date: FeedbackAdmin }) => {
  const pozitiv = date.total ? Math.round(100 * (date.feelings[0] + date.feelings[1]) / date.total) + '%' : '—';
  const teme = TEME.map((nume, i) => ({ nume, total: date.topics[i] }))
    .filter(({ total }) => total > 0).sort((a, b) => b.total - a.total);

  return (
    <>
      <dl className={styles['admin-feedback-cifre']} aria-live="polite">
        <div><dt>Răspunsuri trimise</dt><dd>{date.total}</dd></div>
        <div><dt>Se simt bine sau foarte bine</dt><dd>{pozitiv}</dd></div>
        <div><dt>Sugestii scrise</dt><dd>{date.comment_count}</dd></div>
      </dl>
      {date.total > 0 ? (
        <div className={styles['admin-feedback-grila']}>
          <section className={styles['admin-feedback-panou']} aria-labelledby="admin-feedback-simtiri">
            <h3 id="admin-feedback-simtiri">Cum se simt în grup</h3>
            <div className={styles['admin-feedback-segmente']} aria-hidden="true">
              {date.feelings.map((total, i) => <span key={SIMTIRI[i]} data-ton={i} style={{ flexGrow: total }} hidden={!total} />)}
            </div>
            <dl className={styles['admin-feedback-repartitie']}>
              {SIMTIRI.map((nume, i) => <div key={nume}><dt><i data-ton={i} aria-hidden="true" />{nume}</dt><dd>{date.feelings[i]}</dd></div>)}
            </dl>
          </section>
          <section className={styles['admin-feedback-panou']} aria-labelledby="admin-feedback-teme">
            <h3 id="admin-feedback-teme">Ce vor să facem mai des</h3>
            <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Alegere multiplă</p>
            <ul className={styles['admin-feedback-teme']}>
              {teme.map(({ nume, total }) => (
                <li key={nume}>
                  <div><span>{nume}</span><strong>{total}</strong></div>
                  <div className={styles['admin-feedback-bara']} aria-hidden="true"><span style={{ width: (100 * total / date.total) + '%' }} /></div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nu există răspunsuri în perioada aleasă.</p>}
      {date.comments.length > 0 && (
        <section aria-labelledby="admin-feedback-sugestii">
          <div className={styles['admin-feedback-antet']}>
            <h3 id="admin-feedback-sugestii">Sugestii recente</h3>
            <span className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Fără nume</span>
          </div>
          <ul className={styles['admin-feedback-lista']}>
            {date.comments.map(({ comment, submitted_on }, i) => (
              <li key={submitted_on + ':' + i}><span>{comment}</span><time dateTime={submitted_on}>{dataScurta(submitted_on)}</time></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};

const IstoricInvitatii = ({ invitatii }: { invitatii: InvitatieFeedback[] }) => (
  <section aria-labelledby="admin-feedback-istoric">
    <h3 id="admin-feedback-istoric">Invitații recente</h3>
    {invitatii.length === 0 ? <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nicio invitație din panou.</p> : (
      <ul className={styles['admin-feedback-lista']}>
        {invitatii.map((i) => (
          <li key={i.id}>
            <div>
              <strong>{i.recipient}</strong>
              <span className={styles['admin-feedback-detaliu']}>
                {STARI[i.status]}
                {i.result && REZULTATE[i.result] ? ' · ' + REZULTATE[i.result] : ''}
              </span>
            </div>
            <time dateTime={i.created_at}>{dataOra.format(new Date(i.created_at))}</time>
          </li>
        ))}
      </ul>
    )}
  </section>
);

type Audienta = 'grup' | 'membru';
type Confirmare = { id: string; memberId: string | null; destinatar: string };
const AUDIENTE: { valoare: Audienta; eticheta: string }[] = [
  { valoare: 'grup', eticheta: 'Tot grupul' },
  { valoare: 'membru', eticheta: 'Un membru' },
];

const DialogInvitatie = ({ membri, onInchide, onTrimis }: {
  membri: SalaMembru[]; onInchide: () => void; onTrimis: () => void;
}) => {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const trimite = useAdminMutation(cereFeedback);
  const inCurs = useRef(false);
  const inapoi = useRef<HTMLButtonElement>(null);
  const previzualizare = useRef<HTMLButtonElement>(null);
  const revine = useRef(false);
  const [audienta, setAudienta] = useState<Audienta>('grup');
  const [membruId, setMembruId] = useState('');
  const [confirmare, setConfirmare] = useState<Confirmare | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState('');
  const optiuni = membri.filter(poatePrimi).sort((a, b) => b.join_date.localeCompare(a.join_date) || a.full_name.localeCompare(b.full_name, 'ro'));
  const membru = optiuni.find((m) => m.id === membruId);

  useLayoutEffect(() => {
    if (confirmare) inapoi.current?.focus();
    if (!confirmare && revine.current) {
      revine.current = false;
      previzualizare.current?.focus();
    }
  }, [confirmare]);

  const pregateste = () => {
    const ales = audienta === 'membru' ? membru : undefined;
    if (audienta === 'membru' && !ales) return;
    setConfirmare({
      id: crypto.randomUUID(),
      memberId: ales?.id ?? null,
      destinatar: ales?.full_name ?? DESTINATAR_GRUP,
    });
  };

  const confirma = async () => {
    if (!confirmare || inCurs.current) return;
    inCurs.current = true;
    setOcupat(true);
    setMesaj('');
    try {
      await trimite(token, confirmare.id, confirmare.memberId);
      onInchide();
      onTrimis();
      showToast({ kind: 'success', msg: 'Invitația a fost înregistrată. Verifică starea în „Invitații recente”.' });
    } catch (err) {
      if (!onAuthError(err)) {
        setMesaj(mesajRefuzInvitatie(err) ?? 'Nu am putut confirma adăugarea în coadă. Poți reîncerca aceeași invitație.');
      }
    } finally {
      inCurs.current = false;
      setOcupat(false);
    }
  };

  return (
    <Dialog titlu="Cere feedback în Telegram" onInchide={() => { if (!inCurs.current) onInchide(); }}>
      {confirmare ? (
        <>
          <p><strong>{confirmare.destinatar}</strong> · {confirmare.memberId ? 'Mesaj privat' : 'Mesaj în grup'}</p>
          <blockquote className={styles['admin-feedback-previzualizare']}>
            {FEEDBACK_INVITE_TEXT[confirmare.memberId ? 'private' : 'group']}
            <strong>{FEEDBACK_INVITE_BUTTON}</strong>
          </blockquote>
          {mesaj && <p role="alert">{mesaj}</p>}
          <div className={adminStyles['admin-confirm-actions']} data-css="admin-confirm-actions">
            <button ref={inapoi} type="button" className={adminStyles['admin-confirm-cancel']} data-css="admin-confirm-cancel" disabled={ocupat}
              onClick={() => { revine.current = true; setMesaj(''); setConfirmare(null); }}>Înapoi</button>
            <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" disabled={ocupat}
              onClick={() => void confirma()}>{ocupat ? 'Se adaugă în coadă…' : 'Trimite invitația'}</button>
          </div>
        </>
      ) : (
        <>
          <GrupRadio eticheta="Destinatar" valoare={audienta} optiuni={AUDIENTE} onSchimba={setAudienta} />
          {audienta === 'membru' && (
            <label className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
              Membru
              <select value={membru ? membruId : ''} disabled={!optiuni.length} onChange={(e) => setMembruId(e.target.value)}>
                <option value="">Alege un membru</option>
                {optiuni.map((m) => <option key={m.id} value={m.id}>{m.full_name}{m.telegram_username ? ' (@' + m.telegram_username + ')' : ''}</option>)}
              </select>
              <span className={adminStyles['admin-config-ajutor']} data-css="admin-config-ajutor">
                Membrul trebuie să aibă Telegram legat și mesajele private activate.
              </span>
            </label>
          )}
          <div className={adminStyles['admin-confirm-actions']} data-css="admin-confirm-actions">
            <button type="button" className={adminStyles['admin-confirm-cancel']} data-css="admin-confirm-cancel" onClick={onInchide}>Renunță</button>
            <button ref={previzualizare} type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
              disabled={audienta === 'membru' && !membru} onClick={pregateste}>Previzualizează</button>
          </div>
        </>
      )}
    </Dialog>
  );
};
