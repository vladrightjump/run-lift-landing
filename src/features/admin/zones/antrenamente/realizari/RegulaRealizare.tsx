import { insignaRegulii } from '../../../../../shared/lib/realizari';
import type { Regula } from '../../../../../shared/lib/reguliRealizari';
import { Button } from '../../../../../shared/ui/Button';
import { CampNumar } from '../../../../../shared/ui/CampNumar';
import { Comutator } from '../../../../../shared/ui/Comutator';
import { Field, TextareaField } from '../../../../../shared/ui/Field';
import { Icon } from '../../../../../shared/ui/Icon';
import { Insigna } from '../../../../../shared/ui/Insigna';
import { Notificare } from '../../../../../shared/ui/Notificare';
import styles from '../EcranRealizari.module.css';
import { catiMembri, FELURI, MAX_NUME, MAX_URARE } from './reguli';

const INDICIU: Partial<Record<Regula['fel'], string>> = {
  luna: 'Gol, se scrie singur. {luna} devine numele lunii.', an: 'Gol, se scrie singur. {an} devine anul.',
};

/** O realizare din listă: insigna, câți o au și comutatorul. Deschisă, câmpurile ei și felicitarea pe care o vede omul. */
export function RegulaRealizare({ regula, cate, azi, deschisa, deschide, schimba, sterge }: {
  regula: Regula; cate?: number; azi: string;
  deschisa: boolean; deschide: (da: boolean) => void;
  schimba: (nou: Partial<Regula>) => void;
  /** Lipsește la cele gata făcute: ele doar se opresc. */
  sterge?: () => void;
}) {
  // Cât scrii numărul, câmpul poate fi gol: insigna arată atunci cel mai mic prag.
  const { de, la, camp } = FELURI[regula.fel];
  const valabila = { ...regula, prag: Math.min(la, Math.max(de, Math.trunc(regula.prag) || de)) };
  const exemplu = insignaRegulii(valabila, azi);
  const automat = insignaRegulii({ ...valabila, nume: '', urare: '' }, azi);
  const indiciu = INDICIU[regula.fel] ?? 'Gol, se scrie singur.';
  return <article>
    <div className={styles.rand}>
      <button type="button" className={styles.deschide} aria-expanded={deschisa} aria-label={`Schimbă: ${exemplu.nume}`} onClick={() => deschide(!deschisa)}>
        <Insigna realizare={{ ...exemplu, facut: regula.activa ? exemplu.din : 0 }} obtinuta={regula.activa} />
        <span>{exemplu.nume}{cate !== undefined && <small>{catiMembri(cate, regula.activa)}</small>}</span>
        <Icon nume={deschisa ? 'sus' : 'jos'} marime={18} />
      </button>
      <Comutator className={styles.comutator} pornit={regula.activa} aria-label={`Se dă: ${exemplu.nume}`} onClick={() => schimba({ activa: !regula.activa })} />
    </div>
    {deschisa && <div className={styles.campuri}>
      <label className={styles.prag}><span>{camp}</span>
        <CampNumar min={de} max={la} value={regula.prag || ''} autoFocus onChange={(e) => schimba({ prag: Number(e.target.value) })} /></label>
      <Field compact label="Numele" maxLength={MAX_NUME} value={regula.nume} placeholder={automat.nume} hint={indiciu}
        onChange={(e) => schimba({ nume: e.target.value })} />
      <TextareaField compact label="Mesajul din felicitare" rows={2} maxLength={MAX_URARE} value={regula.urare} placeholder={automat.urare} hint={indiciu}
        onChange={(e) => schimba({ urare: e.target.value })} />
      <div className={styles.exemplu} aria-label="Cum arată felicitarea" role="group">
        <Notificare insigna={<Insigna realizare={exemplu} obtinuta />} titlu="Felicitări, Ana!" detaliu={exemplu.urare} />
      </div>
      {sterge && <Button compact variant="danger-outline" onClick={sterge}>Scoate realizarea</Button>}
    </div>}
  </article>;
}
