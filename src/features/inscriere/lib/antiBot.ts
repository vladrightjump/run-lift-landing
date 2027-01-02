import styles from './AntiBot.module.css';
/**
 * Dovezile anti-bot atașate fiecărui submit public: token Turnstile + honeypot +
 * timpul petrecut pe formular. Partajat de `useLaunchForm` și `useRegistration`,
 * ca ambele formulare să aibă exact aceleași apărări.
 *
 * Straturile, în ordinea costului:
 *  1. honeypot — câmp ascuns; un om nu-l vede, deci nu-l completează. Gratis.
 *  2. timp minim pe formular — falsificabil (vine din client), oprește doar botii
 *     naivi. Gratis.
 *  3. Turnstile — singurul strat pe care nu-l poate ocoli un `curl`. Verificat
 *     server-side, în funcția Edge `submit-form`.
 *
 * Toate trei sunt VERIFICATE PE SERVER. Aici doar le colectăm.
 */
import { useEffect, useRef, useState } from 'react';
import { getTurnstileToken, TurnstileError, type Ecran } from '../../../shared/lib/turnstile';
import type { AntiBot } from '../data/api';

/** Numele câmpului-capcană. Plauzibil pentru un bot, irelevant pentru formular. */
export const HONEYPOT_NAME = 'website';

export const TEXT_FARA_LEGATURA =
  'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';

export const TEXT_NETRIMIS = 'Înscrierea nu a putut fi trimisă.';

export const ANTIBOT_MESSAGES = {
  captcha: 'Verificarea anti-bot nu a trecut. Reîncarcă pagina și încearcă din nou.',
  /** Când o nouă încercare ia alt token și păstrează ce e scris în formular. */
  captchaRetry: 'Verificarea anti-bot nu a trecut. Încearcă din nou.',
  /** Script neîncărcat deși browserul se crede online: blocant sau Wi-Fi fără internet, pagina nu poate ști. */
  captchaNeincarcat:
    'Verificarea anti-bot nu s-a putut încărca. Verifică conexiunea sau dezactivează blocantul de reclame, apoi încearcă din nou.',
} as const;

/**
 * Colectorul de dovezi pentru un formular.
 *
 * `hpProps` se întind pe un `<input>` ascuns; `collect()` se apelează la submit
 * și cere un token Turnstile PROASPĂT (token-urile sunt de unică folosință și
 * expiră în ~5 minute — unul luat la montare ar fi deja mort).
 */
export const useAntiBot = () => {
  const [hp, setHp] = useState('');
  // 0, nu `Date.now()`: efectul de mai jos îl pune la montare, iar un apel
  // impur în timpul randării e exact ce interzice regula de puritate.
  const mountedAt = useRef(0);

  // Formularul poate fi reafișat („înscrie altă persoană") fără remount: repornim
  // cronometrul la fiecare golire a capcanei, ca a doua înscriere să nu pară
  // instantanee doar pentru că prima a durat.
  const restart = () => {
    mountedAt.current = Date.now();
    setHp('');
  };

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  const collect = async (ecran?: Ecran): Promise<AntiBot> => {
    // `elapsed` se măsoară ÎNAINTE de await, nu după. Token-ul poate dura
    // secunde, iar dacă între timp formularul e resetat (`restart()` mută
    // `mountedAt` la acum), scăderea de după await ar da aproape zero — și
    // serverul ar respinge o înscriere umană ca `too_fast`.
    const elapsed = Date.now() - mountedAt.current;
    return { token: await getTurnstileToken(ecran), hp, elapsed };
  };

  const hpProps = {
    name: HONEYPOT_NAME,
    value: hp,
    onChange: (e: { target: { value: string } }) => setHp(e.target.value),
    tabIndex: -1,
    autoComplete: 'off',
    'aria-hidden': true as const,
    className: styles.honeypot,
  };

  return { collect, hpProps, restart };
};

/** Verificarea oprită în browser. Fără internet sau fără răspuns la timp nu e vina unui blocant. */
export const antiBotErrorMessage = (err: unknown): string => {
  const cauza = err instanceof TurnstileError ? err.cauza : 'provocare';
  if (cauza === 'fara-ecran') return TEXT_NETRIMIS;
  if (!navigator.onLine || cauza === 'fara-raspuns') return TEXT_FARA_LEGATURA;
  return cauza === 'refuzat' ? ANTIBOT_MESSAGES.captchaNeincarcat : ANTIBOT_MESSAGES.captchaRetry;
};

/** Dovezi refuzate de server. Capcana completată rămâne așa până la reîncărcare; restul se reia cu alt token. */
export const botRejectedMessage = (hp: string): string =>
  hp.trim() ? ANTIBOT_MESSAGES.captcha : ANTIBOT_MESSAGES.captchaRetry;
