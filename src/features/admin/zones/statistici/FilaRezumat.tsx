import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './EcranStatistici.module.css';
import { Icon } from '../../../../shared/ui/Icon';
import { dataScurtaAn, type StatisticiEvenimente, type StatisticiGrup } from './calcul';
import type { Fila } from './configurare';
import { Tendinta, virgula } from './Grafice';
import { Cifra } from './parti';

/** Numele primului, sau „n oameni" când mai mulți au același scor. */
const cuEgali = <T,>(lista: T[], nume: (x: T) => string, scor: (x: T) => number) => {
  if (!lista.length) return '—';
  const egali = lista.filter((x) => scor(x) === scor(lista[0])).length;
  return egali > 1 ? `${egali} oameni` : nume(lista[0]);
};

/**
 * Tot istoricul, fără filtre: câte o privire pe parc și pe evenimente, apoi
 * recordurile. Fiecare card duce la secțiunea cu detalii.
 */
export const FilaRezumat = ({ grup, ev, eroareEv, onDeschide }: {
  grup: StatisticiGrup;
  ev: StatisticiEvenimente | null;
  eroareEv: boolean;
  onDeschide: (fila: Fila) => void;
}) => {
  const record = grup.topAntrenamente[0];
  const constant = grup.loiali[0];
  const serie = [...grup.loiali].sort((a, b) => b.serie - a.serie)[0];
  const cuDate = grup.perioade.filter((p) => p.antrenamente > 0);
  const recorduri: { titlu: string; valoare: string; context: string }[] = [
    { titlu: 'Cel mai plin antrenament', valoare: record ? `${record.oameni} oameni` : '—', context: record ? dataScurtaAn(record.data) : '' },
    { titlu: 'Cea mai bună lună', valoare: grup.ceaMaiBuna ? `${virgula(grup.ceaMaiBuna.medie)} în medie` : '—', context: grup.ceaMaiBuna?.eticheta ?? '' },
    { titlu: 'Cel mai constant în parc', valoare: constant?.nume ?? '—', context: constant ? `${constant.prezente} antrenamente` : '' },
    { titlu: 'Cea mai lungă serie', valoare: serie?.nume ?? '—', context: serie ? `${serie.serie} săptămâni la rând` : '' },
    ...(ev ? [
      { titlu: 'Cea mai mare ediție', valoare: ev.record ? `Ediția ${ev.record.editie}` : '—', context: ev.record ? `${ev.record.inscrisi} înscriși` : '' },
      { titlu: 'Cel mai fidel la evenimente', valoare: cuEgali(ev.fideli, (p) => p.nume, (p) => p.editii), context: ev.fideli[0] ? `câte ${ev.fideli[0].editii} ediții` : '' },
    ] : []),
  ];

  return (
    <>
      <div className={styles.doua}>
        <section className={styles.card} aria-labelledby="rez-parc">
          <header className={styles.antetSectiune}>
            <div>
              <h3 id="rez-parc">Grupul din parc</h3>
              <p className={styles.subtitlu}>{grup.prima ? `De la ${dataScurtaAn(grup.prima)} până azi.` : 'Niciun antrenament ținut încă.'}</p>
            </div>
          </header>
          <dl className={styles.cifre} data-coloane="3">
            <Cifra eticheta="antrenamente în parc" valoare={grup.antrenamente} />
            <Cifra eticheta="oameni diferiți la antrenamente" valoare={grup.oameni} />
            <Cifra eticheta="oameni la un antrenament, în medie" valoare={virgula(grup.medie)}>
              <Tendinta valori={cuDate.map((p) => p.medie)} eticheta="Media lună de lună" />
            </Cifra>
          </dl>
          <div className={styles.subsol}>
            <span className={styles.nota}>Organizatorii nu intră în cifre.</span>
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => onDeschide('parc')}>Detalii despre parc<Icon nume="dreapta" marime={18} /></button>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="rez-ev">
          <header className={styles.antetSectiune}>
            <div>
              <h3 id="rez-ev">Evenimente</h3>
              <p className={styles.subtitlu}>{ev ? `Toate cele ${ev.editii.length} ediții.` : eroareEv ? 'Nu s-au putut încărca edițiile.' : 'Se încarcă edițiile…'}</p>
            </div>
          </header>
          <dl className={styles.cifre} data-coloane="3">
            <Cifra eticheta="oameni la evenimente" valoare={ev ? ev.oameni : '…'} />
            <Cifra eticheta="au venit la cel puțin două ediții" valoare={ev ? ev.revin : '…'}>
              <span className={styles.sub}>{ev && ev.oameni ? `${Math.round((ev.revin / ev.oameni) * 100)}% dintre ei` : ''}</span>
            </Cifra>
            <Cifra eticheta="înscrieri în total" valoare={ev ? ev.inscrieri : '…'} />
          </dl>
          <div className={styles.subsol}>
            <span className={styles.nota}>Aceeași persoană = același email.</span>
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => onDeschide('evenimente')}>Detalii despre ediții<Icon nume="dreapta" marime={18} /></button>
          </div>
        </section>
      </div>

      <section className={styles.card} aria-labelledby="rez-recorduri">
        <header className={styles.antetSectiune}>
          <div>
            <h3 id="rez-recorduri">Recordurile</h3>
            <p className={styles.subtitlu}>Cele mai bune momente, de la început.</p>
          </div>
        </header>
        <dl className={styles.recorduri}>
          {recorduri.map((r) => (
            <div key={r.titlu}>
              <dt>{r.titlu}</dt>
              <dd><strong>{r.valoare}</strong>{r.context && <span>{r.context}</span>}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
};
