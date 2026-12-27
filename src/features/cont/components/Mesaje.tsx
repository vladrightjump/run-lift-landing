import { useEffect, useRef, useState } from 'react';
import { ziLunaOra, ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import type { MemberMessage } from '../../../shared/lib/member';
import { Button } from '../../../shared/ui/Button';
import { Conversatie } from '../../../shared/ui/Conversatie';
import type { Panou } from '../data/usePanou';
import { FormularMesaj } from './FormularMesaj';
import { Mesaj } from './Mesaj';
import kit from './Kit.module.css';

/** Conversația cu organizatorii, aceeași din Telegram. */
export function Mesaje({ sursa, mesaje }: { sursa: Panou; mesaje: MemberMessage[] }) {
  const [scrie, setScrie] = useState(false);
  const [trimis, setTrimis] = useState(false);
  const sectiune = useRef<HTMLElement>(null);
  // Ce era nou la deschidere rămâne însemnat cât omul e pe pagină, deși serverul știe deja că l-a văzut.
  const [noi, setNoi] = useState<string[]>([]);
  const necitite = mesaje.filter((m) => m.new && !noi.includes(m.id)).map((m) => m.id);
  if (necitite.length) setNoi([...noi, ...necitite]);
  const ultimulNou = mesaje.filter((m) => m.new).at(-1)?.id;

  const vazut = useRef(sursa.trimite);
  useEffect(() => { vazut.current = sursa.trimite; });
  // Văzut înseamnă ajuns pe ecran, nu doar încărcat: organizatorul se bazează pe asta.
  useEffect(() => {
    if (!ultimulNou || !sectiune.current || !('IntersectionObserver' in window)) return;
    const observator = new IntersectionObserver((intrari) => {
      if (!intrari.some((i) => i.isIntersecting)) return;
      observator.disconnect();
      void vazut.current('dash_seen', { upto: ultimulNou }).catch(() => { /* se încearcă din nou la următoarea deschidere */ });
    }, { threshold: 0.5 });
    // Ultimul mesaj, nu secțiunea: o conversație lungă poate începe pe ecran și se termina sub el.
    observator.observe(sectiune.current.querySelector('ol:last-of-type > li:last-child') ?? sectiune.current);
    return () => observator.disconnect();
  }, [ultimulNou]);

  return <section ref={sectiune} className={kit.sectiune}><h2>Mesaje</h2>
    {mesaje.length > 0 ? <Conversatie eticheta="Conversația cu organizatorii" laVedere={4} replici={mesaje.map((m) => ({
      id: m.id, text: m.text, mea: m.author === null, nou: noi.includes(m.id),
      detalii: [m.author ?? 'Tu', ziLunaOra(m.created_at), m.date && `despre ${ziuaSaptamanii(m.date)}, ${ziScurta(m.date)}`].filter(Boolean).join(' · '),
    }))} /> : <p>Ai o întrebare sau ceva de spus? Scrie-le organizatorilor. Răspunsul îl găsești aici și, dacă ai pornit botul, în Telegram.</p>}
    {scrie ? <FormularMesaj sursa={sursa} eticheta="Mesaj pentru organizatori" renunta={() => setScrie(false)}
      trimis={() => { setScrie(false); setTrimis(true); }} />
      : <Button compact variant="secondary" size="small" onClick={() => { setScrie(true); setTrimis(false); }}>Scrie organizatorilor</Button>}
    <Mesaj mesaj={trimis ? { ok: true, text: 'Am trimis mesajul.' } : undefined} />
  </section>;
}
