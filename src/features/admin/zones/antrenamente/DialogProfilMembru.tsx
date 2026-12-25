import { useCallback, useMemo } from 'react';
import { aziLaChisinau, ziLunaOra } from '../../../../shared/lib/formatare';
import { realizari } from '../../../../shared/lib/realizari';
import { useReguliRealizari } from '../../../../shared/lib/reguliRealizari';
import { useNow } from '../../../../shared/lib/useNow';
import { Dialog } from '../../../../shared/ui/Dialog';
import { Realizari } from '../../../../shared/ui/Realizari';
import { useAdminResource } from '../../data/useAdminResource';
import type { SalaDate, SalaMembru } from './api';
import { incarcaProfilFeedback } from './feedbackApi';
import { useObiective } from './obiectiveApi';
import { sesiuniPentruStatistici, zileleMembrului } from './model';
import { dataLunga, dataScurta, plusZile } from './sondaj';
import { Button } from '../../../../shared/ui/Button';
import styles from './DialogProfilMembru.module.css';

const RASPUNS = { yes: 'Vine', no: 'Nu vine', none: 'Fără răspuns' };

const activitateMembru = (date: SalaDate, membruId: string) => {
  const inceput = plusZile(date.azi, -29);
  const raspunsuri = new Map(
    date.raspunsuri.filter((r) => r.member_id === membruId).map((r) => [r.session_id, r])
  );
  const randuri = sesiuniPentruStatistici(date)
    .filter((s) => s.poll_sent && s.status !== 'cancelled' && s.session_date >= inceput &&
      s.session_date <= date.azi && s.eligibleIds.has(membruId))
    .sort((a, b) => b.session_date.localeCompare(a.session_date))
    .map((s) => ({ id: s.id, data: s.session_date, raspuns: raspunsuri.get(s.id) }));

  let totalRaspunsuri = 0;
  let totalVine = 0;
  let ultimaConfirmare: string | undefined;
  for (const { raspuns } of randuri) {
    if (!raspuns) continue;
    totalRaspunsuri += 1;
    if (raspuns.response === 'yes') totalVine += 1;
    if (Number.isFinite(Date.parse(raspuns.responded_at)) &&
      (!ultimaConfirmare || Date.parse(raspuns.responded_at) > Date.parse(ultimaConfirmare))) {
      ultimaConfirmare = raspuns.responded_at;
    }
  }
  return { randuri, totalRaspunsuri, totalVine, ultimaConfirmare };
};

export const DialogProfilMembru = ({
  membru, dateSala, onInchide,
}: {
  membru: SalaMembru;
  dateSala: SalaDate;
  onInchide: () => void;
}) => {
  const contLegat = membru.telegram_user_id !== null;
  const incarca = useCallback(async (token: string, signal: AbortSignal) => ({
    profil: await incarcaProfilFeedback(token, membru.id, signal),
  }), [membru.id]);
  const { date, eroare, reincarca } = useAdminResource(incarca, null, {
    queryKey: ['antrenamente', 'profil', membru.id, membru.telegram_user_id],
    enabled: contLegat,
    resetKey: membru.telegram_user_id,
  });
  const { randuri, totalRaspunsuri, totalVine, ultimaConfirmare } = useMemo(
    () => activitateMembru(dateSala, membru.id),
    [dateSala, membru.id],
  );
  const acum = useNow(60_000);
  const { reguli, eroare: faraReguli } = useReguliRealizari();
  const reusite = useMemo(
    () => reguli && realizari(zileleMembrului(dateSala, membru.id, acum), aziLaChisinau(acum), reguli),
    [dateSala, membru.id, acum, reguli],
  );
  const profil = date?.profil;
  const profilSalvat = profil === 'migrare_lipsa' ? null : profil;
  const nume = profilSalvat?.full_name?.trim() || profilSalvat?.display_name.trim() || membru.full_name;
  const dataNasterii = profilSalvat?.birth_date;
  const { date: oameni, eroare: faraObiective } = useObiective();
  const obiective = oameni?.find((om) => om.member_id === membru.id)?.goals.filter((o) => !o.achieved_at) ?? [];
  const initiale = nume.trim().split(/\s+/).slice(0, 2).map((parte) => [...parte][0]).join('').toUpperCase();
  const stareProfil = !contLegat ? 'Leagă un cont Telegram pentru a vedea profilul completat de membru.'
    : profil === 'migrare_lipsa' ? 'Profilul completat va fi disponibil după aplicarea migrării pentru profiluri.'
    : eroare ? 'Profilul completat nu s-a putut încărca.'
    : !date ? 'Se încarcă profilul completat…'
    : null;

  return (
    <Dialog titlu="Profil membru" onInchide={onInchide} clasa={styles.dialog}>
      <header className={styles.antet}>
        <span className={styles.avatar} aria-hidden="true">{initiale}</span>
        <div>
          <h3 tabIndex={-1} data-focus-initial="">{nume}</h3>
          <p>
            {nume !== membru.full_name && <>{membru.full_name} · </>}
            Membru din <time dateTime={membru.join_date}>{dataScurta(membru.join_date)} {membru.join_date.slice(0, 4)}</time>
          </p>
        </div>
      </header>
      {dataNasterii && <p>Data nașterii <time dateTime={dataNasterii}>{dataScurta(dataNasterii)} {dataNasterii.slice(0, 4)}</time></p>}
      <div className={styles.obiectiv}>
        <span>Obiective</span>
        {obiective.map((o) => <div key={o.id}>
          <p className={styles.scop}>{o.text}</p>
          <p>{o.reply ? `${o.reply_by}: ${o.reply}` : 'Fără răspuns încă.'}</p>
        </div>)}
        {!obiective.length && <p role="status">{faraObiective ? 'Obiectivele nu s-au putut încărca.' : oameni ? 'Niciun obiectiv salvat.' : 'Se încarcă obiectivele…'}</p>}
        {stareProfil && <p role="status">{stareProfil}</p>}
        {eroare && (
          <Button compact variant="ghost" data-css="admin-btn-ghost"
            onClick={() => void reincarca()}>
            Încearcă din nou
          </Button>
        )}
      </div>
      <section>
        <div className={styles.titluActivitate}>
          <h3>Realizări</h3>
          <span>{reguli?.active === false ? 'Ascunse în conturile membrilor' : 'Le mai vede doar membrul, în contul lui'}</span>
        </div>
        {!reusite ? <p role="status">{faraReguli ? 'Realizările nu s-au putut încărca.' : 'Se încarcă realizările…'}</p>
          : reusite.obtinute.length ? <Realizari {...reusite} subtitlu="h4" /> : <p>Încă nicio realizare.</p>}
      </section>
      <section>
        <div className={styles.titluActivitate}>
          <h3>Activitate</h3>
          <span>Ultimele 30 de zile</span>
        </div>
        <p>Din sondajele de antrenament și corecturile organizatorilor.</p>
        <dl className={styles.indicatori}>
          <div><dt>Răspunsuri înregistrate</dt><dd>{totalRaspunsuri} / {randuri.length}</dd></div>
          <div><dt>Răspunsuri „Vine”</dt><dd>{totalVine}</dd></div>
          <div>
            <dt>Ultimul răspuns înregistrat</dt>
            <dd>{ultimaConfirmare ? <time dateTime={ultimaConfirmare}>{ziLunaOra(ultimaConfirmare)}</time> : '—'}</dd>
          </div>
        </dl>
        {randuri.length > 0 ? (
          <table className={styles.istoric} aria-label="Sondaje de antrenament">
            <thead>
              <tr><th scope="col">Sondaj de antrenament</th><th scope="col">Răspuns</th></tr>
            </thead>
            <tbody>
              {randuri.map(({ id, data, raspuns }) => (
                <tr key={id}>
                  <th scope="row"><time dateTime={data}>{dataLunga(data)}</time></th>
                  <td data-raspuns={raspuns?.response ?? 'none'}>{RASPUNS[raspuns?.response ?? 'none']}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p>Niciun sondaj eligibil în această perioadă.</p>}
      </section>
      <div className={styles.actiuni}>
        <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={onInchide}>
          Închide
        </Button>
      </div>
    </Dialog>
  );
};
