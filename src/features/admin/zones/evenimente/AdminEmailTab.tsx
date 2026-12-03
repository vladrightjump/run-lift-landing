import shared1 from './EvenimenteStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import controlStyles from '../../../../shared/ui/ControlStyles.module.css';
import styles from './AdminEmailTab.module.css';
import { useAdminResource } from '../../data/useAdminResource';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useMemo, useRef, useState } from 'react';
import { sendBulkEmail, listLaunchNotifications, listEmailTemplates, InvalidTokenError } from './api';
import type { AdminRegistration, AdminWaitlistEntry, AdminEmailLogEntry } from './api';
import { cheieDifuzare, ultimaDifuzare, audienteAmbigue } from './sendLock';
import { recipientsFor, audientaLog, fillTemplate } from './emailAudience';
import { GrupRadio } from '../../../../shared/ui/GrupRadio';
import type { Audience, Recipient } from './emailAudience';
import { useEventConfig } from '../../../../shared/lib/useEventConfig';
import { ziLunaOra, ziSiLuna } from '../../../../shared/lib/formatare';
import { useSesiuneAdmin } from '../../data/adminSession';
import { AnuntIstoric } from './AnuntIstoric';

type Props = {
  rows: AdminRegistration[];
  /** Lista de așteptare a evenimentului (event_waitlist) a ediției deschise. */
  waitlist: AdminWaitlistEntry[];
  /** Ediția deschisă în backoffice — ajunge în jurnalul de livrare. */
  editie: number;
  /** Jurnalul ediției — ca să știm dacă aceeași difuzare a plecat deja. */
  emailLog: AdminEmailLogEntry[];
  /** Ediție de arhivă: nu mai trimitem emailuri în numele ei. */
  readOnly: boolean;
};

type Template = { nume: string; subiect: string; corp: string };

// Template-urile de trimitere în masă stau acum în DB (tabelul `email_templates`)
// și se editează din tab-ul „Șabloane de email". Aici le doar încărcăm și le
// oferim ca punct de plecare. Mapările de mai jos leagă cheia din DB de numele
// prietenos și de audiența în care apare.
const TEMPLATE_LABELS: Record<string, string> = {
  bulk_participant_confirmare: 'Confirmare (automat)',
  bulk_waitlist_anunt: 'Anunț eveniment nou',
};

/**
 * Reminderele NU sunt aici, deși au șabloane.
 *
 * Ordinea contează, și e singurul motiv pentru care difuzarea manuală a
 * reminderelor a plecat înainte ca `pg_cron` să fie armat: `broadcast_once`
 * face `maybe_send_reminder` idempotentă față de ea însăși, dar nu față de un
 * buton apăsat de om. Ceasul armat lângă butonul încă prezent e exact
 * scenariul în care oamenii primesc același reminder de două ori.
 *
 * Orarul reminderelor se editează din „Eveniment" → Remindere, iar starea
 * fiecăruia se citește din jurnalul de livrare. Difuzarea către celelalte
 * audiențe rămâne neatinsă.
 */
const PARTICIPANT_KEYS = ['bulk_participant_confirmare'] as const;
const WAITLIST_KEYS = ['bulk_waitlist_anunt'] as const;

// „Mesaj liber" nu se salvează nicăieri — e mereu ultimul, gol.
const FREE_TEMPLATE: Template = { nume: 'Mesaj liber', subiect: '', corp: '' };

/**
 * Câmpurile inserabile. Primele cinci descriu PERSOANA, restul EVENIMENTUL —
 * derivate din configul publicat, deci o ediție nouă le schimbă singură. Înainte
 * data și locul se tastau de mână și rămâneau pe ediția trecută.
 */
const VARIABLES = [
  '{nume}',
  '{prenume}',
  '{telefon}',
  '{email}',
  '{data_inscrierii}',
  '{data_cursei}',
  '{data_scurta}',
  '{ora_start}',
  '{ora_checkin}',
  '{locul}',
  '{numele_cursei}',
  '{editia}',
  // Per destinatar, ca `{nume}`: poartă tokenul lui. Doar participanții au unul
  // — la ceilalți cade tot rândul pe care e scrisă (vezi `fillTemplate`).
  '{link_renunt}',
] as const;

export const AdminEmailTab = ({
  rows,
  waitlist,
  editie,
  emailLog,
  readOnly,
}: Props) => {
  const { token, showToast } = useSesiuneAdmin();
  // Configul publicat — sursa variabilelor de eveniment din șabloane.
  const configPublicat = useEventConfig();
  const [audience, setAudience] = useState<Audience>('participanti');
  const { date: launch } = useAdminResource(listLaunchNotifications, null);
  const launchRows = launch ?? [];
  const { date: templatesFromServer } = useAdminResource(listEmailTemplates, null);
  const dbTemplates = templatesFromServer ?? [];
  const sendBulk = useAdminMutation(sendBulkEmail);
  // null = toți selectați (inclusiv cei apăruți între timp).
  const [selected, setSelected] = useState<Record<string, boolean> | null>(null);
  const [activeTemplate, setActiveTemplate] = useState(0);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [sending, setSending] = useState(false);
  // Jetonul de suprascriere, emis când operatorul confirmă „trimite oricum".
  // Îl ținem legat de difuzarea PENTRU CARE a fost emis: șabloanele se încarcă
  // asincron, deci subiectul se schimbă și după montare, iar un jeton „liber" ar
  // fi fost fie aruncat tăcut la încărcarea șabloanelor, fie reportat peste
  // trimiterea următoare. Legarea de cheie rezolvă ambele fără niciun efect.
  const [suprascriere, setSuprascriere] = useState<{ cheie: string; jeton: string } | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const buildTemplates = (keys: readonly string[]): Template[] => {
    const named = keys
      .map((k) => {
        const row = dbTemplates.find((t) => t.cheie === k);
        if (!row) return null;
        return { nume: TEMPLATE_LABELS[k] ?? k, subiect: row.subiect, corp: row.text_email };
      })
      .filter((t): t is Template => t !== null);
    return [...named, FREE_TEMPLATE];
  };

  const templates =
    audience === 'participanti' ? buildTemplates(PARTICIPANT_KEYS) : buildTemplates(WAITLIST_KEYS);

  const sources = { participants: rows, eventWaitlist: waitlist, launch: launchRows };
  const totiRecipients = recipientsFor('toti', sources);
  const baseRows: Recipient[] = recipientsFor(audience, sources);

  const subjectCur = subject ?? templates[0].subiect;
  const bodyCur = body ?? templates[0].corp;

  // A plecat deja aceeași difuzare? Întrebarea se pune ÎNAINTE de trimitere, nu
  // după — jurnalul e deja încărcat, deci nu costă o cerere în plus.
  const anterioara = useMemo(
    () =>
      subjectCur.trim()
        ? ultimaDifuzare(emailLog, editie, audientaLog(audience), subjectCur)
        : null,
    [emailLog, editie, audience, subjectCur]
  );

  /**
   * Jurnalul nu poate distinge lista de așteptare a evenimentului de cea de
   * lansare (ambele se scriu `asteptare`), deci pentru audiențele astea o
   * trimitere anterioară e doar un AVERTISMENT, nu un blocaj: altfel a doua
   * listă ar fi refuzată pentru un email trimis primei. Serverul rămâne
   * autoritatea — cheia lui poartă audiența reală.
   */
  const ambiguu = audienteAmbigue(audience);

  /** Cheia difuzării compuse acum, fără suprascriere. */
  const cheieCurenta = cheieDifuzare(editie, audience, subjectCur);
  /** Jetonul e valabil doar pentru difuzarea pentru care a fost emis. */
  const jetonValid = suprascriere?.cheie === cheieCurenta ? suprascriere.jeton : null;

  // Dezabonații rămân vizibili în listă (adminul trebuie să știe de ce lipsesc),
  // dar nu pot fi bifați și nu intră niciodată în trimitere.
  const isSelected = (r: Recipient) =>
    !r.dezabonat && (selected ? !!selected[r.id] : true);
  const recipients = baseRows.filter(isSelected);
  const selectabile = baseRows.filter((r) => !r.dezabonat);
  const nrDezabonati = baseRows.length - selectabile.length;
  const pvIdx = Math.min(previewIdx, Math.max(0, recipients.length - 1));
  const pv = recipients.length ? recipients[pvIdx] : null;

  const audienceLabel =
    audience === 'participanti'
      ? 'participanți'
      : audience === 'eveniment'
      ? 'lista de așteptare a evenimentului'
      : audience === 'lansare'
      ? 'lista „Anunță-mă la lansare"'
      : 'toți (participanți + liste de așteptare)';

  // Previzualizarea trece prin aceeași substituție ca trimiterea — altfel ai
  // verifica alt text decât cel care pleacă.
  const fill = (text: string, r: Recipient): string =>
    fillTemplate(text, r, ziSiLuna(r.created_at), configPublicat);

  const switchAudience = (a: Audience) => {
    if (a === audience) return;
    setAudience(a);
    setSelected(null);
    setActiveTemplate(0);
    setSubject(null);
    setBody(null);
    setPreviewIdx(0);
  };

  const toggleAll = () => {
    const allSelected = recipients.length === selectabile.length;
    const next: Record<string, boolean> = {};
    selectabile.forEach((r) => {
      next[r.id] = !allSelected;
    });
    setSelected(next);
    setPreviewIdx(0);
  };

  const toggleOne = (row: Recipient) => {
    if (row.dezabonat) return;
    const next: Record<string, boolean> = {};
    selectabile.forEach((r) => {
      next[r.id] = isSelected(r);
    });
    next[row.id] = !next[row.id];
    setSelected(next);
    setPreviewIdx(0);
  };

  const insertVariable = (v: string) => {
    const el = bodyRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const s = el.selectionStart;
      const e = el.selectionEnd;
      setBody(bodyCur.slice(0, s) + v + bodyCur.slice(e));
      window.setTimeout(() => {
        el.focus();
        el.selectionStart = el.selectionEnd = s + v.length;
      }, 0);
    } else {
      setBody(bodyCur + v);
    }
  };

  const send = async () => {
    if (sending) return;
    if (readOnly) {
      showToast({ kind: 'error', msg: 'Ediția e arhivată — comută pe ediția curentă ca să trimiți.' });
      return;
    }
    if (!recipients.length) {
      showToast({ kind: 'error', msg: 'Selectează cel puțin un destinatar.' });
      return;
    }
    if (!subjectCur.trim()) {
      showToast({ kind: 'error', msg: 'Completează subiectul emailului.' });
      return;
    }
    const messages = recipients.map((r) => ({
      to: r.email,
      subject: fill(subjectCur, r),
      text: fill(bodyCur, r),
    }));
    setSending(true);
    try {
      const res = await sendBulk(token, messages, {
        audience: audientaLog(audience),
        editie,
        onceKey: cheieDifuzare(editie, audience, subjectCur, jetonValid ?? undefined),
      });
      // Serverul a refuzat: aceeași ediție + audiență + subiect a plecat deja.
      if (res.skipped) {
        showToast({
          kind: 'error',
          msg: 'Difuzarea asta a plecat deja. Folosește „Trimite oricum" dacă chiar vrei s-o repeți.',
        });
        return;
      }
      setSuprascriere(null);
      if (res.failed > 0) {
        showToast({
          kind: res.sent > 0 ? 'success' : 'error',
          msg: `Trimise ${res.sent}, eșuate ${res.failed}. Verifică adresele și încearcă din nou.`,
        });
      } else {
        showToast({
          kind: 'success',
          msg: `Email trimis către ${res.sent} ${res.sent === 1 ? 'destinatar' : 'destinatari'}.`,
        });
      }
    } catch (err) {
      showToast({
        kind: 'error',
        msg:
          err instanceof InvalidTokenError
            ? 'Sesiune expirată — reautentifică-te.'
            : 'Nu s-a putut trimite. Verifică configurarea Resend și încearcă din nou.',
      });
    } finally {
      setSending(false);
    }
  };

  /*
   * Cinci variante exclusive, deci un grup radio — nu cinci butoane.
   *
   * Erau butoane a caror selectie se vedea numai prin clasa `active`: un
   * cititor de ecran nu putea spune care e aleasa, iar sagetile nu parcurgeau
   * setul. Descrierea ultimei variante statea in `title`, deci se citea numai
   * la hover, numai cu mouse.
   */
  const butoaneAudienta = (
    <div className={styles['admin-email-audience']} data-css="admin-email-audience">
      <GrupRadio
        eticheta="Cui trimiți"
        valoare={audience}
        onSchimba={switchAudience}
        optiuni={[
          { valoare: 'participanti', eticheta: `Participanți (${rows.length})` },
          { valoare: 'eveniment', eticheta: `Listă de așteptare (${waitlist.length})` },
          { valoare: 'lansare', eticheta: `Anunță-mă la lansare (${launchRows.length})` },
          { valoare: 'toti', eticheta: `Toți (${totiRecipients.length})` },
          {
            valoare: 'istoric',
            eticheta: 'Toți de până acum',
            descriere:
              'Toți cei înscriși vreodată la o ediție, o dată pe persoană — pentru anunțul unei ediții noi',
          },
        ]}
      />
    </div>
  );

  // Anunțul către toți participanții de până acum are alt flux: lista vine de
  // la server, nu din rândurile ediției deschise. Vezi `AnuntIstoric`.
  if (audience === 'istoric') {
    return (
      <AnuntIstoric
        editie={editie}
        emailLog={emailLog}
        readOnly={readOnly}
        audiente={butoaneAudienta}
      />
    );
  }

  return (
    <section className={shared1['admin-email']} data-css="admin-email">
      <div className={shared1['admin-email-recipients']} data-css="admin-email-recipients">
        <div className={shared1['admin-email-recipients-head']} data-css="admin-email-recipients-head">
          <h2>Destinatari</h2>
          <span className={shared1['admin-email-count']} data-css="admin-email-count">{recipients.length} selectați</span>
        </div>

        {butoaneAudienta}

        <label className={shared1['admin-email-recipient'] + ' all'} data-css="admin-email-recipient all">
          <input
            type="checkbox"
            checked={selectabile.length > 0 && recipients.length === selectabile.length}
            onChange={toggleAll}
          />
          <span className={shared1['admin-email-all-label']} data-css="admin-email-all-label">
            {audience === 'participanti'
              ? 'Toți participanții'
              : audience === 'eveniment'
              ? 'Toată lista de așteptare'
              : audience === 'lansare'
              ? 'Toată lista de lansare'
              : 'Toți (fără dubluri)'}
            {nrDezabonati > 0 && (
              <span className={styles['admin-email-unsub-note']} data-css="admin-email-unsub-note">
                {' '}
                · {nrDezabonati} dezabonat{nrDezabonati === 1 ? '' : 'i'}, excluși
              </span>
            )}
          </span>
        </label>
        <div className={shared1['admin-email-recipient-list']} data-css="admin-email-recipient-list">
          {baseRows.map((r) => (
            <label
              key={r.id}
              className={`${shared1['admin-email-recipient']}${r.dezabonat ? ' dezabonat' : ''}`} data-css={`admin-email-recipient${r.dezabonat ? ' dezabonat' : ''}`}
              title={r.dezabonat ? 'S-a dezabonat — nu poate fi selectat' : undefined}
            >
              <input
                type="checkbox"
                checked={isSelected(r)}
                disabled={r.dezabonat}
                onChange={() => toggleOne(r)}
              />
              <span className={shared1['admin-email-recipient-info']} data-css="admin-email-recipient-info">
                <span className="name">
                  {r.nume}
                  {r.dezabonat && <span className={styles['admin-email-unsub-tag']} data-css="admin-email-unsub-tag">dezabonat</span>}
                </span>
                <span className="email">{r.email}</span>
              </span>
            </label>
          ))}
          {baseRows.length === 0 && (
            <div className={shared1['admin-empty']} data-css="admin-empty">
              {audience === 'participanti'
                ? 'Niciun participant încă.'
                : audience === 'eveniment'
                ? 'Nimeni pe lista de așteptare a evenimentului.'
                : audience === 'lansare'
                ? 'Nimeni pe lista de lansare încă.'
                : 'Nicio adresă încă.'}
            </div>
          )}
        </div>
      </div>

      <div className={shared1['admin-email-compose-col']} data-css="admin-email-compose-col">
        <div className={shared1['admin-email-compose']} data-css="admin-email-compose">
          <div className={shared1['admin-email-field']} data-css="admin-email-field">
            <span className={shared1['admin-email-label']} data-css="admin-email-label">Template</span>
            <div className={styles['admin-email-templates']} data-css="admin-email-templates">
              {templates.map((t, i) => (
                <button
                  key={t.nume}
                  type="button"
                  className={controlStyles['admin-buton-compact']} data-css="admin-email-template"
                  aria-pressed={i === activeTemplate}
                  onClick={() => {
                    setActiveTemplate(i);
                    setSubject(t.subiect);
                    setBody(t.corp);
                  }}
                >
                  {t.nume}
                </button>
              ))}
            </div>
          </div>

          <label className={shared1['admin-email-field']} data-css="admin-email-field">
            <span className={shared1['admin-email-label']} data-css="admin-email-label">Subiect</span>
            <input
              type="text"
              placeholder="Subiectul emailului"
              value={subjectCur}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>

          <div className={shared1['admin-email-field']} data-css="admin-email-field">
            <div className={shared1['admin-email-body-head']} data-css="admin-email-body-head">
              <span className={shared1['admin-email-label']} data-css="admin-email-label">Mesaj</span>
              <div className={shared1['admin-email-vars']} data-css="admin-email-vars">
                <span>Inserează câmp:</span>
                {VARIABLES.map((v) => (
                  <button key={v} type="button" onClick={() => insertVariable(v)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              ref={bodyRef}
              rows={12}
              placeholder="Scrie mesajul aici…"
              value={bodyCur}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </div>

        <div className={shared1['admin-email-preview']} data-css="admin-email-preview">
          <div className={shared1['admin-email-preview-head']} data-css="admin-email-preview-head">
            <span className={shared1['admin-email-label']} data-css="admin-email-label">Previzualizare cu datele destinatarului</span>
            <div className={shared1['admin-email-pager']} data-css="admin-email-pager">
              <button type="button" onClick={() => setPreviewIdx(Math.max(0, pvIdx - 1))}>
                ‹
              </button>
              <span>{pv ? `${pvIdx + 1} / ${recipients.length}` : '0 / 0'}</span>
              <button
                type="button"
                onClick={() => setPreviewIdx(Math.min(Math.max(0, recipients.length - 1), pvIdx + 1))}
              >
                ›
              </button>
            </div>
          </div>
          {pv ? (
            <div className={shared1['admin-email-preview-body']} data-css="admin-email-preview-body">
              <div className={shared1['admin-email-preview-meta']} data-css="admin-email-preview-meta">
                <span className="to">
                  Către: {pv.nume} &lt;{pv.email}&gt;
                </span>
                <span className="subject">{fill(subjectCur, pv)}</span>
              </div>
              <div className={shared1['admin-email-preview-text']} data-css="admin-email-preview-text">{fill(bodyCur, pv)}</div>
            </div>
          ) : (
            <div className={shared1['admin-email-preview-empty']} data-css="admin-email-preview-empty">
              Selectează cel puțin un destinatar pentru previzualizare.
            </div>
          )}
        </div>

        {anterioara && !readOnly && (
          <div className={`${adminStyles['admin-banner']} warn`} data-css="admin-banner warn" role="status">
            <strong>
              Aceeași difuzare a plecat deja pe {ziLunaOra(anterioara.cand)},
              către {anterioara.catreCati}{' '}
              {anterioara.catreCati === 1 ? 'destinatar' : 'destinatari'}.
            </strong>{' '}
            Butonul de trimitere e blocat pe server pentru această combinație de ediție, audiență
            și subiect. Dacă retrimiterea e intenționată — ai corectat audiența sau reformulezi —
            deblocheaz-o explicit.
            <div className={adminStyles['admin-confirm-actions']} data-css="admin-confirm-actions">
              <button
                type="button"
                className={shared1['admin-btn-outline']} data-css="admin-btn-outline"
                onClick={() =>
                  setSuprascriere({ cheie: cheieCurenta, jeton: `${Date.now()}` })
                }
                disabled={jetonValid !== null}
              >
                {jetonValid ? 'Deblocat — poți trimite' : 'Trimite oricum'}
              </button>
            </div>
          </div>
        )}

        <div className={shared1['admin-email-actions']} data-css="admin-email-actions">
          <button
            type="button"
            className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
            onClick={send}
            disabled={
              sending || readOnly || (anterioara !== null && !ambiguu && jetonValid === null)
            }
          >
            {sending ? 'Se trimite…' : `Trimite email (${recipients.length})`}
          </button>
          <span className={shared1['admin-email-note']} data-css="admin-email-note">
            {readOnly ? (
              <>Ediția deschisă e arhivată — trimiterea e blocată. Comută pe ediția curentă.</>
            ) : (
              <>
                Trimiți către {audienceLabel}. „Confirmare" pleacă automat la fiecare înscriere;
                restul le trimiți tu de aici. Toate sunt brandate Run + Lift, prin Resend. Fiecare
                trimitere apare în tab-ul „Livrare", cu cine a primit și cine nu.
              </>
            )}
          </span>
        </div>
      </div>
    </section>
  );
};
