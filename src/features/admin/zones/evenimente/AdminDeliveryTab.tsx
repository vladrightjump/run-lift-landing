import shared1 from './EvenimenteStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import styles from './livrare/Livrare.module.css';
import { useMemo, useState } from 'react';
import { toCsv } from '../../data/csv';
import type { AdminEmailLogEntry, AdminRegistration } from './api';
import { motivEsec as motiv, ultimaIncercarePerCheie, emailuriRetrimisibile, emailuriRejucabile, participantiFaraEmail } from './deliveryLog';
import { MOD_LABELS } from './livrare/etichete';
import { FaraEmail } from './livrare/FaraEmail';
import { FisaAcoperire } from './livrare/FisaAcoperire';
import { JurnalLivrare } from './livrare/JurnalLivrare';
import { useRetrimiteri } from './livrare/useRetrimiteri';
import { GrupRadio } from '../../../../shared/ui/GrupRadio';
import { Button } from '../../../../shared/ui/Button';

type Props = {
  editie: number;
  log: AdminEmailLogEntry[] | null;
  /** Participanții ediției — ca să vedem cine n-a primit NIMIC. */
  participanti: AdminRegistration[];
  /** Ediție de arhivă: nu retrimitem emailuri în trecut. */
  readOnly: boolean;
  onRefresh: () => void;
};

type Filtru = 'toate' | 'esuate' | 'trimise' | 'fara-email';

export const AdminDeliveryTab = ({
  editie,
  log,
  participanti,
  readOnly,
  onRefresh,
}: Props) => {
  const [filtru, setFiltru] = useState<Filtru>('toate');
  const [query, setQuery] = useState('');
  const [deschis, setDeschis] = useState<string | null>(null);
  const { retrimit, sendingId, rejucatId, retrimiteEsuate, rejoaca, trimiteConfirmare } =
    useRetrimiteri({ editie, readOnly, onRefresh });

  const intrari = useMemo(() => log ?? [], [log]);

  // Ultima încercare pentru fiecare (adresă + subiect). O retrimitere reușită
  // „repară" un eșec vechi, deci contorul de eșecuri se uită doar la ultima stare.
  const ultimele = useMemo(() => ultimaIncercarePerCheie(intrari), [intrari]);

  const nelivrate = useMemo(
    () => [...ultimele.values()].filter((e) => e.status === 'esuat'),
    [ultimele]
  );

  /**
   * Ce putem retrimite de aici: DOAR emailurile trimise manual din backoffice.
   *
   * Retrimiterea reface mesajul din jurnal și-l trece prin modul `admin`, care nu
   * știe de contextul celorlalte moduri:
   *  • `broadcast` — textul e salvat ÎNAINTE ca funcția Edge să adauge linkul de
   *    dezabonare, iar modul `admin` nu-l adaugă deloc; în plus s-ar sări peste
   *    filtrul `dezabonat_la is null`, deci ar pleca email și către cine s-a
   *    dezabonat între timp;
   *  • `info` (double opt-in) — s-ar sări peste cooldown-ul de 10 minute și peste
   *    `mark_confirmation_sent`, deci adresa ar rămâne eligibilă pentru încă unul;
   *  • `confirm`/`promoted` — se re-declanșează din fluxul lor, nu de aici.
   * Pentru astea reîncercarea corectă e din fluxul propriu, nu o retrimitere oarbă.
   */
  const retrimisibile = useMemo(() => emailuriRetrimisibile(nelivrate), [nelivrate]);

  /**
   * Eșecurile care se pot REJUCA prin fluxul modului lor.
   *
   * Rejucarea nu contrazice motivele de mai sus — le respectă pe altă cale: nu
   * reia textul din jurnal, ci reconstruiește mesajul din șablon și din starea
   * de ACUM a destinatarului. Linkul de dezabonare se readaugă, `{link_renunt}`
   * primește tokenul curent, iar cine s-a dezabonat între timp nu mai e
   * destinatar (serverul refuză, cu motiv).
   */
  const rejucabile = useMemo(() => emailuriRejucabile(nelivrate), [nelivrate]);
  const nerezolvabile = nelivrate.length - retrimisibile.length - rejucabile.length;

  // Participanți care nu apar deloc în jurnal — n-au primit niciun email.
  const fataDeEmail = useMemo(
    () => participantiFaraEmail(participanti, intrari),
    [participanti, intrari]
  );

  const nrTrimise = intrari.filter((e) => e.status === 'trimis').length;
  const destinatari = new Set(intrari.map((e) => e.email.toLowerCase())).size;

  // „Nelivrate" = ultima încercare per adresă+subiect e eșec. Un eșec urmat de o
  // retrimitere reușită NU mai apare aici — altfel contorul din etichetă (care
  // numără exact asta) ar arăta altceva decât lista de dedesubt.
  const idNelivrate = useMemo(() => new Set(nelivrate.map((e) => e.id)), [nelivrate]);

  const q = query.trim().toLowerCase();
  const filtrate = intrari.filter((e) => {
    if (filtru === 'esuate' && !idNelivrate.has(e.id)) return false;
    if (filtru === 'trimise' && e.status !== 'trimis') return false;
    if (!q) return true;
    return `${e.email} ${e.nume} ${e.subiect}`.toLowerCase().includes(q);
  });

  const golul =
    log === null
      ? 'Se încarcă…'
      : filtrate.length > 0
        ? null
        : query
          ? 'Nicio potrivire pentru căutarea ta.'
          : intrari.length === 0
            ? 'Niciun email trimis pentru ediția asta încă. Jurnalul se completează automat de la prima trimitere.'
            : 'Nimic pe filtrul ăsta.';

  const exportCsv = () => {
    // Filtrul „fără niciun email" arată participanți, nu rânduri de jurnal —
    // exportul trebuie să scoată exact ce e pe ecran.
    const header =
      filtru === 'fara-email'
        ? ['Nume', 'Telefon', 'Email', 'Înscris', 'Status']
        : ['Data', 'Nume', 'Email', 'Tip', 'Subiect', 'Status', 'Cod', 'Motiv'];
    const lines =
      filtru === 'fara-email'
        ? fataDeEmail.map((p) => [
            p.nume,
            p.telefon,
            p.email,
            new Date(p.created_at).toLocaleString('ro-RO'),
            'niciun email',
          ])
        : filtrate.map((e) => [
            new Date(e.created_at).toLocaleString('ro-RO'),
            e.nume,
            e.email,
            MOD_LABELS[e.mod] ?? e.mod,
            e.subiect,
            e.status === 'trimis' ? 'trimis' : 'eșuat',
            e.provider_status === null ? '' : String(e.provider_status),
            e.status === 'esuat' ? motiv(e) : '',
          ]);
    const csv = toCsv([header, ...lines]);
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download =
      filtru === 'fara-email'
        ? `run-lift-fara-email-editia-${editie}.csv`
        : `run-lift-livrare-editia-${editie}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className={`${adminStyles['admin-table-section']} ${styles['admin-livrare-panou']}`} data-css="admin-table-section">
      <div className={adminStyles['admin-stats']} data-css="admin-stats">
        <div className={adminStyles['admin-stat']} data-css="admin-stat">
          <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Emailuri trimise</span>
          <span className={`${adminStyles['admin-stat-value']} ${adminStyles['accent']}`} data-css="admin-stat-value accent">{nrTrimise}</span>
        </div>
        <div className={adminStyles['admin-stat']} data-css="admin-stat">
          <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Nelivrate acum</span>
          <span className={`${adminStyles['admin-stat-value']}${nelivrate.length > 0 ? ' low' : ''}`} data-css={`admin-stat-value${nelivrate.length > 0 ? ' low' : ''}`}>
            {nelivrate.length}
          </span>
        </div>
        <div className={adminStyles['admin-stat']} data-css="admin-stat">
          <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Adrese atinse</span>
          <span className={adminStyles['admin-stat-value']} data-css="admin-stat-value">{destinatari}</span>
        </div>
        <div className={adminStyles['admin-stat']} data-css="admin-stat">
          <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Participanți fără niciun email</span>
          <span className={`${adminStyles['admin-stat-value']}${fataDeEmail.length > 0 ? ' low' : ''}`} data-css={`admin-stat-value${fataDeEmail.length > 0 ? ' low' : ''}`}>
            {fataDeEmail.length}
          </span>
        </div>
      </div>

      <FisaAcoperire participanti={participanti} intrari={intrari} />

      {/* Patru variante exclusive, deci un grup radio. Erau butoane a caror
          selectie se vedea numai prin clasa `activ`: un cititor de ecran nu
          putea spune care filtru e pornit. */}
      <div className={shared1['admin-sursa-tabs']} data-css="admin-sursa-tabs">
        <GrupRadio
          eticheta="Ce arăți"
          valoare={filtru}
          onSchimba={setFiltru}
          optiuni={[
            { valoare: 'toate', eticheta: `Toate (${intrari.length})` },
            { valoare: 'trimise', eticheta: `Trimise (${nrTrimise})` },
            { valoare: 'esuate', eticheta: `Nelivrate (${nelivrate.length})` },
            {
              valoare: 'fara-email',
              eticheta: `Fără niciun email (${fataDeEmail.length})`,
              descriere: 'Participanți care n-au primit nimic — nu rânduri de jurnal',
            },
          ]}
        />
      </div>

      {!readOnly && nerezolvabile > 0 && (
        <div className={adminStyles['admin-banner']} data-css="admin-banner" role="status">
          <strong>
            {nerezolvabile}{' '}
            {nerezolvabile === 1 ? 'email nelivrat nu se poate' : 'emailuri nelivrate nu se pot'}{' '}
            repara de aici.
          </strong>{' '}
          Restul se rejoacă acum din rândul lor, prin fluxul modului: mesajul se reconstruiește din
          șablon și din datele de acum ale destinatarului, deci linkul de dezabonare se readaugă și
          cine s-a dezabonat între timp nu mai primește. Cele rămase își spun motivul în rând —
          deschide-le.
        </div>
      )}

      <div className={adminStyles['admin-table-head']} data-css="admin-table-head">
        <h2>Livrare emailuri · ediția {editie}</h2>
        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <input
            type="text"
            className={shared1['admin-search']} data-css="admin-search"
            placeholder="Caută nume, email, subiect…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {!readOnly && retrimisibile.length > 0 && (
            <Button compact variant="secondary" data-css="admin-btn-outline"
              onClick={() => retrimiteEsuate(retrimisibile)}
              disabled={retrimit}
            >
              {retrimit ? 'Se retrimite…' : `Retrimite nelivratele (${retrimisibile.length})`}
            </Button>
          )}
          <Button compact data-css="admin-btn-accent" onClick={exportCsv}>
            Export CSV
          </Button>
        </div>
      </div>

      {filtru === 'fara-email' ? (
        <FaraEmail participanti={fataDeEmail} readOnly={readOnly} sendingId={sendingId} onTrimite={trimiteConfirmare} />
      ) : (
        <JurnalLivrare
          randuri={filtrate}
          gol={golul}
          deschis={deschis}
          onDeschide={setDeschis}
          readOnly={readOnly}
          rejucatId={rejucatId}
          onRejoaca={rejoaca}
        />
      )}
    </section>
  );
};
