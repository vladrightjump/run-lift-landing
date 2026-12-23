import { useState } from 'react';
import { useEventConfig } from '../../../../../shared/lib/useEventConfig';
import { useSesiuneAdmin } from '../../../data/adminSession';
import { useAdminMutation } from '../../../data/useAdminMutation';
import { useAdminResource } from '../../../data/useAdminResource';
import { InvalidTokenError, listEmailTemplates, replayEmail, sendBulkEmail } from '../api';
import type { AdminEmailLogEntry, AdminRegistration, ReplayRefuz } from '../api';
import { fillTemplate, normalizeParticipant } from '../emailAudience';
import { MOD_LABELS } from './etichete';

/** De ce serverul a refuzat rejucarea — în termeni de consecință, nu de cod. */
const MOTIVE_REFUZ: Record<ReplayRefuz, string> = {
  dezabonat: 'S-a dezabonat între timp, deci nu mai e destinatar. Refuzul e corect.',
  destinatar_lipsa:
    'Adresa nu mai corespunde niciunei înscrieri active a ediției — ștearsă sau schimbată între timp.',
  sablon_necunoscut: 'Nu se știe ce șablon a plecat, deci nu se poate reconstrui mesajul.',
  mod_exclus: 'Modul ăsta nu se rejoacă — o reluare ar fi o cerere nouă, nu o reparație.',
  jurnal_lipsa: 'Rândul de jurnal nu mai există.',
  nu_mai_e_in_audienta:
    'S-a înscris între timp la ediția curentă, deci anunțul nu-i mai e util. Refuzul e corect.',
};

/** Textul de rezervă, când șablonul confirmării nu s-a încărcat. */
const CONF_FALLBACK = {
  subiect: 'Confirmare înscriere — Run + Lift',
  text_email:
    'Salut, {prenume}!\n\nÎnscrierea ta la Run + Lift este confirmată. Ne vedem la start!\n\nEchipa Run + Lift',
};

/** Cele trei reparații ale jurnalului: retrimite, rejoacă, trimite confirmarea unui om. */
export const useRetrimiteri = ({ editie, readOnly, onRefresh }: { editie: number; readOnly: boolean; onRefresh: () => void }) => {
  const { token, showToast } = useSesiuneAdmin();
  // Configul publicat — sursa variabilelor de eveniment din șabloane.
  const configPublicat = useEventConfig();
  const [retrimit, setRetrimit] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [rejucatId, setRejucatId] = useState<string | null>(null);
  const { date: templates } = useAdminResource(listEmailTemplates, null);
  const confTpl = templates?.find((t) => t.cheie === 'bulk_participant_confirmare') ?? null;
  const send = useAdminMutation(sendBulkEmail);
  const replay = useAdminMutation(replayEmail);

  const retrimiteEsuate = async (retrimisibile: AdminEmailLogEntry[]) => {
    if (retrimit || retrimisibile.length === 0) return;
    setRetrimit(true);
    try {
      const res = await send(
        token,
        retrimisibile.map((e) => ({ to: e.email, subject: e.subiect, text: e.text_email })),
        {
          audience: retrimisibile[0].audienta === 'asteptare' ? 'asteptare' : 'participanti',
          editie,
        }
      );
      showToast({
        kind: res.failed === 0 ? 'success' : 'error',
        msg:
          res.failed === 0
            ? `Retrimis cu succes către ${res.sent}.`
            : `Retrimise ${res.sent}, tot eșuate ${res.failed}.`,
      });
      onRefresh();
    } catch (err) {
      showToast({
        kind: 'error',
        msg:
          err instanceof InvalidTokenError
            ? 'Sesiune expirată — reautentifică-te.'
            : 'Retrimiterea nu a mers. Încearcă din nou.',
      });
    } finally {
      setRetrimit(false);
    }
  };

  const rejoaca = async (e: AdminEmailLogEntry) => {
    if (rejucatId || readOnly) return;
    setRejucatId(e.id);
    try {
      const res = await replay(token, e.id);
      showToast({
        kind: res.sent > 0 ? 'success' : 'error',
        msg:
          res.sent > 0
            ? `Rejucat prin fluxul de ${MOD_LABELS[res.mod] ?? res.mod} către ${e.email}.`
            : 'Tot eșuat. Vezi motivul în rând.',
      });
      onRefresh();
    } catch (err) {
      if (err instanceof InvalidTokenError) {
        showToast({ kind: 'error', msg: 'Sesiune expirată — reautentifică-te.' });
        return;
      }
      const text = err instanceof Error ? err.message : String(err);
      const motivul = (Object.keys(MOTIVE_REFUZ) as ReplayRefuz[]).find((m) => text.includes(m));
      showToast({
        kind: 'error',
        msg: motivul
          ? MOTIVE_REFUZ[motivul]
          : 'Rejucarea nu a mers. Încearcă din nou.',
      });
      // Un refuz e o informație despre starea de acum, nu un eșec de rețea:
      // reîmprospătăm, ca rândul să reflecte ce a aflat serverul.
      if (motivul) onRefresh();
    } finally {
      setRejucatId(null);
    }
  };

  // Retrimite confirmarea către UN participant, la adresa lui curentă (după ce ai
  // corectat un email greșit). Merge prin modul `admin` (spre deosebire de `confirm`,
  // care are fereastră de 15 min) și apare în jurnal.
  const trimiteConfirmare = async (p: AdminRegistration) => {
    if (sendingId || readOnly) return;
    const tpl = confTpl ?? CONF_FALLBACK;
    const r = normalizeParticipant(p);
    const data = new Date(p.created_at).toLocaleDateString('ro-RO');
    setSendingId(p.id);
    try {
      const res = await send(
        token,
        [
          {
            to: p.email,
            subject: fillTemplate(tpl.subiect, r, data, configPublicat),
            text: fillTemplate(tpl.text_email, r, data, configPublicat),
          },
        ],
        { audience: 'participanti', editie }
      );
      showToast({
        kind: res.sent > 0 ? 'success' : 'error',
        msg:
          res.sent > 0
            ? `Confirmare trimisă către ${p.email}.`
            : 'Nu s-a putut trimite. Verifică adresa și încearcă din nou.',
      });
      onRefresh();
    } catch (err) {
      showToast({
        kind: 'error',
        msg:
          err instanceof InvalidTokenError
            ? 'Sesiune expirată — reautentifică-te.'
            : 'Trimiterea nu a mers. Încearcă din nou.',
      });
    } finally {
      setSendingId(null);
    }
  };

  return { retrimit, sendingId, rejucatId, retrimiteEsuate, rejoaca, trimiteConfirmare };
};
