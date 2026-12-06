import sharedSala from './SalaStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './EcranMembri.module.css';
import { useCallback, useMemo, useState } from 'react';
import {
  incarcaSituatieAniversari,
  leagaCont,
  verificaMembri,
  membruDinCont,
  salveazaMembru,
  salveazaAniversare,
  unesteMembri,
  type DateMembru,
  type SalaComanda,
  type SalaDate,
  type SalaMembru,
  type SursaAniversare,
} from './api';
import { Dialog } from '../../../../shared/ui/Dialog';
import { useAdminResource } from '../../data/useAdminResource';
import { StareComanda } from './StareComanda';
import { MotivScoatere, ScoateDinGrup, ultimeleScoateri } from './DialogScoatere';
import { prezentePeMembru } from './analiza';
import { dataScurta } from './sondaj';
import { useSala } from './useSala';
import { DialogZiNastere } from './DialogZiNastere';
import { DialogProfilMembru } from './DialogProfilMembru';
import { incarcaProfilTelegram } from './feedbackApi';

/**
 * Membrii grupului — lista ținută la zi (R8, R9, F2).
 *
 * Trei treburi, în ordinea în care apar: conturile de Telegram nelegate (oameni
 * intrați în grup pe care botul nu-i știe încă), lista însăși și scoaterea
 * cuiva din grup. Ștergerea definitivă NU există (KTD7): ar șterge
 * și istoricul de prezențe; starea „ieșit", scoaterea și unirea duplicatelor
 * acoperă aceleași nevoi.
 */

type Apartenenta = 'in_group' | 'outside' | 'unknown' | 'all';
const FILTRE_TELEGRAM: [Apartenenta, string][] = [
  ['in_group', 'În grup'], ['outside', 'Arhivă'], ['unknown', 'Neverificați'], ['all', 'Membri curenți'],
];
const esteArhivat = (m: SalaMembru) => m.telegram_membership === 'left' || m.telegram_membership === 'kicked';
const corespundeApartenentei = (m: SalaMembru, filtru: Apartenenta) =>
  filtru === 'outside' ? esteArhivat(m) : filtru === 'all' ? !esteArhivat(m) : (m.telegram_membership ?? 'unknown') === filtru;
const STARE_TELEGRAM = { in_group: 'În grup', left: 'A ieșit din grup', kicked: 'Scos / blocat în Telegram', unknown: 'Neverificat' };

type Filtru = 'active' | 'paused' | 'cancelled' | 'toti';

const FILTRE: [Filtru, string][] = [
  ['active', 'Activi'],
  ['paused', 'În pauză'],
  ['cancelled', 'Ieșiți'],
  ['toti', 'Toți'],
];

type FiltruAniversari = 'toate' | 'cu-data' | 'fara-data' | SursaAniversare;

const SURSE_ANIVERSARI: Record<SursaAniversare, string> = {
  telegram: 'Din Telegram',
  manual: 'Introdusă manual',
  legacy: 'Din profilul anterior',
};

const corespundeAniversarii = (
  m: SalaMembru, filtru: FiltruAniversari, surse: ReadonlyMap<string, SursaAniversare> | null
) => {
  if (!surse || filtru === 'toate') return true;
  const sursa = m.telegram_user_id === null ? undefined : surse.get(m.id);
  if (filtru === 'cu-data') return sursa !== undefined;
  if (filtru === 'fara-data') return sursa === undefined;
  return sursa === filtru;
};

const ETICHETE_STARE: Record<SalaMembru['status'], string> = {
  active: 'activ',
  paused: 'în pauză',
  cancelled: 'ieșit',
};

const numeCont = (c: { first_name: string | null; last_name: string | null; username: string | null }) =>
  [c.first_name, c.last_name].filter(Boolean).join(' ') || (c.username ? `@${c.username}` : 'Fără nume');

const textScoatere = (c: SalaComanda): string =>
  c.status === 'pending'
    ? 'scoatere în așteptare'
    : c.status === 'done'
      ? 'ultima scoatere: reușită'
      : `scoaterea a eșuat${c.result ? `: ${c.result}` : ''}`;

export const EcranMembri = () => {
  const { date, eroare, ocupat, fa } = useSala();
  const { date: situatieAniversari, eroare: eroareAniversari } = useAdminResource(incarcaSituatieAniversari, undefined, {
    queryKey: ['antrenamente', 'sala', 'aniversari'], enabled: date !== null,
  });
  const [cauta, setCauta] = useState('');
  const [filtru, setFiltru] = useState<Filtru>('toti');
  const [filtruAniversari, setFiltruAniversari] = useState<FiltruAniversari>('toate');
  const [apartenenta, setApartenenta] = useState<Apartenenta>('in_group');
  const [profilId, setProfilId] = useState<string | null>(null);
  const [deEditat, setDeEditat] = useState<SalaMembru | null>(null);
  const [aniversare, setAniversare] = useState<{ id: string; nume: string; telegramId: number } | null>(null);
  const [unire, setUnire] = useState(false);

  const ultimaPrezenta = useMemo(
    () => (date ? prezentePeMembru(date).ultima : new Map<string, string>()),
    [date]
  );
  const surseAniversari = useMemo(
    () => Array.isArray(situatieAniversari)
      ? new Map(situatieAniversari.map(({ member_id, source }) => [member_id, source]))
      : null,
    [situatieAniversari]
  );

  if (!date) {
    return (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="status">
        {eroare ? 'Nu s-au putut încărca membrii. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const scoateri = ultimeleScoateri(date.scoateri);
  const membruProfil = date.membri.find((m) => m.id === profilId);
  // Eșecurile membrilor curenți rămân vizibile indiferent de starea sportivă.
  // Persoanele confirmate ca ieșite și avertizările lor se consultă în arhivă.
  const esuate = date.membri.filter((m) => scoateri.get(m.id)?.status === 'failed' &&
    (apartenenta === 'outside' ? esteArhivat(m) : !esteArhivat(m)));
  // Un cont rămâne parcat și după ce un membru primește id-ul lui pe alt drum
  // (votul găsit după utilizator, sau id-ul scris în „Editează"). Legat deja,
  // n-are ce căuta aici: altfel ar sta în listă fără niciun buton care să-l
  // rezolve (alegerea arată doar membrii fără cont).
  const legate = new Set(date.membri.map((m) => m.telegram_user_id).filter((id) => id != null));
  const nelegate = date.necunoscuti.filter((c) => !legate.has(c.telegram_user_id));
  const termen = cauta.trim().toLowerCase().replace(/^@/, '');
  const vizibili = date.membri.filter(
    (m) =>
      corespundeApartenentei(m, apartenenta) &&
      (filtru === 'toti' || m.status === filtru) &&
      corespundeAniversarii(m, filtruAniversari, surseAniversari) &&
      (termen === '' ||
        m.full_name.toLowerCase().includes(termen) ||
        (m.telegram_username ?? '').toLowerCase().includes(termen))
  );

  return (
    <div className={sharedSala['admin-sala']} data-css="admin-sala">
      {nelegate.length > 0 && (
        <section className={`${adminStyles['admin-config-grup']} ` + styles['admin-sala-necunoscuti']} data-css="admin-config-grup admin-sala-necunoscuti" aria-labelledby="sala-necunoscuti">
          <h3 id="sala-necunoscuti">
            Conturi de Telegram nelegate <span className={adminStyles['admin-tab-alert']} data-css="admin-tab-alert">{nelegate.length}</span>
          </h3>
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
            Au intrat în grup, dar nu sunt legați de niciun membru. Cine votează devine membru de la
            sine; restul îi legi de aici de un membru existent — sau faci din cont un membru nou.
          </p>
          <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
            {nelegate.map((c) => (
              <ContNelegat
                key={c.telegram_user_id}
                telegramId={c.telegram_user_id}
                nume={numeCont(c)}
                utilizator={c.username}
                membri={date.membri.filter((m) => m.telegram_user_id == null)}
                ocupat={ocupat}
                onLeaga={(membru) =>
                  void fa((t) => leagaCont(t, c.telegram_user_id, membru.id), `Contul e legat de ${membru.full_name}.`)
                }
                onMembruNou={(nume) =>
                  void fa((t) => membruDinCont(t, c.telegram_user_id, nume), `${nume} e membru nou.`)
                }
              />
            ))}
          </ul>
        </section>
      )}

      {esuate.length > 0 && (
        <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="sala-scoateri-esuate">
          <h3 id="sala-scoateri-esuate">
            Scoateri eșuate <span className={adminStyles['admin-tab-alert']} data-css="admin-tab-alert">{esuate.length}</span>
          </h3>
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
            Comanda nu s-a încheiat cu succes. Verifică motivul și apartenența curentă;
            o eroare nu dovedește că persoana este încă în grup.
          </p>
          <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
            {esuate.map((m) => {
              const k = scoateri.get(m.id);
              return (
                <li key={m.id} className={sharedSala['admin-sala-rand'] + ' ' + sharedSala['admin-sala-membru']} data-css="admin-sala-rand admin-sala-membru">
                  <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">{m.full_name}</span>
                  <span className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu">
                    {k && <StareComanda comanda={k}>{textScoatere(k)}</StareComanda>}
                  </span>
                  <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
                    <ScoateDinGrup membru={m} ultimaScoatere={k} ocupat={ocupat} fa={fa} />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="sala-membri">
        <h3 id="sala-membri">Membrii</h3>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Apartenența la Telegram se verifică separat de starea la antrenamente.
          Lista include conturile cunoscute botului; nu poate importa automat toți membrii vechi.
          Conturile fără verificare apar la „Neverificați”. Persoanele ieșite sau blocate sunt în „Arhivă”, cu istoricul păstrat.
        </p>
        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={ocupat}
            onClick={() => void fa(verificaMembri, 'Verificarea este programată. Botul verifică până la 10 conturi pe minut.')}>
            Verifică apartenența
          </button>
        </div>
        <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator" role="group" aria-label="Apartenență Telegram">
          {FILTRE_TELEGRAM.map(([cheie, eticheta]) => (
            <button key={cheie} type="button" className={`${sharedSala['admin-sala-filtru']}${apartenenta === cheie ? ' activ' : ''}`} data-css="admin-sala-filtru"
              aria-pressed={apartenenta === cheie} onClick={() => setApartenenta(cheie)}>
              {eticheta} ({date.membri.filter((m) => corespundeApartenentei(m, cheie)).length})
            </button>
          ))}
        </div>
        <div className={sharedSala['admin-sala-filtre']} data-css="admin-sala-filtre">
          <input
            type="search"
            className={styles['admin-sala-cauta']} data-css="admin-sala-cauta"
            placeholder="Caută după nume sau @utilizator"
            aria-label="Caută un membru"
            value={cauta}
            onChange={(e) => setCauta(e.target.value)}
          />
          <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator" role="group" aria-label="Filtrează după stare">
            {FILTRE.map(([cheie, eticheta]) => (
              <button
                key={cheie}
                type="button"
                className={`${sharedSala['admin-sala-filtru']}${filtru === cheie ? ' activ' : ''}`} data-css="admin-sala-filtru"
                aria-pressed={filtru === cheie}
                onClick={() => setFiltru(cheie)}
              >
                {eticheta}
              </button>
            ))}
          </div>
          <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
            Zi de naștere
            <select value={surseAniversari ? filtruAniversari : 'toate'} disabled={!surseAniversari}
              onChange={(e) => setFiltruAniversari(e.target.value as FiltruAniversari)}>
              <option value="toate">Toate</option>
              <option value="cu-data">Cu dată salvată</option>
              {Object.entries(SURSE_ANIVERSARI).map(([sursa, eticheta]) => (
                <option value={sursa} key={sursa}>{eticheta}</option>
              ))}
              <option value="fara-data">Fără dată</option>
            </select>
          </label>
        </div>
        {!surseAniversari && (
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="status">
            {situatieAniversari === 'migrare_lipsa'
              ? 'Situația datelor de naștere va fi disponibilă după aplicarea migrării pentru aniversări.'
              : eroareAniversari ? 'Situația datelor de naștere nu s-a putut încărca.' : 'Se încarcă situația datelor de naștere…'}
          </p>
        )}

        {vizibili.length === 0 ? (
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Niciun membru nu se potrivește.</p>
        ) : (
          <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
            {vizibili.map((m) => {
              const k = scoateri.get(m.id);
              const ultima = ultimaPrezenta.get(m.id);
              const telegramId = m.telegram_user_id;
              const sursaAniversarii = surseAniversari?.get(m.id);
              const etichetaAniversarii = telegramId === null ? 'Fără cont Telegram legat'
                : surseAniversari && (sursaAniversarii ? SURSE_ANIVERSARI[sursaAniversarii] : 'Fără dată');
              return (
                <li key={m.id} className={sharedSala['admin-sala-rand'] + ' ' + sharedSala['admin-sala-membru']} data-css="admin-sala-rand admin-sala-membru">
                  <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">
                    {m.full_name}
                    {m.is_admin && <span className={styles['admin-sala-eticheta-mica']} data-css="admin-sala-eticheta-mica">admin</span>}
                  </span>
                  <span className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu">
                    {m.telegram_username ? `@${m.telegram_username}` : m.telegram_user_id ? 'Telegram legat' : 'fără Telegram'}
                    {' · '}
                    {STARE_TELEGRAM[m.telegram_membership ?? 'unknown']}
                    {m.telegram_check_failed && ' · verificarea recentă a eșuat'}
                    {m.telegram_checked_at && ` · verificat ${new Date(m.telegram_checked_at).toLocaleString('ro-RO', { timeZone: 'Europe/Chisinau' })}`}
                    {' · antrenamente: '}{ETICHETE_STARE[m.status]}
                    {' · '}
                    {ultima ? `ultima dată ${dataScurta(ultima)}` : 'n-a venit încă'}
                    {etichetaAniversarii && (
                      <> · <span>Zi de naștere: {etichetaAniversarii}</span></>
                    )}
                    {k && (
                      <StareComanda comanda={k}> · {textScoatere(k)}</StareComanda>
                    )}
                  </span>
                  <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
                    <button
                      type="button"
                      className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                      aria-label={`Profil pentru ${m.full_name}`}
                      aria-haspopup="dialog"
                      onClick={() => setProfilId(m.id)}
                    >
                      Profil
                    </button>
                    <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => setDeEditat(m)}>
                      Editează
                    </button>
                    {telegramId !== null && (
                      <button
                        type="button"
                        className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                        disabled={ocupat}
                        onClick={() => setAniversare({ id: m.id, nume: m.full_name, telegramId })}
                      >
                        Zi de naștere
                      </button>
                    )}
                    <ScoateDinGrup membru={m} ultimaScoatere={k} ocupat={ocupat} fa={fa} />
                  </span>
                  <MotivScoatere membru={m} ultimaScoatere={k} />
                </li>
              );
            })}
          </ul>
        )}

        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <button
            type="button"
            className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
            disabled={date.membri.length < 2}
            onClick={() => setUnire(true)}
          >
            Unește doi membri (duplicat)
          </button>
        </div>
      </section>

      {membruProfil && (
        <DialogProfilMembru
          key={membruProfil.id}
          membru={membruProfil}
          dateSala={date}
          onInchide={() => setProfilId(null)}
        />
      )}

      {deEditat && (
        <DialogMembru
          membru={deEditat}
          ocupat={ocupat}
          onInchide={() => setDeEditat(null)}
          onSalveaza={(d) =>
            void fa((t) => salveazaMembru(t, deEditat.id, d), `${d.nume} e salvat.`).then(
              (ok) => ok && setDeEditat(null)
            )
          }
        />
      )}

      {aniversare && (
        <DialogZiNastere
          membru={aniversare}
          ocupat={ocupat}
          onInchide={() => {
            if (!ocupat) setAniversare(null);
          }}
          onSalveaza={(zi, luna) =>
            void fa(
              (token) => salveazaAniversare(token, aniversare.id, aniversare.telegramId, zi, luna),
              zi === null ? 'Data de naștere a fost eliminată.' : 'Data de naștere a fost salvată.'
            ).then((ok) => ok && setAniversare((curent) => curent === aniversare ? null : curent))
          }
        />
      )}

      {unire && (
        <DialogUnire
          date={date}
          ocupat={ocupat}
          onInchide={() => setUnire(false)}
          onUneste={(pastrat, eliminat) =>
            void fa(
              (t) => unesteMembri(t, pastrat.id, eliminat.id),
              `${eliminat.full_name} a fost unit în ${pastrat.full_name}.`
            ).then((ok) => ok && setUnire(false))
          }
        />
      )}
    </div>
  );
};

type PropsCont = {
  telegramId: number;
  nume: string;
  utilizator: string | null;
  /** Membrii care încă n-au cont legat — singurii de care se poate lega. */
  membri: SalaMembru[];
  ocupat: boolean;
  onLeaga: (m: SalaMembru) => void;
  onMembruNou: (nume: string) => void;
};

const ContNelegat = ({ telegramId, nume, utilizator, membri, ocupat, onLeaga, onMembruNou }: PropsCont) => {
  const [ales, setAles] = useState('');
  const [deschis, setDeschis] = useState(false);
  const incarca = useCallback(async (token: string, signal: AbortSignal) => ({
    profil: await incarcaProfilTelegram(token, telegramId, signal),
  }), [telegramId]);
  const { date, eroare, reincarca } = useAdminResource(incarca, null, {
    queryKey: ['antrenamente', 'profil-telegram', telegramId], enabled: deschis,
  });
  const profil = date?.profil === 'migrare_lipsa' ? null : date?.profil;
  const numeConfirmat = profil?.full_name?.trim();
  const membru = membri.find((m) => m.id === ales);
  const sugestii = numeConfirmat ? membri.filter((m) =>
    m.full_name.trim().replace(/\s+/g, ' ').localeCompare(numeConfirmat, 'ro', { sensitivity: 'accent' }) === 0) : [];
  const idDetaliu = 'sala-telegram-' + telegramId;
  const idProfil = 'sala-profil-telegram-' + telegramId;
  return (
    <li className={sharedSala['admin-sala-rand'] + ' ' + styles['admin-sala-cont']} data-css="admin-sala-rand admin-sala-cont">
      <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">
        {numeConfirmat || nume}
        {utilizator && <span className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu"> @{utilizator}</span>}
        <span id={idDetaliu} className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu"> ID Telegram {telegramId}</span>
      </span>
      <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
          aria-expanded={deschis} aria-controls={idProfil} onClick={() => setDeschis((curent) => !curent)}>
          Profil Telegram
        </button>
        <select
          aria-label={`Membrul de care se leagă contul lui ${numeConfirmat || nume}`}
          aria-describedby={idDetaliu}
          value={ales}
          onChange={(e) => setAles(e.target.value)}
        >
          <option value="">Alege membrul…</option>
          {membri.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
          disabled={ocupat || !membru}
          onClick={() => membru && onLeaga(membru)}
        >
          Leagă
        </button>
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={ocupat}
          onClick={() => onMembruNou(numeConfirmat || nume)}>
          Membru nou
        </button>
      </span>
      <div id={idProfil} className={styles['admin-sala-profil-telegram']} hidden={!deschis}>
        {profil ? (
          <>
            <p>Nume complet <strong>{numeConfirmat || '—'}</strong></p>
            <p>Obiectiv de antrenament <strong>{profil.training_goal ?? '—'}</strong></p>
            <p>Data nașterii {profil.birth_date
              ? <time dateTime={profil.birth_date}>{dataScurta(profil.birth_date)} {profil.birth_date.slice(0, 4)}</time> : '—'}</p>
            {sugestii.length === 1 && (
              <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                onClick={() => setAles(sugestii[0].id)}>
                Selectează fișa lui {sugestii[0].full_name}
              </button>
            )}
          </>
        ) : (
          <p role="status">{eroare ? 'Profilul nu s-a putut încărca.' : !date ? 'Se încarcă profilul…'
            : date.profil === 'migrare_lipsa' ? 'Profilurile Telegram vor fi disponibile după actualizarea bazei de date.'
              : 'Membrul nu a completat încă profilul în Telegram.'}</p>
        )}
        {eroare && (
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
            onClick={() => void reincarca()}>Încearcă din nou</button>
        )}
      </div>
    </li>
  );
};

type PropsMembru = {
  membru: SalaMembru;
  ocupat: boolean;
  onInchide: () => void;
  onSalveaza: (d: DateMembru) => void;
};

/** Editarea unui membru: numele, contul de Telegram, starea și statutul de admin. */
const DialogMembru = ({ membru: m, ocupat, onInchide, onSalveaza }: PropsMembru) => {
  const [nume, setNume] = useState(m.full_name);
  const [tgId, setTgId] = useState(m.telegram_user_id == null ? '' : String(m.telegram_user_id));
  const [tgUser, setTgUser] = useState(m.telegram_username ?? '');
  const [stare, setStare] = useState<SalaMembru['status']>(m.status);
  const [admin, setAdmin] = useState(m.is_admin);

  const idValid = tgId.trim() === '' || /^\d{3,15}$/.test(tgId.trim());
  const userValid = /^@?[A-Za-z0-9_]{0,40}$/.test(tgUser.trim());
  const numeValid = nume.replace(/\s+/g, ' ').trim().length >= 2;

  return (
    <Dialog titlu={`Editează: ${m.full_name}`} onInchide={onInchide}>
      <form
        className={styles['admin-sala-formular']} data-css="admin-sala-formular"
        onSubmit={(e) => {
          e.preventDefault();
          if (!idValid || !userValid || !numeValid) return;
          onSalveaza({
            nume,
            telegramId: tgId.trim() === '' ? null : Number(tgId.trim()),
            telegramUser: tgUser.trim() === '' ? null : tgUser.trim(),
            status: stare,
            admin,
          });
        }}
      >
        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-nume">
          Nume
        </label>
        <input id="sala-m-nume" type="text" value={nume} onChange={(e) => setNume(e.target.value)} />
        {!numeValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Cel puțin două litere.</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-tgid">
          Id Telegram
        </label>
        <input
          id="sala-m-tgid"
          type="text"
          inputMode="numeric"
          value={tgId}
          onChange={(e) => setTgId(e.target.value)}
        />
        {!idValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Doar cifre (3–15).</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-tguser">
          Utilizator Telegram
        </label>
        <input id="sala-m-tguser" type="text" value={tgUser} onChange={(e) => setTgUser(e.target.value)} />
        {!userValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Doar litere, cifre și „_”.</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-stare">
          Stare
        </label>
        <select
          id="sala-m-stare"
          value={stare}
          onChange={(e) => setStare(e.target.value as SalaMembru['status'])}
        >
          <option value="active">Activ</option>
          <option value="paused">În pauză</option>
          <option value="cancelled">Ieșit</option>
        </select>

        <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
          <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> Admin în grup
          (nu poate fi scos)
        </label>

        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={onInchide}>
            Renunță
          </button>
          <button
            type="submit"
            className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
            disabled={ocupat || !idValid || !userValid || !numeValid}
          >
            Salvează
          </button>
        </div>
      </form>
    </Dialog>
  );
};

type PropsUnire = {
  date: SalaDate;
  ocupat: boolean;
  onInchide: () => void;
  onUneste: (pastrat: SalaMembru, eliminat: SalaMembru) => void;
};

/** Unirea a doi membri: răspunsurile trec pe cel păstrat, duplicatul dispare. */
const DialogUnire = ({ date, ocupat, onInchide, onUneste }: PropsUnire) => {
  const [pastratId, setPastratId] = useState('');
  const [eliminatId, setEliminatId] = useState('');
  const pastrat = date.membri.find((m) => m.id === pastratId);
  const eliminat = date.membri.find((m) => m.id === eliminatId);
  const acelasi = pastratId !== '' && pastratId === eliminatId;

  return (
    <Dialog titlu="Unește doi membri" onInchide={onInchide}>
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
        Pentru aceeași persoană înregistrată de două ori. Răspunsurile duplicatului trec pe membrul
        păstrat, contul de Telegram la fel dacă păstratul n-are, iar duplicatul dispare.
      </p>
      <div className={styles['admin-sala-formular']} data-css="admin-sala-formular">
        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-u-pastrat">
          Păstrează
        </label>
        <select id="sala-u-pastrat" value={pastratId} onChange={(e) => setPastratId(e.target.value)}>
          <option value="">Alege…</option>
          {date.membri.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-u-eliminat">
          Duplicatul (dispare)
        </label>
        <select id="sala-u-eliminat" value={eliminatId} onChange={(e) => setEliminatId(e.target.value)}>
          <option value="">Alege…</option>
          {date.membri.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
        {acelasi && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Alege doi membri diferiți.</span>}
        {pastrat && eliminat && !acelasi && (
          <p>
            Rămâne <strong>{pastrat.full_name}</strong>; <strong>{eliminat.full_name}</strong> dispare,
            cu răspunsurile mutate pe {pastrat.full_name}.
          </p>
        )}
      </div>
      <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={onInchide}>
          Renunță
        </button>
        <button
          type="button"
          className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
          disabled={ocupat || !pastrat || !eliminat || acelasi}
          onClick={() => pastrat && eliminat && onUneste(pastrat, eliminat)}
        >
          Unește
        </button>
      </div>
    </Dialog>
  );
};
