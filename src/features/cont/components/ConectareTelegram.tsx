import { useState } from 'react';
import type { Panou } from '../data/usePanou';
import kit from './Kit.module.css';

/**
 * Pasul 1 cere codul, pasul 2 deschide botul. Sunt doi pași fiindcă un telefon blochează o
 * filă deschisă după o cerere; pagina află singură de legătură la întoarcerea din Telegram.
 */
export function ConectareTelegram({ sursa, text }: { sursa: Panou; text: string }) {
  const [adresa, setAdresa] = useState<string>();
  const [eroare, setEroare] = useState(false);
  const cere = async () => {
    setEroare(false);
    try {
      const { link } = await sursa.trimite('dash_link');
      const bot = link?.bot_username?.replace(/^@/, '') ?? '';
      if (!link || !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot)) throw new Error('invalid_link');
      setAdresa(`https://t.me/${bot}?start=cont_${link.code}`);
    } catch { setEroare(true); }
  };
  if (adresa) return <>
    <a className={kit.principal} href={adresa} target="_blank" rel="noreferrer">Deschide Telegram și confirmă ↗</a>
    <p>Apasă Start în bot, confirmă contul, apoi revino aici. Linkul e valabil 15 minute.</p>
  </>;
  return <>
    <button type="button" className={kit.principal} disabled={sursa.ocupat === 'dash_link'} onClick={() => void cere()}>
      {sursa.ocupat === 'dash_link' ? 'Se pregătește…' : text}</button>
    {eroare && <p role="alert" className={kit.eroare}>Linkul nu a putut fi creat. Încearcă din nou.</p>}
  </>;
}
