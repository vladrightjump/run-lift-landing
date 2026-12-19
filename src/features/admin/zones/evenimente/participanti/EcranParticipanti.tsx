import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from './EcranParticipanti.module.css';
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { AdminEmailLogEntry, AdminEvent, AdminRegistration, AdminWaitlistEntry } from '../api';
import { AdminActivitate } from '../AdminActivitate';
import { AdminAsteptare } from '../AdminAsteptare';
import { AdminCifre } from '../AdminCifre';
import { AdminRandAdaugare } from '../AdminRandAdaugare';
import { AdminSkeleton } from '../AdminSkeleton';
import { acoperire } from '../deliveryLog';
import type { StareCelula } from '../deliveryLog';
import { rezumaAcoperire } from '../dashboardRezumate';
import { ziSiLuna } from '../../../../../shared/lib/formatare';
import type { Participanti } from './useParticipanti';

type Props = {
  participanti: Participanti;
  /** Ediția afișată; pe arhivă diferă de cea curentă. */
  editie: number;
  arhiva: boolean;
  rows: AdminRegistration[] | null;
  waitlist: AdminWaitlistEntry[] | null;
  emailLog: AdminEmailLogEntry[] | null;
  events: AdminEvent[] | null;
  loadError: boolean;
  locuri: number;
  locuriAsteptare: number;
  nelivrate: number;
  onLivrare: () => void;
};

/** Cifrele, tabelul de înscriși, lista de așteptare și activitatea ediției. */
export const EcranParticipanti = ({
  participanti: p, editie, arhiva, rows, waitlist, emailLog, events, loadError,
  locuri, locuriAsteptare, nelivrate, onLivrare,
}: Props) => {
  const all = useMemo(() => rows ?? [], [rows]);
  const waitAll = waitlist ?? [];
  const q = p.query.trim().toLowerCase();
  const filtered = all.filter(
    (r) => !q || `${r.nume} ${r.telefon} ${r.email}`.toLowerCase().includes(q)
  );

  // Acoperirea per participant — pentru indicatorul din tabel.
  //
  // Înainte aici stătea „ultimul email", o hartă cheiată DOAR pe adresă: orice
  // trimitere reușită ulterioară acoperea un eșec anterior, așa că o bifă verde
  // putea coexista cu un reminder care n-a ajuns niciodată. Acum indicatorul
  // citește aceeași fișă ca tabul „Livrare", pe comunicare, nu pe adresă.
  const acoperirePerId = useMemo(() => {
    const m = new Map<string, Record<string, StareCelula>>();
    for (const r of acoperire(all, emailLog ?? [])) m.set(r.participant.id, r.celule);
    return m;
  }, [all, emailLog]);

  return (
    <>
      {/* Capacitatea (TOTAL_SLOTS) e a ediției CURENTE — pe arhivă ar minți
          (ediția 1 a avut 30 de locuri, nu 20), deci acolo arătăm doar cifrele reale. */}
      <AdminCifre
        inscrisi={all.length}
        peAsteptare={waitAll.length}
        TOTAL_SLOTS={locuri}
        WAITLIST_SLOTS={locuriAsteptare}
        nelivrate={nelivrate}
        arhiva={arhiva}
      />

      <section className={adminStyles['admin-table-section']} data-css="admin-table-section">
        <div className={`${adminStyles['admin-table-head']} ` + styles['admin-participanti-head']} data-css="admin-table-head admin-participanti-head">
          <h2>Participanți · ediția {editie}</h2>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <input
              // `search`, nu `text`: aduce butonul nativ de golire și
              // tastatura potrivită pe mobil. Nici corectorul, nici
              // autocompletarea n-au ce căuta pe nume proprii și adrese.
              type="search"
              className={shared1['admin-search']} data-css="admin-search"
              placeholder="Caută nume, telefon, email…"
              aria-label="Caută în lista de participanți"
              autoComplete="off"
              spellCheck={false}
              value={p.query}
              onChange={(e) => p.setQuery(e.target.value)}
            />
            {/* Doar cât filtrul e activ: pe lista întreagă, numărul e deja în
                cartonașul „Înscriși" de deasupra. */}
            {q && (
              <span className={styles['admin-table-rezultate']} data-css="admin-table-rezultate" role="status">
                {filtered.length} din {all.length}
              </span>
            )}
            {!arhiva && (
              <button
                type="button"
                className={shared1['admin-btn-outline']} data-css="admin-btn-outline"
                onClick={p.comutaAdaugare}
              >
                + Adaugă
              </button>
            )}
            <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" onClick={() => p.exportCsv(editie)}>
              Export CSV
            </button>
          </div>
        </div>

        <AdminRandAdaugare
          {...p.rand}
          arhiva={arhiva}
          onSalveaza={p.salveaza}
          onRenunta={p.renunta}
        />
        <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
          <div className={`${adminStyles['admin-table']} ${styles['admin-participanti']}${arhiva ? ' arhiva' : ''}`} data-css={`admin-table admin-participanti${arhiva ? ' arhiva' : ''}`}>
            <div className={`${adminStyles['admin-row']} ` + shared1['admin-row-head']} data-css="admin-row admin-row-head">
              <span>#</span>
              <span>Nume</span>
              <span>Telefon</span>
              <span>Email</span>
              <span>Înscris</span>
              <span>Ultimul email</span>
              {!arhiva && <span className="right">Acțiuni</span>}
            </div>
            {filtered.map((r, i) => {
              const celule = acoperirePerId.get(r.id) ?? {};
              const rezumat = rezumaAcoperire(celule);
              return (
              <div key={r.id} className={adminStyles['admin-row']} data-css="admin-row" style={{ '--i': i } as CSSProperties}>
                <span className={shared1['admin-cell-nr']} data-css="admin-cell-nr">{String(i + 1).padStart(2, '0')}</span>
                <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">{r.nume}</span>
                <a className={shared1['admin-cell-link']} data-css="admin-cell-link" href={`tel:${r.telefon}`}>
                  {r.telefon}
                </a>
                <a className={shared1['admin-cell-link'] + ' ellipsis'} data-css="admin-cell-link ellipsis" href={`mailto:${r.email}`}>
                  {r.email}
                </a>
                <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">{ziSiLuna(r.created_at)}</span>
                <span>
                  <button
                    type="button"
                    className={`${shared1['admin-mail-badge']} ${rezumat.clasa}`} data-css={`admin-mail-badge ${rezumat.clasa}`}
                    title={`${rezumat.detaliu} — click pentru fișa de acoperire`}
                    onClick={onLivrare}
                  >
                    {rezumat.eticheta}
                  </button>
                </span>
                {!arhiva && (
                  <div className={shared1['admin-cell-actions']} data-css="admin-cell-actions">
                    <button
                      type="button"
                      className={shared1['admin-btn-promote']} data-css="admin-btn-promote"
                      title="Editează înscrierea"
                      disabled={p.randuriOcupate.has(r.id)}
                      onClick={() => p.startEdit(r)}
                    >
                      Editează
                    </button>
                    <button
                      type="button"
                      className={shared1['admin-btn-promote']} data-css="admin-btn-promote"
                      title="Prezență, număr și timp final"
                      disabled={p.randuriOcupate.has(r.id)}
                      onClick={() => p.setPrezentaRow(r)}
                    >
                      Prezență
                    </button>
                    <button
                      type="button"
                      className={adminStyles['admin-btn-delete']} data-css="admin-btn-delete"
                      title="Șterge înscrierea"
                      disabled={p.randuriOcupate.has(r.id)}
                      onClick={() => p.setConfirmRow(r)}
                    >
                      Șterge
                    </button>
                  </div>
                )}
              </div>
              );
            })}
            {rows === null && !loadError && <AdminSkeleton cols={arhiva ? 6 : 7} />}
            {rows === null && loadError && (
              <div className={shared1['admin-empty']} data-css="admin-empty">Nu am putut încărca lista. Reîncercăm automat.</div>
            )}
            {rows !== null && filtered.length === 0 && (
              <div className={shared1['admin-empty']} data-css="admin-empty">Niciun participant găsit.</div>
            )}
          </div>
        </div>
      </section>

      <AdminAsteptare
        waitAll={waitAll}
        ocupate={p.randuriOcupate}
        waitlist={waitlist}
        TOTAL_SLOTS={locuri}
        arhiva={arhiva}
        onPromote={p.promoveaza}
        onDelete={p.stergeDinAsteptare}
      />

      <AdminActivitate events={events} />
    </>
  );
};
