import { useState } from 'react';
import { ziScurta, ziuaSaptamanii } from '../../../../shared/lib/formatare';
import { Button } from '../../../../shared/ui/Button';
import { GrupRadio } from '../../../../shared/ui/GrupRadio';
import adminStyles from '../../components/AdminStyles.module.css';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import { incarcaIntrebari, intreabaAcum, salveazaAutomat, type Intrebari } from './dupaAntrenamentApi';
import styles from './RaspunsuriMembri.module.css';

type Om = Intrebari['people'][number];
type Mod = 'oprit' | 'toti' | 'alesi';

const MODURI: { valoare: Mod; eticheta: string; descriere: string }[] = [
  { valoare: 'oprit', eticheta: 'Nu întreba singur', descriere: 'Întrebi doar tu, mai jos, când vrei.' },
  { valoare: 'toti', eticheta: 'Pe toți cei care au venit', descriere: 'După fiecare antrenament, la două ore de la start; seara târziu, a doua zi la 08:30.' },
  { valoare: 'alesi', eticheta: 'Doar pe cine aleg', descriere: 'La aceeași oră, dar numai pe oamenii bifați, dacă au venit.' },
];
const cale = (om: Om) => om.telegram && om.account ? 'pe Telegram și în cont' : om.telegram ? 'pe Telegram' : om.account ? 'în cont'
  : 'nu-i ajunge: n-a deschis botul și nu are cont';
const comuta = (lista: string[], id: string) => lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];

/** Pe cine întreabă botul cum a fost: singur, după fiecare antrenament, sau acum, la un antrenament ales. */
export function IntreabaOamenii() {
  const { date, eroare, reincarca } = useAdminResource(incarcaIntrebari, undefined, { queryKey: ['antrenamente', 'intrebari'] });
  if (!date) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Setările întrebării nu au putut fi încărcate.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă setările…</p>;
  const ajunge = date.people.filter((o) => o.telegram || o.account).length;
  return <>
    {!date.bot_on && <div className={adminStyles['admin-banner']}><p>Botul e oprit din „Setări bot”, deci nu întreabă singur și nu trimite mesaje. Pe cine întrebi tu acum vede întrebarea doar în cont.</p></div>}
    <p>Întrebarea poate ajunge la {ajunge} din {date.people.length} membri. Ceilalți trebuie să deschidă o dată botul sau să-și facă un cont legat de grup.</p>
    <Automat date={date} dupa={reincarca} />
    <article className={styles.om}>
      <h3>Întreabă acum</h3>
      {date.trainings.length ? date.trainings.map((a) => <LaAntrenament key={a.id} antrenament={a} oameni={date.people} dupa={reincarca} />)
        : <p>Niciun antrenament în ultimele două zile. După următorul, alegi aici pe cine întrebi.</p>}
    </article>
  </>;
}

function Bife({ oameni, bifati, onSchimba, ocupat, blocat }: { oameni: Om[]; bifati: string[]; onSchimba: (id: string) => void; ocupat: boolean; blocat?: (om: Om) => string | undefined }) {
  return <ul className={styles.bife}>{oameni.map((om) => {
    const motiv = blocat?.(om);
    return <li key={om.id}><label>
      <input type="checkbox" checked={bifati.includes(om.id)} disabled={ocupat || !!motiv} onChange={() => onSchimba(om.id)} />
      <span>{om.name} <small>{motiv ?? cale(om)}</small></span>
    </label></li>;
  })}</ul>;
}

/** O scriere care spune ce s-a întâmplat și reîncarcă lista. */
function useSalvare<Args extends unknown[]>(scrie: (token: string, ...args: Args) => Promise<unknown>, dupa: () => Promise<unknown>) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const mutatie = useAdminMutation(scrie);
  const [ocupat, setOcupat] = useState(false);
  const [problema, setProblema] = useState('');
  const salveaza = async (reusita: string, ...args: Args) => {
    setOcupat(true);
    setProblema('');
    try {
      await mutatie(token, ...args);
      showToast({ kind: 'success', msg: reusita });
      await dupa();
      return true;
    } catch (err) {
      if (!onAuthError(err)) setProblema(String(err).includes('training_closed')
        ? 'La antrenamentul acesta nu se mai poate răspunde: au trecut două zile sau a fost anulat.' : 'Nu s-a salvat. Încearcă din nou.');
      return false;
    } finally { setOcupat(false); }
  };
  return { ocupat, problema, salveaza };
}

function Automat({ date, dupa }: { date: Intrebari; dupa: () => Promise<unknown> }) {
  const { ocupat, problema, salveaza } = useSalvare(salveazaAutomat, dupa);
  // Ce a schimbat organizatorul; reîncărcarea automată nu-i șterge alegerea.
  const [ciorna, setCiorna] = useState<{ mod: Mod; bifati: string[] }>();
  const mod = ciorna?.mod ?? (!date.auto ? 'oprit' : date.everyone ? 'toti' : 'alesi');
  // Cine a plecat din grup nu mai apare în listă, deci nici nu se mai numără.
  const bifati = (ciorna?.bifati ?? date.picked).filter((id) => date.people.some((o) => o.id === id));
  const nimeni = mod === 'alesi' && !bifati.length;
  const trimite = async () => {
    if (await salveaza(mod === 'oprit' ? 'Botul nu mai întreabă singur.' : 'Salvat. Dacă un antrenament abia s-a terminat, întrebarea pleacă acum.',
      mod !== 'oprit', mod === 'alesi' ? bifati : null)) setCiorna(undefined);
  };
  return <article className={styles.om}>
    <h3>Întreabă automat</h3>
    <GrupRadio eticheta="Pe cine întreabă botul după fiecare antrenament" valoare={mod} optiuni={MODURI} dezactivat={ocupat}
      onSchimba={(nou) => setCiorna({ mod: nou, bifati })} />
    {mod === 'alesi' && <Bife oameni={date.people} bifati={bifati} ocupat={ocupat} onSchimba={(id) => setCiorna({ mod, bifati: comuta(bifati, id) })} />}
    {problema && <p role="alert">{problema}</p>}
    {ciorna && <div className={styles.actiuni}>
      <Button compact data-css="admin-btn-accent" disabled={ocupat || nimeni} onClick={() => void trimite()}>
        {ocupat ? 'Se salvează…' : nimeni ? 'Bifează cel puțin un om' : 'Salvează'}</Button>
      <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => setCiorna(undefined)}>Renunță</Button>
    </div>}
  </article>;
}

function LaAntrenament({ antrenament: a, oameni, dupa }: { antrenament: Intrebari['trainings'][number]; oameni: Om[]; dupa: () => Promise<unknown> }) {
  const { ocupat, problema, salveaza } = useSalvare(intreabaAcum, dupa);
  const [alesi, setAlesi] = useState<string[]>([]);
  const veniti = oameni.filter((o) => a.came.includes(o.id));
  const liberi = veniti.filter((o) => !a.asked.includes(o.id) && (o.telegram || o.account));
  // Cine a fost întrebat între timp de alt organizator iese singur din alegere.
  const bifati = alesi.filter((id) => liberi.some((o) => o.id === id));
  const trimite = async () => {
    if (await salveaza(bifati.length === 1 ? 'Întrebarea pleacă într-un minut.' : `Întrebarea pleacă într-un minut la ${bifati.length} oameni.`, a.id, bifati)) setAlesi([]);
  };
  return <section aria-label={`${ziuaSaptamanii(a.date)}, ${ziScurta(a.date)}`} className={styles.antrenament}>
    <h4>{ziuaSaptamanii(a.date)}, {ziScurta(a.date)}, {a.starts_at}</h4>
    {!veniti.length && <p>Nimeni nu a apăsat „Vin” la antrenamentul acesta.</p>}
    <Bife oameni={veniti} bifati={bifati} ocupat={ocupat} onSchimba={(id) => setAlesi(comuta(bifati, id))}
      blocat={(o) => a.asked.includes(o.id) ? 'întrebat deja' : o.telegram || o.account ? undefined : cale(o)} />
    {problema && <p role="alert">{problema}</p>}
    {liberi.length > 0 && <div className={styles.actiuni}>
      <Button compact data-css="admin-btn-accent" disabled={ocupat || !bifati.length} onClick={() => void trimite()}>
        {ocupat ? 'Se trimite…' : bifati.length > 1 ? `Întreabă ${bifati.length} oameni` : 'Întreabă'}</Button>
      {bifati.length < liberi.length && <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat}
        onClick={() => setAlesi(liberi.map((o) => o.id))}>Bifează-i pe toți</Button>}
    </div>}
  </section>;
}
