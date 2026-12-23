import { useEffect, useEffectEvent, useState } from 'react';
import { useNow } from '../../../shared/lib/useNow';
import { linkValabil, type Panou } from '../data/usePanou';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';

/**
 * O singură apăsare deschide botul. Codul se cere dinainte, la afișare, fiindcă un telefon
 * deschide aplicația Telegram numai dintr-un link apăsat direct, nu după o cerere.
 */
export function ConectareTelegram({ sursa, text }: { sursa: Panou; text: string }) {
  const [eroare, setEroare] = useState(false);
  const acum = useNow(30_000);
  const ocupat = sursa.ocupat === 'dash_link';
  const valabil = linkValabil(sursa.link, acum);
  const pregateste = useEffectEvent(() => { sursa.cereLink().catch(() => { /* rămâne butonul de mână */ }); });
  useEffect(() => {
    if (!valabil && !sursa.linkEsuat) pregateste();
  }, [valabil, sursa.linkEsuat]);
  const cere = async () => {
    setEroare(false);
    try { await sursa.cereLink(); } catch { setEroare(true); }
  };
  if (valabil) return <>
    <Button compact size="large" href={sursa.link!.adresa} target="_blank" rel="noreferrer" onClick={sursa.linkApasat}>{text}</Button>
    <p>{sursa.link!.apasat ? 'Aștept confirmarea din Telegram. Apasă Start în josul conversației cu botul, confirmă contul, apoi revino aici.'
      : 'Se deschide Telegram: apasă Start în josul conversației, confirmă contul, apoi revino aici.'}</p>
    {sursa.link!.apasat && <Button compact variant="link" disabled={ocupat} onClick={() => void cere()}>Cere alt link</Button>}
  </>;
  return <>
    <Button compact size="large" disabled={ocupat} onClick={() => void cere()}>{text}</Button>
    {eroare && <p role="alert" className={kit.eroare}>Linkul nu a putut fi creat. Încearcă din nou.</p>}
  </>;
}
