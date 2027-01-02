import sharedSala from './SalaStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import styles from './EcranPrezente.module.css';
import { useEffect, useState } from 'react';
import {
  seteazaAntrenament,
  seteazaPrezenta,
  type SalaAntrenament,
  type SalaMembru,
} from './api';
import { Dialog } from '../../../../shared/ui/Dialog';
import { antrenamentulUrmator, cineVine } from './model';
import { AntrenamentTrecut } from './prezente/AntrenamentTrecut';
import { AntrenamentUrmator, FaraAntrenament } from './prezente/AntrenamentUrmator';
import type { Raspuns } from './prezente/ListaRaspuns';
import { dataLunga } from './sondaj';
import { JurnalVoturi } from './JurnalVoturi';
import { useSala } from './useSala';
import { useNow } from '../../../../shared/lib/useNow';
import { citesteFiltruUrmatorul, uitaFiltruUrmatorul, type FiltruUrmatorul } from './filtruUrmatorul';
import { Button } from '../../../../shared/ui/Button';
import { CampTimp } from '../../../../shared/ui/CampTimp';

/**
 * Prezențe — „câți vin la antrenamentul următor?" (R5–R7, F1).
 *
 * Întrebarea săptămânală, deci prima pe ecran și cu răspunsul mare: cifra de
 * „vin" se citește de la distanță, în dimineața antrenamentului, de pe telefon.
 * Dedesubt, numele, ca să știi CINE — și, lângă fiecare, corectura de mână
 * pentru cine a venit fără să apese (R6).
 *
 * Ecranul nu repetă sondajul: n-are butoane „trimite", alea stau la bot. Aici
 * se vede și se corectează ce a ieșit din el.
 */

export const EcranPrezente = () => {
  const { date, eroare, ocupat, fa } = useSala();
  const acum = useNow(30_000);
  // Filtrul cerut din Acum (R10) se consumă o dată, la deschidere; de aici
  // încolo e al ecranului, iar „Toți" întoarce toate răspunsurile.
  const [filtru, setFiltru] = useState<FiltruUrmatorul>(() => citesteFiltruUrmatorul() ?? 'toti');
  useEffect(uitaFiltruUrmatorul, []);
  const [deAnulat, setDeAnulat] = useState<SalaAntrenament | null>(null);
  const [deReactivat, setDeReactivat] = useState<SalaAntrenament | null>(null);
  const [motiv, setMotiv] = useState('');
  const [ziDeAnulat, setZiDeAnulat] = useState('');
  const [trecuteVizibile, setTrecuteVizibile] = useState(6);

  if (!date) {
    return (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="status">
        {eroare ? 'Nu s-au putut încărca prezențele. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const urm = antrenamentulUrmator(date, new Date(acum));
  const marcheaza = (sesiune: string, m: SalaMembru, r: Raspuns) =>
    void fa(
      (t) => seteazaPrezenta(t, sesiune, m.id, r),
      r === 'clear' ? `Răspunsul lui ${m.full_name} a fost șters.` : `${m.full_name}: ${r === 'yes' ? 'vine' : 'nu vine'}.`
    );

  // Când sondajul e deja în grup, botul anunță grupul și îi pomenește pe cei care
  // au spus „Vin” (R13), deci anularea și reactivarea trec printr-o confirmare
  // care spune asta. `poll_sent` înseamnă doar un id salvat: fără el, un sondaj tot
  // poate fi pe drum sau în grup, iar botul anunță singur, fără motiv.
  const vinLa = (a: SalaAntrenament) => cineVine(date, a.id).vin.length;
  const cuSondaj = (zi: string) => date.antrenamente.find((a) => a.session_date === zi && a.poll_sent) ?? null;
  const reactiveaza = (zi: string) =>
    void fa((t) => seteazaAntrenament(t, zi, false), `${dataLunga(zi)} e din nou programat.`);

  const anulate = date.antrenamente
    .filter((a) => a.status === 'cancelled' && a.session_date >= date.azi)
    .sort((a, b) => a.session_date.localeCompare(b.session_date));
  const trecute = date.antrenamente.filter(
    (a) => a.session_date < date.azi && a.status !== 'cancelled'
  );

  return (
    <div className={sharedSala['admin-sala']} data-css="admin-sala">
      {urm ? (
        <AntrenamentUrmator
          date={date}
          antrenament={urm}
          filtru={filtru}
          onFiltru={setFiltru}
          ocupat={ocupat}
          onMarcheaza={marcheaza}
          onAnuleaza={() => {
            setMotiv('');
            setDeAnulat(urm);
          }}
        />
      ) : (
        <FaraAntrenament date={date} />
      )}

      {urm?.poll_sent && <JurnalVoturi key={urm.id} sesiune={urm.id} zi={dataLunga(urm.session_date)} />}

      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="sala-anulari">
        <h3 id="sala-anulari">Zile anulate</h3>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Pentru o zi anulată botul nu trimite sondaj. Poți anula și o zi pentru care sondajul n-a
          plecat încă.
        </p>
        {anulate.length > 0 && (
          <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
            {anulate.map((a) => (
              <li key={a.id} className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
                <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">{dataLunga(a.session_date)}</span>
                <Button compact variant="ghost" data-css="admin-btn-ghost"
                  disabled={ocupat}
                  onClick={() => (a.poll_sent ? setDeReactivat(a) : reactiveaza(a.session_date))}
                >
                  Reactivează
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className={styles['admin-sala-anulare']} data-css="admin-sala-anulare"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ziDeAnulat) return;
            const anuntat = cuSondaj(ziDeAnulat);
            if (anuntat && anuntat.status !== 'cancelled') {
              setMotiv('');
              setDeAnulat(anuntat);
              return;
            }
            // O altă zi aleasă cât se salvează rămâne în câmp.
            const zi = ziDeAnulat;
            void fa((t) => seteazaAntrenament(t, zi, true), `${dataLunga(zi)} e anulat.`).then(
              (ok) => ok && setZiDeAnulat((z) => (z === zi ? '' : z))
            );
          }}
        >
          <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-zi-anulare">
            Anulează o zi
          </label>
          <CampTimp
            id="sala-zi-anulare"
            type="date"
            min={date.azi}
            value={ziDeAnulat}
            onChange={(e) => setZiDeAnulat(e.target.value)}
          />
          <Button compact variant="ghost" type="submit" data-css="admin-btn-ghost" disabled={ocupat || !ziDeAnulat}>
            Anulează ziua
          </Button>
        </form>
      </section>

      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="sala-trecute">
        <h3 id="sala-trecute">Antrenamentele trecute</h3>
        {trecute.length === 0 ? (
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Încă niciun antrenament trecut.</p>
        ) : (
          <>
            {trecute.slice(0, trecuteVizibile).map((a) => (
              <AntrenamentTrecut key={a.id} date={date} antrenament={a} ocupat={ocupat} onMarcheaza={marcheaza} />
            ))}
            {trecute.length > trecuteVizibile && (
              <Button compact variant="ghost" data-css="admin-btn-ghost"
                onClick={() => setTrecuteVizibile((n) => n + 10)}
              >
                Arată mai multe ({trecute.length - trecuteVizibile})
              </Button>
            )}
          </>
        )}
      </section>

      {deAnulat && (
        <Dialog
          titlu={`Anulezi antrenamentul de ${dataLunga(deAnulat.session_date)}?`}
          rol="alertdialog"
          onInchide={() => setDeAnulat(null)}
        >
          <p>
            {deAnulat.poll_sent
              ? `Sondajul a plecat deja: botul îl marchează „ANULAT”, îi scoate butoanele și anunță grupul în cel mult un minut, pomenindu-i pe cei ${vinLa(deAnulat)} care au spus „Vin”.`
              : 'Botul nu va mai trimite sondajul pentru ziua asta. Dacă nu e niciun sondaj în grup sau pe drum, acolo nu pleacă nimic. Dacă totuși e unul, care aici nu apare încă, botul încearcă să anunțe anularea, fără motiv, dar după o repornire nu mai știe de el: verifică grupul.'}{' '}
            Se poate reactiva oricând.
          </p>
          {deAnulat.poll_sent && (
            <>
              <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-motiv-anulare">
                Motiv (opțional, apare în anunț)
              </label>
              <input
                id="sala-motiv-anulare"
                type="text"
                maxLength={200}
                value={motiv}
                onChange={(e) => setMotiv(e.target.value)}
              />
            </>
          )}
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => setDeAnulat(null)}>
              Nu anula
            </Button>
            <Button compact data-css="admin-btn-accent"
              disabled={ocupat}
              onClick={() => {
                const zi = deAnulat.session_date;
                const scris = motiv.trim();
                const anunt = deAnulat.poll_sent ? ' Botul anunță grupul în cel mult un minut.' : '';
                setDeAnulat(null);
                void fa(
                  (t) => (scris ? seteazaAntrenament(t, zi, true, scris) : seteazaAntrenament(t, zi, true)),
                  `${dataLunga(zi)} e anulat.${anunt}`
                ).then((ok) => ok && setZiDeAnulat((z) => (z === zi ? '' : z)));
              }}
            >
              Anulează antrenamentul
            </Button>
          </div>
        </Dialog>
      )}

      {deReactivat && (
        <Dialog
          titlu={`Reactivezi antrenamentul de ${dataLunga(deReactivat.session_date)}?`}
          rol="alertdialog"
          onInchide={() => setDeReactivat(null)}
        >
          <p>
            {`Sondajul își recapătă butoanele și voturile, iar botul anunță grupul în cel mult un minut, pomenindu-i pe cei ${vinLa(deReactivat)} care au spus „Vin”.`}
          </p>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => setDeReactivat(null)}>
              Nu reactiva
            </Button>
            <Button compact data-css="admin-btn-accent"
              disabled={ocupat}
              onClick={() => {
                const zi = deReactivat.session_date;
                setDeReactivat(null);
                reactiveaza(zi);
              }}
            >
              Reactivează
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
