import type { Training } from '../../../shared/lib/member';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import kit from './Kit.module.css';

const stare = (z: Training, legat: boolean): { text: string; ton: string } | null =>
  z.status === 'cancelled' ? { text: 'Anulat', ton: 'bad' }
    : z.mine === 'yes' ? { text: 'Vin', ton: 'ok' }
    : z.mine === 'no' ? { text: 'Nu pot', ton: 'off' }
    : legat ? { text: 'Fără răspuns', ton: 'off' } : null;

export function ListaAntrenamente({ zile, legat }: { zile: Training[]; legat: boolean }) {
  if (!zile.length) return <p>Nu sunt programate antrenamente.</p>;
  return <div>{zile.map((z) => {
    const s = stare(z, legat);
    return <div className={kit.rand} key={z.date}>
      <span><strong>{ziuaSaptamanii(z.date)}, {ziScurta(z.date)}</strong><small>{z.starts_at}
        {z.status === 'scheduled' && z.coming.length > 0 && ` · ${z.coming.length} ${z.coming.length === 1 ? 'vine' : 'vin'}`}</small></span>
      {s && <span className={kit.pill} data-tone={s.ton}>{s.text}</span>}
    </div>;
  })}</div>;
}
