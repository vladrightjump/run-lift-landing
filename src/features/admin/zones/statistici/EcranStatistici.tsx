import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import sharedSala from '../antrenamente/SalaStyles.module.css';
import styles from './EcranStatistici.module.css';
import { useMemo, useState } from 'react';
import { useSala } from '../antrenamente/useSala';
import { useAdminResource } from '../../data/useAdminResource';
import { listEditions, listRegistrations, type AdminRegistration } from '../evenimente/api';
import { toCsv } from '../../../../shared/lib/csv';
import {
  dataScurtaAn, lunaScurta, statisticiEvenimente, statisticiGrup,
  type LunaGrup,
} from './calcul';

/** Toate edițiile, cu înscrișii lor: o cerere pentru listă, apoi câte una pe ediție. */
const incarcaToateEditiile = async (token: string, signal: AbortSignal): Promise<AdminRegistration[]> => {
  const editii = await listEditions(token, signal);
  const liste = await Promise.all(editii.map((e) => listRegistrations(token, e.editie, signal)));
  return liste.flat();
};

const descarca = (nume: string, randuri: string[][]) => {
  const blob = new Blob(['\ufeff' + toCsv(randuri)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nume;
  a.click();
  URL.revokeObjectURL(a.href);
};

const virgula = (n: number) => String(n).replace('.', ',');

type Masura = 'medie' | 'oameni';
const MASURI: [Masura, string][] = [
  ['medie', 'Media la un antrenament'],
  ['oameni', 'Oameni diferiți în lună'],
];

/** Bare pe luni pentru o singură măsură; numărul stă deasupra barei, tabelul de sub grafic dă restul. */
const GraficLuni = ({ luni, masura, cea }: { luni: LunaGrup[]; masura: Masura; cea: string | null }) => {
  const max = Math.max(1, ...luni.map((l) => l[masura]));
  return (
    <div className={styles.grafic} role="list" aria-label={MASURI.find(([m]) => m === masura)![1] + ', pe luni'}>
      {luni.map((l) => {
        const valoare = l[masura];
        const titlu = `${lunaScurta(l.luna)}: ${virgula(valoare)} ${masura === 'medie' ? 'oameni în medie' : 'oameni diferiți'} · ${l.antrenamente} antrenamente · ${l.noi} noi`;
        return (
          <div key={l.luna} role="listitem" className={styles.coloana} title={titlu} aria-label={titlu}>
            <span className={styles.valoare}>{l.antrenamente ? virgula(valoare) : '–'}</span>
            <span className={styles.bara} data-cea={l.luna === cea ? '' : undefined} style={{ height: `${(valoare / max) * 100}%` }} />
            <span className={styles.eticheta}>{lunaScurta(l.luna)}</span>
          </div>
        );
      })}
    </div>
  );
};

export const EcranStatistici = () => {
  const { date, eroare } = useSala();
  const evenimente = useAdminResource(incarcaToateEditiile, null, { queryKey: ['statistici', 'editii'] });
  const [masura, setMasura] = useState<Masura>('medie');

  const grup = useMemo(
    () => (date ? statisticiGrup(date.antrenamente, date.raspunsuri, date.membri, date.azi) : null),
    [date]
  );
  const ev = useMemo(() => (evenimente.date ? statisticiEvenimente(evenimente.date) : null), [evenimente.date]);

  if (!grup) {
    return (
      <p className={adminStyles['admin-config-hint']} role="status">
        {eroare ? 'Nu s-au putut încărca statisticile. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const record = grup.topAntrenamente[0];
  const fataCheckIn = ev && ev.editii.every((e) => e.prezenti === null);

  return (
    <div className={sharedSala['admin-sala'] + ' ' + styles.ecran}>
      <section aria-labelledby="stat-total">
        <h3 id="stat-total" className={styles.titlu}>De la început</h3>
        <dl className={styles.cifre}>
          <div className={styles.cifra}>
            <dt>antrenamente în parc</dt>
            <dd>{grup.antrenamente}</dd>
            <span className={styles.sub}>{grup.prima ? 'din ' + dataScurtaAn(grup.prima) : '—'}</span>
          </div>
          <div className={styles.cifra}>
            <dt>oameni diferiți la antrenamente</dt>
            <dd>{grup.oameni}</dd>
            <span className={styles.sub}>{grup.prezente} prezențe în total</span>
          </div>
          <div className={styles.cifra}>
            <dt>cel mai plin antrenament</dt>
            <dd>{record?.oameni ?? 0}</dd>
            <span className={styles.sub}>{record ? dataScurtaAn(record.data) : '—'}</span>
          </div>
          <div className={styles.cifra}>
            <dt>oameni la evenimente</dt>
            <dd>{ev ? ev.oameni : '…'}</dd>
            <span className={styles.sub}>{ev ? `${ev.inscrieri} înscrieri în ${ev.editii.length} ediții` : 'se încarcă'}</span>
          </div>
          <div className={styles.cifra}>
            <dt>au revenit la încă o ediție</dt>
            <dd>{ev ? ev.revin : '…'}</dd>
            <span className={styles.sub}>{ev && ev.oameni ? `${Math.round((ev.revin / ev.oameni) * 100)}% dintre ei` : ''}</span>
          </div>
          <div className={styles.cifra}>
            <dt>cea mai bună lună</dt>
            <dd>{grup.ceaMaiBunaLuna ? virgula(grup.ceaMaiBunaLuna.medie) : '—'}</dd>
            <span className={styles.sub}>{grup.ceaMaiBunaLuna ? `oameni în medie, ${lunaScurta(grup.ceaMaiBunaLuna.luna)}` : ''}</span>
          </div>
        </dl>
        <p className={adminStyles['admin-config-hint']}>
          Grupul din parc: cine a apăsat „Vin” sau a fost bifat de un organizator (din admin sau cu /prezenta în Telegram),
          la antrenamentele ținute. Organizatorii nu intră în cifre.
        </p>
      </section>

      {grup.luni.length > 0 && (
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-luni">
          <div className={styles.antet}>
            <h3 id="stat-luni">Lună de lună, în parc</h3>
            <div className={adminStyles['admin-cs-comutator']} role="group" aria-label="Ce arată graficul">
              {MASURI.map(([m, eticheta]) => (
                <button key={m} type="button" className={`${sharedSala['admin-sala-filtru']}${masura === m ? ' activ' : ''}`}
                  aria-pressed={masura === m} onClick={() => setMasura(m)}>
                  {eticheta}
                </button>
              ))}
            </div>
          </div>
          <GraficLuni luni={grup.luni} masura={masura} cea={grup.ceaMaiBunaLuna?.luna ?? null} />
          <div className={styles.tabelWrap}>
            <table className={styles.tabel}>
              <thead>
                <tr><th>Luna</th><th>Antrenamente</th><th>Media</th><th>Oameni diferiți</th><th>Noi</th><th>N-au mai venit</th></tr>
              </thead>
              <tbody>
                {[...grup.luni].reverse().map((l) => (
                  <tr key={l.luna}>
                    <th scope="row">{lunaScurta(l.luna)}</th>
                    <td>{l.antrenamente}</td>
                    <td>{virgula(l.medie)}</td>
                    <td>{l.oameni}</td>
                    <td>{l.noi}</td>
                    <td>{l.pierduti || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={adminStyles['admin-config-hint']}>
            „Noi” au venit prima dată în luna aceea. „N-au mai venit”: ultima lor venire a fost în luna aceea.
          </p>
          <div className={adminStyles['admin-table-actions']}>
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-grup-pe-luni.csv', [
              ['Luna', 'Antrenamente', 'Prezențe', 'Media', 'Oameni diferiți', 'Noi', 'N-au mai venit'],
              ...grup.luni.map((l) => [l.luna, String(l.antrenamente), String(l.prezente), virgula(l.medie), String(l.oameni), String(l.noi), String(l.pierduti)]),
            ])}>Export CSV</button>
          </div>
        </section>
      )}

      <div className={styles.doua}>
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-top">
          <h3 id="stat-top">Cele mai pline antrenamente</h3>
          <ol className={styles.lista}>
            {grup.topAntrenamente.map((a) => (
              <li key={a.id}><span>{dataScurtaAn(a.data)}</span><strong>{a.oameni}</strong></li>
            ))}
          </ol>
        </section>
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-zile">
          <h3 id="stat-zile">Pe zile</h3>
          <ol className={styles.lista}>
            {grup.zile.map((z) => (
              <li key={z.zi}><span>{z.zi} · {z.antrenamente} antrenamente</span><strong>{virgula(z.medie)}</strong></li>
            ))}
          </ol>
          <p className={adminStyles['admin-config-hint']}>Media oamenilor la un antrenament din ziua aceea.</p>
          {grup.retentie && (
            <>
              <h3 className={styles.titluMic}>Cine rămâne</h3>
              <p className={styles.text}>
                Dintre cei <strong>{grup.retentie.noi}</strong> care au început acum peste o lună,{' '}
                <strong>{grup.retentie.revenitDupaO_luna}</strong> au mai venit în prima lună, iar{' '}
                <strong>{grup.retentie.activi}</strong> au venit și în ultimele 30 de zile.
              </p>
            </>
          )}
        </section>
      </div>

      <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-loiali">
        <h3 id="stat-loiali">Cei mai constanți în parc</h3>
        <div className={styles.tabelWrap}>
          <table className={styles.tabel}>
            <thead><tr><th>Nume</th><th>Antrenamente</th><th>Cea mai lungă serie</th><th>Din</th><th>Ultima dată</th></tr></thead>
            <tbody>
              {grup.loiali.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.nume}</th>
                  <td>{m.prezente}</td>
                  <td>{m.serie} săpt.</td>
                  <td>{dataScurtaAn(m.prima)}</td>
                  <td>{dataScurtaAn(m.ultima)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={adminStyles['admin-config-hint']}>Seria: săptămâni la rând cu cel puțin un antrenament. O săptămână fără niciun antrenament ținut nu o rupe.</p>
      </section>

      <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-editii">
        <h3 id="stat-editii">Evenimentele, ediție cu ediție</h3>
        {!ev ? (
          <p className={adminStyles['admin-config-hint']} role="status">
            {evenimente.eroare ? 'Nu s-au putut încărca edițiile.' : 'Se încarcă edițiile…'}
          </p>
        ) : (
          <>
            <div className={styles.tabelWrap}>
              <table className={styles.tabel}>
                <thead><tr><th>Ediția</th><th>Înscriși</th><th>Au venit</th><th>Noi</th><th>Reveniți</th></tr></thead>
                <tbody>
                  {[...ev.editii].reverse().map((e) => (
                    <tr key={e.editie} data-record={e === ev.record ? '' : undefined}>
                      <th scope="row">Ediția {e.editie}{e === ev.record ? ' · record' : ''}</th>
                      <td>{e.inscrisi}</td>
                      <td>{e.prezenti ?? '—'}</td>
                      <td>{e.noi}</td>
                      <td>{e.revenire}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {fataCheckIn && (
              <p className={adminStyles['admin-config-hint']}>
                „Au venit” rămâne gol până când bifați prezența la check-in (Evenimente → Participanți). Fără ea știm doar cine s-a înscris.
              </p>
            )}
            {ev.fideli.length > 0 && (
              <>
                <h3 className={styles.titluMic}>Cei mai fideli</h3>
                <ol className={styles.lista}>
                  {ev.fideli.map((p) => (
                    <li key={p.nume + p.editii}><span>{p.nume}</span><strong>{p.editii} ediții</strong></li>
                  ))}
                </ol>
                <p className={adminStyles['admin-config-hint']}>Aceeași persoană = același email, la oricare ediție.</p>
              </>
            )}
            <div className={adminStyles['admin-table-actions']}>
              <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-editii.csv', [
                ['Ediția', 'Înscriși', 'Au venit', 'Noi', 'Reveniți'],
                ...ev.editii.map((e) => [String(e.editie), String(e.inscrisi), e.prezenti == null ? '' : String(e.prezenti), String(e.noi), String(e.revenire)]),
              ])}>Export CSV</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
