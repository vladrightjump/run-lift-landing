import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranBot.module.css';
import { ziLunaOra } from '../../../../../shared/lib/formatare';
import { Button } from '../../../../../shared/ui/Button';
import { ETICHETE_COMENZI } from '../configBot';
import { dataLunga, numeZi, type urmatorulSondaj } from '../sondaj';
import type { stareBot } from '../stareBot';

const CLASA_STARE_BOT = {
  normal: styles['admin-sala-stare-bot'] + ' ' + styles['admin-sala-stare-bot--normal'],
  oprit: styles['admin-sala-stare-bot'] + ' ' + styles['admin-sala-stare-bot--oprit'],
  'nu-raspunde': styles['admin-sala-stare-bot'] + ' ' + styles['admin-sala-stare-bot--nu-raspunde'],
} as const;

type Props = {
  stare: ReturnType<typeof stareBot>;
  sondaj: ReturnType<typeof urmatorulSondaj>;
  pornit: boolean;
  ocupat: boolean;
  onComuta: () => void;
};

/** „Merge?”: dacă botul e pornit, dacă răspunde și când pleacă următorul sondaj. */
export const CartelaStare = ({ stare, sondaj, pornit, ocupat, onComuta }: Props) => (
  <section
    className={CLASA_STARE_BOT[stare.tip]}
    aria-label="Starea botului"
    role="status"
  >
    <p className={sharedSala['admin-sala-zi']} data-css="admin-sala-zi">
      {stare.tip === 'nu-raspunde'
        ? 'Botul nu răspunde'
        : stare.tip === 'oprit'
          ? 'Botul e oprit'
          : 'Botul e pornit'}
    </p>
    <p className={sharedSala['admin-sala-cand']} data-css="admin-sala-cand">
      {stare.tip === 'nu-raspunde'
        ? `O comandă („${ETICHETE_COMENZI[stare.comanda.action]}") așteaptă de ${stare.minute} minute; botul le golește la fiecare minut. Verifică serviciul pe Railway.`
        : stare.tip === 'oprit'
          ? 'Sondajele programate nu pleacă. Comenzile „acum" merg în continuare.'
          : sondaj
            ? `Următorul sondaj: ${dataLunga(sondaj.data)} la ${sondaj.ora}, pentru antrenamentul de ${numeZi(sondaj.antrenament)}.`
            : 'Niciun sondaj programat: alege zilele mai jos.'}
    </p>
    {stare.tip === 'normal' && (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
        {stare.ultimaExecutata
          ? `Nicio comandă blocată. Ultima executată de bot: ${ziLunaOra(stare.ultimaExecutata)}.`
          : 'Nicio comandă blocată.'}{' '}
        Dacă ai nevoie de o dovadă că botul rulează acum, trimite rezumatul: pleacă doar la admini.
      </p>
    )}
    <Button compact variant={pornit ? 'ghost' : 'primary'} data-css={pornit ? 'admin-btn-ghost' : 'admin-btn-accent'}
      disabled={ocupat}
      onClick={onComuta}
    >
      {pornit ? 'Oprește botul' : 'Pornește botul'}
    </Button>
  </section>
);
