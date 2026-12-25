import { useEffect, useMemo, useState } from 'react';
import { cheiaRegulii, dinRaspuns, eDinLista, REGULI_IMPLICITE, useReguliRealizari, type Regula, type Reguli } from '../../../../shared/lib/reguliRealizari';
import { useNow } from '../../../../shared/lib/useNow';
import { aziLaChisinau } from '../../../../shared/lib/formatare';
import { Button } from '../../../../shared/ui/Button';
import { Card } from '../../../../shared/ui/Card';
import { Comutator } from '../../../../shared/ui/Comutator';
import adminStyles from '../../components/AdminStyles.module.css';
import bara from '../../components/InvelisEditare.module.css';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useSala } from './useSala';
import { RegulaRealizare } from './realizari/RegulaRealizare';
import { cateAu, GRUPE, inOrdine, MAX_REGULI, pierdute, problemeReguli, pragNou, salveazaReguli } from './realizari/reguli';
import sharedSala from './SalaStyles.module.css';
import styles from './EcranRealizari.module.css';

/**
 * Lista realizărilor: cele gata făcute se pornesc și se opresc, oricare se poate schimba, iar la
 * nevoie se adaugă altele. Se salvează explicit, cu gardă la ieșire: o schimbare ajunge deodată în
 * contul tuturor.
 */
export function EcranRealizari({ inregistreazaGardaIesire }: { inregistreazaGardaIesire: (garda: (() => boolean) | null) => void }) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const { eroare, reincarca, ...citite } = useReguliRealizari();
  /** Ce a răspuns serverul la ultima salvare, ca ecranul să nu depindă de încă o citire. */
  const [salvat, setSalvat] = useState<ReturnType<typeof dinRaspuns>>();
  const { reguli, revizie = 0 } = salvat ?? citite;
  const { date: sala } = useSala();
  const trimite = useAdminMutation(salveazaReguli);
  const acum = useNow(60_000);
  const azi = aziLaChisinau(acum);
  const [ciorna, setCiorna] = useState<Reguli | null>(null);
  /** Locul în listă al realizării deschise. Una singură, ca lista să rămână ușor de citit. */
  const [deschisa, setDeschisa] = useState<number>();
  const [ocupat, setOcupat] = useState(false);
  const [refuz, setRefuz] = useState('');
  const salvate = useMemo(() => reguli && inOrdine(reguli), [reguli]);
  const forma = ciorna ?? salvate;
  const nesalvat = !!ciorna && !!salvate && JSON.stringify(inOrdine(ciorna)) !== JSON.stringify(salvate);
  const cate = useMemo(() => sala && forma ? cateAu(sala, forma, acum) : undefined, [sala, forma, acum]);
  const deLa = useMemo(() => sala && salvate && ciorna ? pierdute(sala, salvate, ciorna, acum) : [], [sala, salvate, ciorna, acum]);

  useEffect(() => {
    inregistreazaGardaIesire(() => !nesalvat || window.confirm('Regulile realizărilor nu sunt salvate. Dacă pleci acum, se pierd. Continui?'));
    return () => inregistreazaGardaIesire(null);
  });
  useEffect(() => {
    if (!nesalvat) return;
    const avertizeaza = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avertizeaza);
    return () => window.removeEventListener('beforeunload', avertizeaza);
  }, [nesalvat]);

  if (!forma || !salvate) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Regulile realizărilor nu au putut fi încărcate.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă regulile…</p>;

  const schimba = (nou: Partial<Reguli>) => { setCiorna({ ...forma, ...nou }); setRefuz(''); };
  const schimbaRegula = (i: number, nou: Partial<Regula>) => schimba({ lista: forma.lista.map((r, j) => j === i ? { ...r, ...nou } : r) });
  const probleme = problemeReguli(forma);
  const renunta = () => { setCiorna(null); setDeschisa(undefined); setRefuz(''); };
  const salveaza = async () => {
    setOcupat(true);
    setRefuz('');
    try {
      setSalvat(dinRaspuns(await trimite(token, revizie, inOrdine(forma))));
      // Ce s-a schimbat cât timp se salva rămâne în ciornă, nesalvat.
      setCiorna((deAcum) => deAcum === forma ? null : deAcum);
      setDeschisa(undefined);
      showToast({ kind: 'success', msg: 'Regulile sunt salvate.' });
    } catch (err) {
      if (!onAuthError(err)) setRefuz(String(err).includes('achievement_settings_conflict')
        ? 'Alt organizator a schimbat regulile între timp. Renunță la modificări și reîncarcă pagina.'
        : 'Regulile nu au fost salvate. Încearcă din nou.');
    } finally { setOcupat(false); }
  };
  return <section className={styles.pagina} aria-labelledby="admin-realizari-titlu" data-css="admin-realizari">
    <h2 id="admin-realizari-titlu" className={sharedSala['admin-sala-titlu']}>Realizări</h2>
    <p>Fiecare membru le vede doar pe ale lui, în cont. Voi le vedeți la Membri, în profil. Nu se anunță în grup.</p>
    <Comutator pornit={forma.active} onClick={() => schimba({ active: !forma.active })}>Arată realizările în conturile membrilor</Comutator>
    <p>Alege din listă ce insigne se dau. Apasă pe una ca să-i schimbi numărul, numele sau mesajul.</p>
    {GRUPE.map(({ titlu, explicatie, feluri, nou, adauga }) => {
      const ale = forma.lista.flatMap((regula, i) => feluri.includes(regula.fel) ? [{ regula, i }] : []);
      return <Card compact as="section" key={nou} aria-labelledby={`realizari-${nou}`}>
        <h3 id={`realizari-${nou}`}>{titlu} <small>{ale.filter(({ regula }) => regula.activa).length} din {ale.length}</small></h3>
        <p>{explicatie}</p>
        <ul className={styles.lista}>{ale.map(({ regula, i }) => <li key={i}>
          <RegulaRealizare regula={regula} azi={azi} cate={cate && (cate.get(cheiaRegulii(regula)) ?? 0)}
            deschisa={deschisa === i} deschide={(da) => setDeschisa(da ? i : undefined)} schimba={(ce) => schimbaRegula(i, ce)}
            sterge={eDinLista(regula) ? undefined : () => { schimba({ lista: forma.lista.filter((_, j) => j !== i) }); setDeschisa(undefined); }} /></li>)}</ul>
        <Button compact variant="secondary" disabled={forma.lista.length >= MAX_REGULI} onClick={() => {
          schimba({ lista: [...forma.lista, { fel: nou, prag: pragNou(nou, forma.lista), nume: '', urare: '', activa: true }] });
          setDeschisa(forma.lista.length);
        }}>{adauga}</Button>
      </Card>;
    })}
    <p>Se aplică imediat la toți, și pentru antrenamentele de până acum. Felicitarea apare doar la ce s-a obținut în ultimele 35 de zile.</p>
    <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => { setCiorna(REGULI_IMPLICITE); setDeschisa(undefined); setRefuz(''); }}>Revino la lista de la început</Button>
    {nesalvat && <div className={`${bara['admin-bara-actiuni']} ${styles.bara}`} data-css="admin-bara-actiuni">
      <div className={styles.stare}>
        {refuz || probleme.length > 0 ? <ul role="alert">{(refuz ? [refuz] : probleme).map((p) => <li key={p}>{p}</li>)}</ul>
          : <><span className={bara['admin-bara-nesalvat']}>Nesalvat</span>
            {deLa.length > 0 && <div role="status">După salvare dispar din conturi:<ul>{deLa.map((rand) => <li key={rand}>{rand}</li>)}</ul></div>}</>}
      </div>
      <div className={bara['admin-bara-butoane']}>
        <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={renunta}>Renunță</Button>
        <Button compact data-css="admin-btn-accent" disabled={probleme.length > 0 || ocupat} onClick={() => void salveaza()}>{ocupat ? 'Se salvează…' : 'Salvează regulile'}</Button>
      </div>
    </div>}
  </section>;
}
