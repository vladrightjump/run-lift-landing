import { useMemo, useState } from 'react';
import { cuDe, dinCalendar, ziCuAn } from '../../../../../shared/lib/formatare';
import { Button } from '../../../../../shared/ui/Button';
import { Segmente } from '../../../../../shared/ui/Segmente';
import adminStyles from '../../../components/AdminStyles.module.css';
import { useAdminResource } from '../../../data/useAdminResource';
import type { SalaMembru } from '../api';
import sharedSala from '../SalaStyles.module.css';
import { useSala } from '../useSala';
import { dezleagaInscrieri, incarcaOameni, leagaInscrieri, salveazaZiNastere, type ZiNastere } from './api';
import { DialogLegare, type Optiune } from './DialogLegare';
import { DialogNastere } from './DialogNastere';
import { aIesit, aniversariApropiate, dupaAniversare, oamenii, propuneri, urmatoareaAniversare, type Aniversare, type Om } from './oameni';
import { potriveste, simplifica, telefon } from './potrivire';
import styles from './EcranOameni.module.css';

const FILTRE = {
  toti: { nume: 'Toți', arata: () => true },
  ambele: { nume: 'Legați', arata: (om: Om) => !!om.membru && om.inscrieri.length > 0 },
  evenimente: { nume: 'Doar la evenimente', arata: (om: Om) => !om.membru },
  grup: { nume: 'Doar în grup', arata: (om: Om) => !om.inscrieri.length },
  faraZi: { nume: 'Fără zi de naștere', arata: (om: Om) => !om.nastere },
};
type Filtru = keyof typeof FILTRE;

const ziLunga = dinCalendar({ day: 'numeric', month: 'long' });
const editiile = (om: Om) => om.editii.length
  ? `${om.editii.length === 1 ? 'ediția' : 'edițiile'} ${om.editii.join(', ')}${om.alteNume.length ? `, înscris și ca ${om.alteNume.join(', ')}` : ''}`
  : 'nicio înscriere legată';
const membrul = (m: SalaMembru) => [
  aIesit(m) ? 'a ieșit din grup' : m.telegram_membership === 'in_group' ? 'în grup' : 'membru neverificat',
  m.telegram_username && `@${m.telegram_username}`,
].filter(Boolean).join(', ');
const cand = ({ pesteZile }: Aniversare) => pesteZile === 0 ? 'azi' : pesteZile === 1 ? 'mâine' : `peste ${cuDe(pesteZile, 'zile')}`;
const implineste = ({ implineste: ani }: Aniversare) => ani ? `împlinește ${cuDe(ani, 'ani')}` : 'anul nu e știut';

/** Data din fișa membrului, așa cum e pe ecran. */
const dinFisa = ({ nastere: n }: Om): ZiNastere | null => n?.sursa === 'membru' ? { zi: n.zi, luna: n.luna, an: n.an } : null;
const SURSE = { membru: ' · salvată în Membri', organizator: ' · scrisă de un organizator', inscriere: '' };

/** Un om, cu tot ce știm despre el pe rândul de sub nume. */
const Detalii = ({ om, azi }: { om: Om; azi: string }) => {
  const aniversare = om.nastere && urmatoareaAniversare(om.nastere, azi);
  return (
    <span className={styles.om}>
      <strong>{om.nume}</strong>
      <small>
        {editiile(om)}
        {om.membru && ` · ${membrul(om.membru)}`}
        {om.membru && om.membru.full_name !== om.nume && ` ca „${om.membru.full_name}”`}
      </small>
      <small>
        {aniversare ? `${ziLunga(aniversare.data)} · ${implineste(aniversare)}${SURSE[om.nastere!.sursa]}` : 'fără zi de naștere'}
        {!!om.nastere?.altele.length && ` · la înscriere a scris și ${om.nastere.altele.map(ziCuAn).join(', ')}`}
      </small>
    </span>
  );
};

/**
 * Oamenii de la evenimente și cei din grupul Telegram, într-o singură listă.
 *
 * Cele două liste nu au nimic comun în afară de nume, deci ecranul propune perechile, iar
 * organizatorul le confirmă. Regulile sunt în `docs/features/oameni.md`.
 */
export const EcranOameni = () => {
  const { date: sala, eroare: eroareSala, ocupat, fa, reincarca: reincarcaSala } = useSala();
  // Sub cheia grupului: `fa` reîncarcă și lista asta după fiecare legare.
  const { date, eroare, reincarca } = useAdminResource(incarcaOameni, null, { queryKey: ['antrenamente', 'sala', 'oameni'] });
  const [filtru, setFiltru] = useState<Filtru>('toti');
  const [dupaZi, setDupaZi] = useState(false);
  const [cauta, setCauta] = useState('');
  const [deschis, setDeschis] = useState<Om | null>(null);
  const [nastere, setNastere] = useState<Om | null>(null);

  const membri = sala?.membri;
  const toti = useMemo(() => (date && membri ? oamenii(date, membri) : null), [date, membri]);
  const deLegat = useMemo(() => (toti && membri ? propuneri(toti, membri) : []), [toti, membri]);

  if (!sala || !toti) return eroare || eroareSala
    ? <div className={adminStyles['admin-banner']} data-css="admin-banner"><p role="alert">Oamenii nu au putut fi încărcați.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => { void reincarca(); void reincarcaSala(); }}>Reîncearcă</Button></div>
    : <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="status">Se încarcă…</p>;

  const { azi } = sala;
  const termen = simplifica(cauta.trim().replace(/^@/, ''));
  // Un număr se caută după cifre, cu sau fără +373 și spații.
  const cifre = /^[\d\s+()-]{3,}$/.test(cauta.trim()) ? telefon(cauta) : null;
  const gasit = (om: Om) => cifre ? om.inscrieri.some((i) => telefon(i.telefon).includes(cifre)) : [om.membru?.full_name, om.membru?.telegram_username, ...om.inscrieri.flatMap((i) => [i.nume, i.email]), om.nume]
    .some((text) => text && simplifica(text).includes(termen));
  const alesi = toti.filter((om) => FILTRE[filtru].arata(om) && gasit(om));
  const vizibili = dupaZi ? dupaAniversare(alesi, azi) : alesi;
  const apropiate = aniversariApropiate(toti, azi);
  const faraZi = alesi.length - vizibili.length;

  const leaga = (om: Om, membru: SalaMembru) =>
    fa((t) => leagaInscrieri(t, om.inscrieri.map((i) => i.id), membru.id), `${om.nume} e legat de ${membru.full_name} din grup.`);
  const dezleaga = (om: Om, membru: SalaMembru) =>
    void fa((t) => dezleagaInscrieri(t, om.inscrieri.map((i) => i.id), membru.id), `${om.nume} nu mai e legat de grup.`);

  const salveazaZi = async (om: Om, zi: ZiNastere | null) => {
    const reusit = await fa((t) => salveazaZiNastere(t, om.inscrieri.map((i) => i.id), om.membru?.id ?? null, dinFisa(om), zi),
      zi ? `Ziua de naștere pentru ${om.nume} e salvată.` : `Data salvată pentru ${om.nume} e ștearsă.`);
    if (reusit) setNastere(null);
  };

  // Din grup se caută un om de la evenimente, iar de la evenimente un membru.
  const cautaMembru = !!deschis?.inscrieri.length;
  const optiuni: Optiune[] = !deschis ? [] : cautaMembru
    ? sala.membri.map((m) => ({ cheie: m.id, nume: m.full_name, detaliu: membrul(m), ...potriveste(deschis.inscrieri, m) }))
    : toti.filter((om) => om.inscrieri.length && !om.membru).map((om) => ({
      cheie: om.cheie, nume: om.nume, detaliu: `${editiile(om)} · ${om.inscrieri[om.inscrieri.length - 1].email}`, ...potriveste(om.inscrieri, deschis.membru!),
    }));
  const alege = async (cheie: string) => {
    const om = cautaMembru ? deschis : toti.find((o) => o.cheie === cheie);
    const membru = cautaMembru ? sala.membri.find((m) => m.id === cheie) : deschis?.membru;
    if (om && membru && await leaga(om, membru)) setDeschis(null);
  };

  return (
    <div className={sharedSala['admin-sala']} data-css="admin-sala">
      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="oameni-zile">
        <h3 id="oameni-zile">Zile de naștere</h3>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {!apropiate.length ? 'Nicio dată știută încă.'
            : apropiate[0].aniversare.pesteZile > 30 ? 'Nimeni în următoarele 30 de zile. Prima care vine:' : 'În următoarele 30 de zile.'}
        </p>
        <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
          {apropiate.map((om) => (
            <li key={om.cheie} className={`${sharedSala['admin-sala-rand']} ${styles.zi}`} data-css="admin-sala-rand">
              <time dateTime={om.aniversare.data}>{ziLunga(om.aniversare.data)}</time>
              <span className={styles.om}>
                <strong>{om.nume}</strong>
                <small>{cand(om.aniversare)} · {implineste(om.aniversare)} · {om.membru ? membrul(om.membru) : 'doar la evenimente'}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="oameni-de-legat">
        <h3 id="oameni-de-legat">De legat {deLegat.length > 0 && <span className={adminStyles['admin-tab-alert']} data-css="admin-tab-alert">{deLegat.length}</span>}</h3>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {deLegat.length ? 'Par aceeași persoană. Se leagă numai după ce confirmi tu.'
            : 'Nicio pereche sigură. Pentru ceilalți, apasă „Leagă” în lista de mai jos.'}
        </p>
        <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
          {deLegat.map(({ om, membru, motiv }) => (
            <li key={om.cheie} className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
              <span className={styles.om}>
                <strong>{om.nume} <span aria-hidden="true">→</span> <span>{membru.full_name}</span></strong>
                <small>{editiile(om)} · {membrul(membru)} · {motiv}</small>
              </span>
              <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
                <Button compact data-css="admin-btn-accent" disabled={ocupat} aria-label={`Leagă ${om.nume} de ${membru.full_name}`} onClick={() => void leaga(om, membru)}>Leagă</Button>
                <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} aria-label={`Alt membru pentru ${om.nume}`} onClick={() => setDeschis(om)}>Alt membru</Button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="oameni-toti">
        <h3 id="oameni-toti">Toți oamenii</h3>
        <div className={styles.unelte}>
          <input type="search" placeholder="Caută după nume, @utilizator, email sau telefon" aria-label="Caută un om" value={cauta} onChange={(e) => setCauta(e.target.value)} />
          <Segmente eticheta="Arată">
            {(Object.keys(FILTRE) as Filtru[]).map((cheie) => (
              <button key={cheie} type="button" aria-pressed={filtru === cheie} onClick={() => setFiltru(cheie)}>
                {FILTRE[cheie].nume} ({toti.filter(FILTRE[cheie].arata).length})
              </button>
            ))}
          </Segmente>
          <Segmente eticheta="Ordonează">
            <button type="button" aria-pressed={!dupaZi} onClick={() => setDupaZi(false)}>După nume</button>
            <button type="button" aria-pressed={dupaZi} onClick={() => setDupaZi(true)}>După ziua de naștere</button>
          </Segmente>
        </div>
        {!vizibili.length && <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nimeni nu se potrivește.</p>}
        <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
          {vizibili.map((om) => (
            <li key={om.cheie} className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
              <Detalii om={om} azi={azi} />
              <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
                <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} aria-label={`Zi de naștere ${om.nume}`} onClick={() => setNastere(om)}>Zi de naștere</Button>
                {om.membru && om.inscrieri.length
                  ? <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} aria-label={`Dezleagă ${om.nume}`} onClick={() => dezleaga(om, om.membru!)}>Dezleagă</Button>
                  : <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} aria-label={`Leagă ${om.nume}`} onClick={() => setDeschis(om)}>Leagă</Button>}
              </span>
            </li>
          ))}
        </ul>
        {faraZi > 0 && <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {faraZi === 1 ? 'Un om nu are' : `${cuDe(faraZi, 'oameni')} nu au`} zi de naștere și nu {faraZi === 1 ? 'apare' : 'apar'} în ordinea asta.</p>}
      </section>

      {nastere && (
        <DialogNastere om={nastere} azi={azi} ocupat={ocupat} urari={!!nastere.membru && date!.cu_urari.includes(nastere.membru.id)}
          onInchide={() => setNastere(null)} onSalveaza={(zi) => void salveazaZi(nastere, zi)} />
      )}
      {deschis && (
        <DialogLegare
          titlu={`Cine e ${deschis.nume}?`}
          explicatie={cautaMembru ? 'Alege membrul din grup. Toate înscrierile lui trec pe acest membru.' : 'Alege omul de la evenimente care nu e legat încă de nimeni.'}
          optiuni={optiuni} ocupat={ocupat} onInchide={() => setDeschis(null)} onAlege={(cheie) => void alege(cheie)}
        />
      )}
    </div>
  );
};
