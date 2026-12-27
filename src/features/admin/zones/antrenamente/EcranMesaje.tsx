import { useState, type FormEvent } from 'react';
import { EFORTURI } from '../../../../shared/lib/feedback';
import { cuDe, ziLunaOra, ziScurta, ziuaSaptamanii } from '../../../../shared/lib/formatare';
import { MAX_MESAJ } from '../../../../shared/lib/mesaje';
import { useCerere } from '../../../../shared/lib/useCerere';
import { Button } from '../../../../shared/ui/Button';
import { Conversatie } from '../../../../shared/ui/Conversatie';
import { TextareaField } from '../../../../shared/ui/Field';
import adminStyles from '../../components/AdminStyles.module.css';
import { Bife, cale, comuta } from './BifeOameni';
import { asteaptaRaspuns, nuCereRaspuns, trimiteMesaj, useMesaje, type MesajMembru, type OmCuMesaje } from './mesajeApi';
import sharedSala from './SalaStyles.module.css';
import styles from './RaspunsuriMembri.module.css';
import { useSalvare } from './useSalvare';

const ERORI = { message_unreachable: 'Nu a plecat la nimeni: cineva a oprit între timp botul sau a plecat din grup și nu are cont. Verifică oamenii și trimite din nou.' };
const ultimul = (om: OmCuMesaje) => om.messages.at(-1)!.created_at;
const ajunge = (om: OmCuMesaje) => om.telegram || om.account;

/** Ce știm despre un mesaj: de unde a venit sau unde a ajuns. */
const detalii = (m: MesajMembru) => [
  m.author, ziLunaOra(m.created_at),
  ...(m.author === null ? [
    m.telegram ? 'din Telegram' : 'din cont',
    m.date && `despre ${ziuaSaptamanii(m.date)}, ${ziScurta(m.date)}${m.effort ? ` (${EFORTURI[m.effort - 1]})` : ''}`,
  ] : [
    !m.telegram ? 'doar în cont' : m.unsure ? 'nu știm dacă a ajuns pe Telegram' : m.delivered === null ? 'pleacă pe Telegram' : m.delivered ? 'ajuns pe Telegram' : 'n-a ajuns pe Telegram',
    m.seen && 'văzut în cont',
  ]),
].filter(Boolean).join(' · ');

/** Conversațiile private cu membrii, cele care așteaptă răspuns primele. */
export function EcranMesaje() {
  const { date, eroare, reincarca, asteapta } = useMesaje();
  const [nou, setNou] = useState(false);
  if (!date) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Mesajele nu au putut fi încărcate.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă mesajele…</p>;
  const conversatii = date.filter((om) => om.messages.length)
    .sort((a, b) => Number(asteaptaRaspuns(b)) - Number(asteaptaRaspuns(a)) || ultimul(b).localeCompare(ultimul(a)));
  return <section className={styles.pagina} aria-labelledby="admin-mesaje-titlu">
    <h2 id="admin-mesaje-titlu" className={sharedSala['admin-sala-titlu']}>Conversații</h2>
    <p>Fiecare membru are o singură conversație, aceeași în Telegram și în contul lui. O văd toți organizatorii. Ceilalți membri nu o văd.</p>
    {nou ? <MesajNou oameni={date} dupa={reincarca} inchide={() => setNou(false)} />
      : <div className={styles.actiuni}><Button compact data-css="admin-btn-accent" onClick={() => setNou(true)}>Mesaj nou</Button></div>}
    {conversatii.length ? <p role="status">{asteapta === 0 ? 'Nimeni nu așteaptă răspuns.' : asteapta === 1 ? 'Un membru așteaptă răspuns.' : `${cuDe(asteapta, 'membri')} așteaptă răspuns.`}</p>
      : <p>Niciun mesaj încă. Membrii vă scriu din cont sau cu /scrie în bot. Îi puteți invita în grup cu /mesaje_grup.</p>}
    {conversatii.map((om) => <CuMembrul key={om.id} om={om} dupa={reincarca} />)}
  </section>;
}

function useTrimitere(dupa: () => Promise<unknown>) {
  const cerere = useCerere();
  const { ocupat, problema, salveaza } = useSalvare(trimiteMesaj, dupa, ERORI);
  const trimite = async (event: FormEvent<HTMLFormElement>, oameni: string[], panaLa: string | null) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('mesaj')).trim();
    if (!text || !oameni.length || !await salveaza(oameni.length === 1 ? 'Mesaj trimis.' : `Mesaj trimis la ${cuDe(oameni.length, 'oameni')}.`,
      cerere.id(text, ...oameni), oameni, text, panaLa)) return false;
    cerere.gata();
    return true;
  };
  return { ocupat, problema, trimite };
}

function MesajNou({ oameni, dupa, inchide }: { oameni: OmCuMesaje[]; dupa: () => Promise<unknown>; inchide: () => void }) {
  const { ocupat, problema, trimite } = useTrimitere(dupa);
  const [alesi, setAlesi] = useState<string[]>([]);
  const deAles = oameni.filter(ajunge);
  // Cine a plecat sau a oprit botul între timp iese singur din alegere.
  const bifati = alesi.filter((id) => deAles.some((o) => o.id === id));
  return <article className={styles.om}>
    <h3>Mesaj nou</h3>
    <p>Fiecare îl primește separat, în privat, cu numele tău. Poate ajunge la {deAles.length} din {cuDe(oameni.length, 'oameni')}.</p>
    <Bife oameni={oameni} bifati={bifati} ocupat={ocupat} onSchimba={(id) => setAlesi(comuta(bifati, id))} blocat={(o) => ajunge(o) ? undefined : cale(o)} />
    {bifati.length < deAles.length && <div className={styles.actiuni}><Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat}
      onClick={() => setAlesi(deAles.map((o) => o.id))}>Bifează-i pe toți</Button></div>}
    <form onSubmit={(e) => void trimite(e, bifati, null).then((gata) => { if (gata) inchide(); })}>
      <TextareaField label="Mesajul" name="mesaj" rows={4} maxLength={MAX_MESAJ} required />
      {problema && <p role="alert">{problema}</p>}
      <div className={styles.actiuni}>
        <Button compact type="submit" data-css="admin-btn-accent" disabled={ocupat || !bifati.length}>
          {ocupat ? 'Se trimite…' : !bifati.length ? 'Bifează cel puțin un om' : bifati.length === 1 ? 'Trimite' : `Trimite la ${cuDe(bifati.length, 'oameni')}`}</Button>
        <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={inchide}>Renunță</Button>
      </div>
    </form>
  </article>;
}

function CuMembrul({ om, dupa }: { om: OmCuMesaje; dupa: () => Promise<unknown> }) {
  const { ocupat, problema, trimite } = useTrimitere(dupa);
  const inchidere = useSalvare(nuCereRaspuns, dupa, {});
  // Ultimul lui mesaj la deschiderea formularului: ce scrie între timp așteaptă mai departe.
  const [raspunde, setRaspunde] = useState<{ panaLa: string | null }>();
  const ultimulLui = om.messages.filter((m) => m.author === null).at(-1)?.id ?? null;
  const asteapta = asteaptaRaspuns(om);
  const poate = ajunge(om) || (om.recent && !!ultimulLui);
  return <article className={styles.om} aria-label={om.name}>
    <h3>{om.name}{asteapta && <small> · așteaptă răspuns</small>}</h3>
    <Conversatie eticheta={`Conversația cu ${om.name}`} replici={om.messages.map((m) => ({ id: m.id, text: m.text, mea: m.author !== null, detalii: detalii(m) }))} />
    {inchidere.problema && <p role="alert">{inchidere.problema}</p>}
    {raspunde ? <form onSubmit={(e) => void trimite(e, [om.id], raspunde.panaLa).then((gata) => { if (gata) setRaspunde(undefined); })}>
      <TextareaField label={`Mesaj pentru ${om.name}`} name="mesaj" rows={3} maxLength={MAX_MESAJ} required autoFocus
        hint={`Îl primește ${om.telegram || !om.recent ? cale(om) : om.account ? 'pe Telegram și în cont' : 'pe Telegram'}, cu numele tău.`} />
      {raspunde.panaLa !== ultimulLui && <p role="status">{om.name} a mai scris între timp. Răspunsul acesta nu închide și mesajul nou.</p>}
      {problema && <p role="alert">{problema}</p>}
      <div className={styles.actiuni}>
        <Button compact type="submit" data-css="admin-btn-accent" disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Trimite'}</Button>
        <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => setRaspunde(undefined)}>Renunță</Button>
      </div>
    </form> : <div className={styles.actiuni}>
      {poate ? <Button compact variant="ghost" data-css="admin-btn-ghost" aria-label={`${asteapta ? 'Răspunde' : 'Scrie'}: ${om.name}`} onClick={() => setRaspunde({ panaLa: ultimulLui })}>{asteapta ? 'Răspunde' : 'Scrie'}</Button>
        : <p>Nu mai are pe unde să primească un răspuns: a oprit botul sau a plecat din grup și nu are cont.</p>}
      {asteapta && <Button compact variant="ghost" data-css="admin-btn-ghost" aria-label={`Nu cere răspuns: ${om.name}`} disabled={inchidere.ocupat}
        onClick={() => void inchidere.salveaza('Conversația nu mai așteaptă răspuns.', ultimulLui!)}>Nu cere răspuns</Button>}
    </div>}
  </article>;
}
