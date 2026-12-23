import { useCallback, useEffect, useState } from 'react';
import { replaceGoogleMember } from '../../../shared/lib/googleMember';
import { botLink, openEntry, type EntryReply } from '../../../shared/lib/memberEntry';
import { Sageata } from './Sageata';
import kit from './Kit.module.css';
import formular from './Formular.module.css';

type Stare = Exclude<EntryReply, { status: 'open' }> | { status: 'verifica' | 'eroare' | 'refuzat' };

/**
 * Linkul personal din bot: arată al cui e contul și intră abia după confirmare.
 * `eveniment`: linkul a fost cerut ca să se înscrie, deci după confirmare urmează formularul.
 */
export function IntrareTelegram({ cod, conectat, gata, eveniment = false }: {
  cod: string; conectat?: string; gata: () => void; eveniment?: boolean;
}) {
  const [stare, setStare] = useState<Stare>({ status: 'verifica' });
  const [ocupat, setOcupat] = useState(false);
  const [eroare, setEroare] = useState(false);
  const verifica = useCallback((signal?: AbortSignal) => openEntry(cod, false, signal)
    .then((raspuns) => { if (!signal?.aborted && raspuns.status !== 'open') setStare(raspuns); })
    .catch(() => { if (!signal?.aborted) setStare({ status: 'eroare' }); }), [cod]);
  useEffect(() => {
    const cerere = new AbortController();
    void verifica(cerere.signal);
    return () => cerere.abort();
  }, [verifica]);

  async function intra() {
    setOcupat(true);
    setEroare(false);
    try {
      const raspuns = await openEntry(cod, true);
      if (raspuns.status === 'open') {
        replaceGoogleMember(raspuns);
        // `replace`: „înapoi” din formular nu are de ce să întoarcă la un link consumat.
        if (eveniment) { window.location.replace('/inscriere'); return; }
        gata();
      } else setStare(raspuns);
      setOcupat(false);
    } catch { setEroare(true); setOcupat(false); }
  }

  if (stare.status === 'verifica') return <><h1>Contul meu</h1><p role="status">Se verifică linkul…</p></>;
  if (stare.status === 'eroare') return <><h1>Contul meu</h1>
    <p role="alert">Linkul nu a putut fi verificat. Verifică internetul și încearcă din nou.</p>
    <div className={formular.form}><button type="button" className={kit.principal}
      onClick={() => { setStare({ status: 'verifica' }); void verifica(); }}>Încearcă din nou</button></div></>;
  if (stare.status === 'confirm') return <><h1>Ești {stare.name}?</h1>
    <p>{eveniment ? 'Îți deschidem contul, apoi completezi înscrierea la eveniment. O vezi după aceea în cont.' : 'Linkul din Telegram deschide acest cont pe dispozitivul tău.'}{conectat !== undefined &&
      ` Ești deja conectat aici${conectat && ` ca ${conectat}`}. Sesiunea aceea se va închide.`}</p>
    <div className={formular.form}>
      <button type="button" className={kit.principal} disabled={ocupat} onClick={() => void intra()}>{ocupat ? 'Se deschide…' : eveniment ? 'Da, mergi la înscriere' : 'Da, intră în cont'}</button>
      <button type="button" className={kit.buton} disabled={ocupat} onClick={() => setStare({ status: 'refuzat' })}>Nu sunt eu</button>
    </div>
    {eroare && <p role="alert" className={kit.eroare}>Contul nu a putut fi deschis. Încearcă din nou.</p>}</>;

  const bot = stare.status === 'expired' ? botLink(stare.bot_username, eveniment ? 'eveniment' : 'cont') : undefined;
  return <><h1>{stare.status === 'expired' ? 'Linkul a expirat' : stare.status === 'refuzat' ? 'Nu te-am conectat' : 'Contul nu s-a deschis'}</h1>
    <p role="status">{stare.status === 'expired' ? `Un link merge o singură dată, timp de 10 minute. Scrie ${eveniment ? '/eveniment' : '/cont'} botului ca să primești altul.`
      : stare.status === 'refuzat' ? 'Linkul era pentru alt cont. Cere linkul tău din conversația ta cu botul sau intră cu emailul.'
      : 'Nu mai ești în grupul din Telegram. Scrie-i unui organizator dacă vrei să revii.'}</p>
    <div className={formular.form}>
      {bot && <a className={kit.principal} href={bot}>Cere alt link în Telegram <Sageata /></a>}
      {eveniment ? <a className={kit.buton} href="/inscriere">Mergi la înscriere fără acest cont</a>
        : <button type="button" className={kit.buton} onClick={gata}>Mergi la Contul meu</button>}
    </div></>;
}
