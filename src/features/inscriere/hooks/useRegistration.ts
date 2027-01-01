import { googleMembers, profilesEnabled } from '../../../shared/lib/memberAccess';
import { memberLogin } from '../../../shared/lib/memberLogin';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { isBackendConfigured } from '../../../shared/lib/config';
import { useEventConfig, useEditionDates } from '../../../shared/lib/useEventConfig';
import { submitRegistration, submitWaitlist, isDuplicateError, isWaitlistFullError, isEventFullError, isRegistrationClosedError, isBotRejectedError, isAlreadyOnWaitlistError } from '../data/api';
import { isTimeoutError, isAbortError, isNetworkOrCspError, SubmitHttpError } from '../../../shared/lib/errors';
import type { AntiBot, PublicStats } from '../data/api';
import { logClientError } from '../../../shared/lib/monitoring';
import { useAntiBot, ANTIBOT_MESSAGES } from '../lib/antiBot';
import { isTurnstileError, TurnstileError } from '../../../shared/lib/turnstile';
import {
  validate,
  errorMessage,
  firstErrorField,
  dataNasteriiError,
  numeComplet,
} from '../../../shared/lib/validation';
import type { FieldName, FieldErrors, FormData } from '../../../shared/lib/validation';
import { rememberMySignup } from '../lib/mySignups';
import type { ToastKind } from '../../../shared/lib/useToast';
import { TEXT_DECONECTAT, useCiorna, type Ciorna } from './useCiorna';

type Phase = 'form' | 'loading' | 'success' | 'error';

/** Landing-ul ține două formulare pe același hook: secțiunea din pagină și cel din fereastră. */
export type Suprafata = 'sectiune' | 'formular';

const MIN_LOADING_MS = 700;
const SIM_LOADING_MS = 1800;
const delay = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

const TEXT_EMAIL_DUBLAT = 'Există deja o înscriere cu acest email.';
const TEXT_DEJA_PE_LISTA = 'Ești deja pe lista de așteptare cu acest email.';
const TEXT_INSCRIERI_INCHISE = 'Înscrierile s-au închis.';
export const TEXT_FARA_LEGATURA =
  'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';

/**
 * O trimitere refuzată, nu una care n-a ajuns: textul ei stă și pe ecranul care rămâne,
 * iar `fel` spune ce se poate face de acolo.
 */
export type Refuz = { mesaj: string; fel: 'email' | 'inchis' | 'antibot' };
type Esec = Refuz | { mesaj: string; fel?: undefined };

/** Verificarea oprită în browser. Fără internet sau fără răspuns la timp nu e vina unui blocant. */
const esecVerificare = (err: unknown): Esec => {
  const cauza = err instanceof TurnstileError ? err.cauza : 'provocare';
  if (!navigator.onLine || cauza === 'fara-raspuns') return { mesaj: TEXT_FARA_LEGATURA };
  return { mesaj: cauza === 'refuzat' ? ANTIBOT_MESSAGES.captchaNeincarcat : ANTIBOT_MESSAGES.captchaRetry, fel: 'antibot' };
};

/** Dovezi refuzate de server. Capcana completată rămâne așa până la reîncărcare; restul se reia cu alt token. */
const esecRespins = (hp: string): Esec =>
  ({ mesaj: hp.trim() ? ANTIBOT_MESSAGES.captcha : ANTIBOT_MESSAGES.captchaRetry, fel: 'antibot' });

/**
 * Ce se spune pentru un submit eșuat. Stă aici, nu inline în `catch`, fiindcă sunt
 * DOUĂ căi care pot pica din aceleași motive — înscrierea normală și comutarea
 * automată pe lista de așteptare — iar când clasificarea era duplicată, a doua a
 * rămas în urmă și dădea „Înscrierea nu a putut fi trimisă" pentru un captcha
 * blocat.
 */
const esecPentru = (err: unknown, hp: string): Esec =>
  isTimeoutError(err)
    ? { mesaj: 'Serverul răspunde greu. Încearcă din nou.' }
    : isAlreadyOnWaitlistError(err)
    ? { mesaj: TEXT_DEJA_PE_LISTA, fel: 'email' }
    : isDuplicateError(err)
    ? { mesaj: TEXT_EMAIL_DUBLAT, fel: 'email' }
    : isRegistrationClosedError(err)
    ? { mesaj: TEXT_INSCRIERI_INCHISE, fel: 'inchis' }
    : isTurnstileError(err)
    ? esecVerificare(err)
    : isBotRejectedError(err)
    ? esecRespins(hp)
    : isNetworkOrCspError(err)
    ? { mesaj: 'Conexiune blocată sau indisponibilă. Reîncearcă.' }
    : { mesaj: 'Înscrierea nu a putut fi trimisă.' };

type Params = {
  stats: PublicStats | null;
  now: number;
  showToast: (kind: ToastKind, msg: string) => void;
};

/**
 * Toată logica de înscriere a landing-ului: starea formularului, sloturile/derivatele
 * (din `stats` + `now`), mașina de stări `form → loading → success/error` și trimiterea
 * (înscriere sau listă de așteptare). Prezentarea stă în `RegistrationSection`.
 */
export const useRegistration = ({ stats, now, showToast }: Params) => {
  const submitRegistrationMutation = useMutation({ mutationFn: (args: Parameters<typeof submitRegistration>) => submitRegistration(...args), networkMode: 'always' });
  const submitWaitlistMutation = useMutation({ mutationFn: (args: Parameters<typeof submitWaitlist>) => submitWaitlist(...args), networkMode: 'always' });

  const client = useQueryClient();
  /** Se încheie când se încheie cererea, și dacă pică. */
  const refreshStats = () => {
    void client.cancelQueries({ queryKey: ['public', 'stats'] });
    return client.invalidateQueries({ queryKey: ['public', 'stats'] });
  };
  const config = useEventConfig();
  const { EVENT_END_DATE, REGISTRATION_DEADLINE } = useEditionDates();
  const [phase, setPhase] = useState<Phase>('form');
  const [errors, setErrors] = useState<FieldErrors>({});
  /** Formularul pentru care sunt `errors`: semnele roșii apar doar în el. */
  const [trimisDin, setTrimisDin] = useState<Suprafata>();
  /**
   * Formularul în care panoul care răspunde la o apăsare trimisă trebuie adus în vedere, o singură
   * dată. Altfel o reîmprospătare a locurilor ar muta pagina de sub cine citește.
   */
  const [deAdus, setDeAdus] = useState<{ din?: Suprafata; cerereIncheiata?: boolean }>();
  const [dateErrMsg, setDateErrMsg] = useState('Introdu data nașterii.');
  const [activation, setActivation] = useState<{email:string; first:string; last:string; sent:Promise<boolean>}>();
  /** Înscrierea a fost legată de contul conectat, deci se vede în el. */
  const [inAccount, setInAccount] = useState(false);
  const [confirmName, setConfirmName] = useState('atlet');
  const [submittedAsWaitlist, setSubmittedAsWaitlist] = useState(false);
  const [wlFull, setWlFull] = useState(false);
  /** Setat când eșecul de pe ecran e un refuz, nu o trimitere care n-a ajuns. */
  const [refuz, setRefuz] = useState<Refuz>();
  const [sessionSignups, setSessionSignups] = useState(0);
  const { ciorna, scris, contAreLoc, contEmail, deconectat, pune, citireNoua, urmeazaContul, goleste } = useCiorna();

  const submittingRef = useRef(false);
  const antiBot = useAntiBot();
  const timersRef = useRef<number[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!stats) return;
    setSessionSignups(0);
  }, [stats]);

  // Fraza stă și deasupra câmpurilor, dar de unde e omul în pagină poate să nu se vadă.
  const anuntaDeconectarea = useEffectEvent(() => showToast('error', TEXT_DECONECTAT));
  useEffect(() => {
    if (deconectat) anuntaDeconectarea();
  }, [deconectat]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      abortRef.current?.abort();
    };
  }, []);

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const slots = useMemo(() => {
    const base = stats?.count ?? config.slots.occupiedFallback;
    const occupied = Math.min(config.slots.total, base + sessionSignups);
    return { occupied, remaining: config.slots.total - occupied };
  }, [stats, sessionSignups, config.slots.total, config.slots.occupiedFallback]);

  const isEventEnded = now > EVENT_END_DATE.getTime();
  const isRegClosed = now > REGISTRATION_DEADLINE.getTime();
  const isSoldOut = slots.remaining <= 0;
  const waitlistCount = stats?.waitlist ?? 0;
  const isWaitlistFull = wlFull || waitlistCount >= config.slots.waitlist;
  const waitlistMode = isSoldOut && !isWaitlistFull;
  const waitlistLeft = Math.max(0, config.slots.waitlist - waitlistCount);
  const showForm =
    phase === 'form' && !isEventEnded && !isRegClosed && !(isSoldOut && isWaitlistFull);
  const closedReason: 'ended' | 'reg' | 'full' | null =
    phase !== 'form'
      ? null
      : isEventEnded
      ? 'ended'
      : isRegClosed
      ? 'reg'
      : isSoldOut && isWaitlistFull
      ? 'full'
      : null;
  // Cererea s-a încheiat fără să aducă panoul „plin”: semnul nu mai așteaptă. Când panoul e pe
  // ecran, îl consumă el, deci unul venit chiar cu răspunsul apucă să fie adus.
  if (deAdus?.cerereIncheiata && closedReason !== 'full') setDeAdus(undefined);

  /** Ce se scrie într-un formular: intră în ciornă și șterge semnul roșu al câmpului. */
  const scrie = <K extends keyof Ciorna>(name: K, valoare: Ciorna[K]) => {
    pune(name, valoare);
    setDeAdus(undefined);
    setErrors((prev) => {
      if (name === 'account' || !prev[name as FieldName]) return prev;
      const next = { ...prev };
      delete next[name as FieldName];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>, din?: Suprafata) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const asWaitlist = isSoldOut && !isWaitlistFull;
    // Formularul care a trimis: landing-ul ține două pe același hook (pagină și fereastră).
    setTrimisDin(din);
    const form = e.currentTarget;
    const fd = new window.FormData(form);
    const data: FormData = {
      nume: String(fd.get('nume') ?? '').trim(),
      prenume: String(fd.get('prenume') ?? '').trim(),
      telefon: String(fd.get('telefon') ?? '').trim(),
      email: String(fd.get('email') ?? '').trim(),
      dataNasterii: String(fd.get('dataNasterii') ?? '').trim(),
      acord: !!fd.get('acord'),
    };

    // Ce stă în formular fără să fi trecut prin `onChange` intră acum în ciornă, ca să nu
    // se piardă dacă trimiterea eșuează. Ce e neschimbat rămâne al cui era.
    for (const nume of ['nume', 'prenume', 'telefon', 'email'] as const) {
      const inCamp = String(fd.get(nume) ?? '');
      if (inCamp !== (ciorna[nume] ?? '')) pune(nume, inCamp);
    }
    if (!!fd.get('acord') !== !!ciorna.acord) pune('acord', !!fd.get('acord'));
    // Cine e conectat nu are alegerea în formular, deci cea de dinainte rămâne.
    if (form.querySelector('[name="account"]')) pune('account', fd.get('account') === 'create' ? 'create' : 'guest');

    const activate = profilesEnabled && fd.get('account') === 'create';
    const errs = validate(data, config.start);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      if (errs.dataNasterii) {
        setDateErrMsg(
          dataNasteriiError(data.dataNasterii, config.start) ?? 'Data nașterii nu e validă.'
        );
      }
      showToast('error', errorMessage(errs));
      const bad = firstErrorField(errs);
      // Data nașterii trimite un câmp ascuns; focusul merge pe cel vizibil, marcat cu `data-camp`.
      const camp = bad && form.querySelector<HTMLInputElement>(`[name="${bad}"]:not([type="hidden"]), [data-camp="${bad}"]`);
      if (camp) {
        // La mijlocul ecranului: pentru `focus()`, un câmp de sub bara de sus e deja „la vedere”.
        camp.focus({ preventScroll: true });
        camp.scrollIntoView?.({ block: 'center' });
      }
      return;
    }

    setErrors({});
    setPhase('loading');
    submittingRef.current = true;
    // Prenumele e acum un câmp, nu primul cuvânt dintr-un „nume complet".
    // Ghicitul de dinainte dădea „Salut, Popescu" pentru oricine își scria
    // numele de familie primul, și numele întreg pentru cine scria doar un
    // cuvânt.
    const firstName = data.prenume || 'atlet';
    const startedAt = Date.now();

    const enforceMin = async () => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_LOADING_MS) await delay(MIN_LOADING_MS - elapsed);
    };

    const finishSuccess = (linked = false, wasWaitlist = asWaitlist) => {
      if (activate) {
        // Do not roll back an accepted registration if the OTP service is unavailable.
        const requestCode = async () => {
          if (googleMembers) { await memberLogin('register', data.email); return true; }
          const { memberAuth, sendCode } = await import('../../../shared/lib/member');
          if ((await memberAuth().getSession()).data.session) return false;
          await sendCode(data.email);
          return true;
        };
        const sent = requestCode().catch(() => false);
        setActivation({email:data.email, first:data.prenume, last:data.nume, sent});
      }
      setInAccount(linked);
      setConfirmName(firstName);
      setSubmittedAsWaitlist(wasWaitlist);
      if (!wasWaitlist) {
        setSessionSignups((n) => n + 1);
        rememberMySignup(numeComplet(data));
      }
      if (isBackendConfigured()) refreshStats();
      goleste();
      setPhase('success');
      submittingRef.current = false;
      showToast('success', wasWaitlist ? 'Ai fost adăugat pe lista de așteptare!' : 'Înscrierea a fost trimisă!');
    };

    /** Lista s-a umplut chiar acum. Panoul „plin” poate veni abia cu statisticile cerute aici, deci semnul ține cât cererea lor. */
    const listaPlina = (mesaj: string) => {
      const semn = { din };
      setDeAdus(semn);
      setWlFull(true);
      void refreshStats().then(() => setDeAdus((acum) => (acum === semn ? { din, cerereIncheiata: true } : acum)));
      setPhase('form');
      submittingRef.current = false;
      showToast('error', mesaj);
    };

    const finishError = (esec: Esec) => {
      setDeAdus({ din });
      setRefuz(esec.fel ? esec : undefined);
      setPhase('error');
      submittingRef.current = false;
      showToast('error', esec.mesaj);
    };

    if (!isBackendConfigured()) {
      if (import.meta.env.DEV) {
        scheduleTimer(async () => {
          await enforceMin();
          finishSuccess();
        }, SIM_LOADING_MS);
      } else {
        scheduleTimer(async () => {
          await enforceMin();
          finishError({ mesaj: 'Înscrierea nu poate fi trimisă momentan.' });
        }, 300);
      }
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    // Token-ul Turnstile se cere ACUM, nu la montarea formularului: e de unică
    // folosință și expiră în ~5 minute, deci unul luat mai devreme ar fi mort
    // pentru cineva care completează pe îndelete.
    let proofs: AntiBot;
    try {
      proofs = await antiBot.collect();
    } catch (err) {
      await enforceMin();
      logClientError('antibot:registration', err);
      finishError(esecVerificare(err));
      return;
    }

    try {
      // Emailul de confirmare al înscrierii îl trimite funcția Edge, imediat după insert.
      const { linked } = await (asWaitlist ? submitWaitlistMutation : submitRegistrationMutation)
        .mutateAsync([data, proofs, controller.signal]);
      await enforceMin();
      finishSuccess(linked);
    } catch (err) {
      if (isAbortError(err)) return;
      await enforceMin();
      if (asWaitlist && isWaitlistFullError(err)) {
        listaPlina('Lista de așteptare tocmai s-a umplut.');
        return;
      }
      // Serverul a închis înscrierile (termen trecut sau eveniment nepublicat) —
      // clientul putea avea ceasul în urmă. Nu e o eroare de raportat.
      if (isRegistrationClosedError(err)) {
        finishError(esecPentru(err, proofs.hp));
        return;
      }
      // Locurile s-au ocupat între timp (numărătoarea din client era stale): serverul
      // a respins înscrierea. Comutăm automat pe lista de așteptare, dacă mai e loc.
      if (!asWaitlist && isEventFullError(err)) {
        try {
          // Token nou: cel folosit la înscriere s-a consumat la prima cerere.
          const { linked } = await submitWaitlistMutation.mutateAsync([data, await antiBot.collect(), controller.signal]);
          finishSuccess(linked, true);
          return;
        } catch (wlErr) {
          if (isAbortError(wlErr)) return;
          if (isWaitlistFullError(wlErr)) {
            listaPlina('Locurile și lista de așteptare s-au ocupat.');
            return;
          }
          logClientError('waitlist', wlErr, {
            status: wlErr instanceof SubmitHttpError ? wlErr.status : undefined,
          });
          // Aceeași clasificare ca pe calea principală. Ramura asta își cere un
          // token NOU (cel dintâi s-a consumat), deci poate pica din exact
          // aceleași motive anti-bot — iar un mesaj generic ar trimite omul să
          // reîncerce la nesfârșit în loc să-i spună să oprească blocantul.
          finishError(esecPentru(wlErr, proofs.hp));
          return;
        }
      }
      logClientError(asWaitlist ? 'waitlist' : 'registration', err, {
        status: err instanceof SubmitHttpError ? err.status : undefined,
      });
      finishError(esecPentru(err, proofs.hp));
    }
  };

  // Se cheamă din confirmare. Ciorna s-a golit deja la succes, deci formularul revine gol.
  const resetForm = () => {
    setActivation(undefined);
    setErrors({});
    setPhase('form');
    // Cronometrul „timp pe formular" repornește: a doua înscriere din aceeași
    // sesiune nu trebuie să pară instantanee doar fiindcă prima a durat.
    antiBot.restart();
  };

  return {
    phase,
    setPhase,
    errors,
    setErrors,
    trimisDin,
    deAdus,
    adus: () => setDeAdus(undefined),
    dateErrMsg,
    activation,
    inAccount,
    confirmName,
    submittedAsWaitlist,
    refuz,
    ciorna,
    scris,
    scrie,
    contAreLoc,
    contEmail,
    deconectat,
    citireNoua,
    urmeazaContul,
    slots,
    isSoldOut,
    isWaitlistFull,
    waitlistMode,
    waitlistLeft,
    showForm,
    closedReason,
    handleSubmit,
    resetForm,
    hpProps: antiBot.hpProps,
  };
};
