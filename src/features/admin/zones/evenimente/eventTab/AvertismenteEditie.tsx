import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import type { AdminEventConfigRow } from '../api';
import type { campuriVechiInBuild } from '../buildFingerprint';

type PropsCiorne = {
  ciorne: AdminEventConfigRow[];
  editieIncarcata: number | null;
  ocupat: boolean;
  onDeschide: (ciorna: AdminEventConfigRow) => void;
};

/**
 * Două ciorne pe server înseamnă că un număr de ediție schimbat a
 * bifurcat documentul. Tabul o încarcă pe cea mai nouă și publica din
 * câmpul „Numărul ediției" — deci se putea lucra la una și publica
 * alta, fără ca ceva să spună că a doua există.
 */
export const AvertismentCiorne = ({ ciorne, editieIncarcata, ocupat, onDeschide }: PropsCiorne) =>
  ciorne.length > 1 && (
    <div className={`${adminStyles['admin-banner']} warn`} data-css="admin-banner warn" role="status">
      <strong>Sunt {ciorne.length} ciorne deschise</strong> — pentru edițiile{' '}
      {ciorne.map((c) => c.editie).join(', ')}.
      {editieIncarcata !== null && ` Aici se editează ediția ${editieIncarcata}.`} O ciornă se
      publică singură, cu numărul ei; celelalte rămân pe server până le publici sau le rescrii.
      <span className={shared1['admin-presetari']} data-css="admin-presetari">
        {ciorne
          .filter((c) => c.editie !== editieIncarcata)
          .map((c) => (
            <button
              key={c.id}
              type="button"
              className={shared1['admin-chip']} data-css="admin-chip"
              disabled={ocupat}
              onClick={() => onDeschide(c)}
            >
              Deschide ciorna ediției {c.editie}
            </button>
          ))}
      </span>
    </div>
  );

/** Meta de share vine din build, deci rămâne în urmă până la următorul deploy. */
export const AvertismentBuildVechi = ({ campuri }: { campuri: ReturnType<typeof campuriVechiInBuild> }) =>
  campuri.length > 0 && (
    <div className={adminStyles['admin-banner']} data-css="admin-banner" role="status">
      <strong>Share preview-ul e mai vechi decât configul publicat.</strong> Build-ul deployat
      încă poartă{' '}
      {campuri.map((c, i) => (
        <span key={c.camp}>
          {i > 0 && ', '}
          {c.camp} „{c.inBuild}” (publicat: „{c.publicat}”)
        </span>
      ))}
      . Linkurile trimise pe WhatsApp/Facebook vor arăta valorile vechi până la următorul deploy
      — scraper-ele citesc HTML-ul static, fără să ruleze JS. Restul paginii e deja pe configul
      publicat.
    </div>
  );
