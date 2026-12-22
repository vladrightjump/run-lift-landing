import { useState } from 'react';
import { useNow } from '../../../shared/lib/useNow';
import type { Panou } from '../data/usePanou';
import kit from './Kit.module.css';

/**
 * Pasul 1 cere codul, pasul 2 deschide botul. Sunt doi pași fiindcă un telefon blochează o
 * filă deschisă după o cerere; pagina află singură de legătură la întoarcerea din Telegram.
 */
export function ConectareTelegram({ sursa, text }: { sursa: Panou; text: string }) {
  const [eroare, setEroare] = useState(false);
  const acum = useNow(30_000);
  const ocupat = sursa.ocupat === 'dash_link';
  const cere = async () => {
    setEroare(false);
    try { await sursa.cereLink(); } catch { setEroare(true); }
  };
  if (sursa.link && sursa.link.expira > acum) return <>
    <a className={kit.principal} href={sursa.link.adresa} target="_blank" rel="noreferrer">Deschide Telegram și confirmă ↗</a>
    <p>Apasă Start în bot, confirmă contul, apoi revino aici. Linkul e valabil 15 minute.</p>
    <button type="button" className={kit.legatura} disabled={ocupat} onClick={() => void cere()}>Cere alt link</button>
  </>;
  return <>
    {sursa.link && <p role="status">Linkul a expirat. Cere altul.</p>}
    <button type="button" className={kit.principal} disabled={ocupat} onClick={() => void cere()}>
      {ocupat ? 'Se pregătește…' : text}</button>
    {eroare && <p role="alert" className={kit.eroare}>Linkul nu a putut fi creat. Încearcă din nou.</p>}
  </>;
}
