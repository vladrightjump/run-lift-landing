import { useState } from 'react';
import { dinCalendar, ziCuAn } from '../../../../../shared/lib/formatare';
import { Button } from '../../../../../shared/ui/Button';
import { Dialog } from '../../../../../shared/ui/Dialog';
import adminStyles from '../../../components/AdminStyles.module.css';
import type { ZiNastere } from './api';
import { dataValida, type Om } from './oameni';
import styles from './EcranOameni.module.css';

const numeleLunii = dinCalendar({ month: 'long' });
const LUNI = Array.from({ length: 12 }, (_, i) => numeleLunii(`2000-${String(i + 1).padStart(2, '0')}-01`));

/** Scrie sau corectează ziua de naștere a cuiva, de la zero ori pornind de la ce a scris la înscriere. */
export const DialogNastere = ({ om, urari, azi, ocupat, onInchide, onSalveaza }: {
  om: Om; urari: boolean; azi: string; ocupat: boolean;
  onInchide: () => void; onSalveaza: (zi: ZiNastere | null) => void;
}) => {
  const { nastere } = om;
  const [zi, setZi] = useState(nastere ? String(nastere.zi) : '');
  const [luna, setLuna] = useState(nastere ? String(nastere.luna) : '');
  const [an, setAn] = useState(nastere?.an ? String(nastere.an) : '');
  const noua: ZiNastere = { zi: Number(zi), luna: Number(luna), an: an.trim() ? Number(an) : null };
  const inFisa = om.membru?.telegram_user_id != null;
  const faraLoc = !inFisa && !om.inscrieri.length;
  const valida = dataValida(noua, azi) && !faraLoc;
  const salvata = nastere?.sursa !== 'inscriere' ? nastere : null;
  const modificata = !salvata || salvata.zi !== noua.zi || salvata.luna !== noua.luna || salvata.an !== noua.an;
  const scrise = [...new Set(om.inscrieri.flatMap((i) => i.nastere ?? []))];

  return (
    <Dialog titlu={`Zi de naștere: ${om.nume}`} onInchide={onInchide}>
      <form className={styles.nastere} onSubmit={(e) => { e.preventDefault(); if (valida && modificata && !ocupat) onSalveaza(noua); }}>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {faraLoc ? 'Membrul n-are cont Telegram legat, deci data nu are unde să fie salvată. Leagă întâi contul, din Membri.'
            : !inFisa ? 'Se vede numai aici, în admin.'
            : urari ? 'Se salvează și în Membri. Membrul a pornit urările, deci botul îl felicită în grup în ziua asta.'
              : 'Se salvează și în Membri. Botul felicită numai membrii care și-au pornit singuri urările.'}
        </p>
        <div className={styles.data}>
          <label>Zi<input inputMode="numeric" maxLength={2} placeholder="1–31" value={zi} disabled={ocupat} onChange={(e) => setZi(e.target.value)} /></label>
          <label>Lună
            <select value={luna} disabled={ocupat} onChange={(e) => setLuna(e.target.value)}>
              <option value="">Alege</option>
              {LUNI.map((nume, i) => <option key={nume} value={i + 1}>{nume}</option>)}
            </select>
          </label>
          <label>An, dacă îl știi<input inputMode="numeric" maxLength={4} value={an} disabled={ocupat} onChange={(e) => setAn(e.target.value)} /></label>
        </div>
        {zi && luna && !valida && !faraLoc && <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="alert">Data asta nu există. Verifică ziua, luna și anul.</p>}
        {scrise.length > 0 && (
          <div className={styles.scrise}>
            <span>Scris la înscriere:</span>
            {scrise.map((iso) => (
              <Button key={iso} compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} aria-label={`Folosește ${ziCuAn(iso)}`}
                onClick={() => { setZi(String(Number(iso.slice(8)))); setLuna(String(Number(iso.slice(5, 7)))); setAn(iso.slice(0, 4)); }}>{ziCuAn(iso)}</Button>
            ))}
          </div>
        )}
        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={onInchide}>Renunță</Button>
          {salvata && <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => onSalveaza(null)}>Elimină data</Button>}
          <Button compact type="submit" data-css="admin-btn-accent" disabled={ocupat || !valida || !modificata}>Salvează</Button>
        </div>
      </form>
    </Dialog>
  );
};
