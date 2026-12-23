import { useState } from 'react';
import type { Panou } from '../data/usePanou';
import { ConectareTelegram } from './ConectareTelegram';
import { StareaPanoului } from './StareaPanoului';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';

export function SetariTelegram({ sursa, faraEmail, spreEmail }: { sursa: Panou; faraEmail: boolean; spreEmail: () => void }) {
  const [eroare, setEroare] = useState<string>();
  const [sigur, setSigur] = useState(false);
  const { panou } = sursa;
  const trimite = async (actiune: 'dash_messages' | 'dash_unlink', date?: object) => {
    setEroare(undefined);
    try { await sursa.trimite(actiune, date); setSigur(false); }
    catch (e) {
      setEroare(e instanceof Error && e.message.includes('group_blocked')
        ? 'Un organizator ți-a oprit accesul în grup, deci Telegramul rămâne conectat. Scrie-i unui organizator.'
        : 'Schimbarea nu a fost salvată. Încearcă din nou.');
    }
  };
  return <section className={kit.sectiune}><h2>Telegram</h2>
    {!panou ? sursa.eroare && <StareaPanoului sursa={sursa} /> : !panou.linked ? <>
      <p>Conectează contul din grup ca să confirmi antrenamentele de aici și să-ți vezi progresul.</p>
      <ConectareTelegram sursa={sursa} text="Conectează Telegram" />
    </> : <>
      <div className={kit.rand}><span>Conectat ca {panou.telegram_name}</span>
        {faraEmail ? <small>Telegram e singura ta cale de intrare. Ca să-l deconectezi, <Button compact variant="link" onClick={spreEmail}>adaugă întâi un email</Button>.</small>
        : <Button compact variant="secondary" size="small" disabled={sursa.ocupat === 'dash_unlink'}
          onClick={() => { if (sigur) void trimite('dash_unlink'); else setSigur(true); }}>{sigur ? 'Sigur deconectezi?' : 'Deconectează Telegram'}</Button>}</div>
      <div className={kit.rand}><span>Mesaje private de la bot<small>Confirmarea și reminderul dinaintea antrenamentului</small></span>
        <Button compact variant="secondary" size="small" role="switch" aria-checked={!!panou.messages} aria-label="Mesaje private de la bot"
          disabled={sursa.ocupat === 'dash_messages'} onClick={() => void trimite('dash_messages', { on: !panou.messages })}>
          {panou.messages ? 'Pornite' : 'Oprite'}</Button></div>
    </>}
    {eroare && <p role="alert" className={kit.eroare}>{eroare}</p>}
  </section>;
}
