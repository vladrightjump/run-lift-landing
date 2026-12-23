import type { Dashboard, Portal } from '../../../shared/lib/member';
import { momentComplet } from '../../../shared/lib/formatare';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';

const eticheta = { registered: 'Înscris', waiting: 'Pe lista de așteptare', withdrawn: 'Retras' };
const ton = { registered: 'ok', waiting: 'wait', withdrawn: 'off' } as const;

/** `istoric` adaugă edițiile anterioare. Calea oprită din admin ascunde tot blocul. */
export function Evenimente({ member, panou, istoric = false }: { member: Portal; panou?: Dashboard; istoric?: boolean }) {
  if (member.events_access === false || !member.event_visible) return null;
  const curente = member.events.filter((e) => e.current !== false);
  const trecute = member.events.filter((e) => e.current === false);
  if (!istoric && !curente.length && !member.registration_open) return null;
  return <section className={kit.sectiune}><h2>Evenimente</h2>
    {panou?.event && <p><strong>Run + Lift · Ediția {panou.event.number}</strong><br />{momentComplet(panou.event.starts_at)}</p>}
    {curente.map((e) => <div className={kit.rand} key={e.edition + e.status}>
      <strong>Run + Lift · Ediția {e.edition}</strong><span className={kit.pill} data-tone={ton[e.status]}>{eticheta[e.status]}</span>
    </div>)}
    {member.registration_open && !curente.some((e) => e.status !== 'withdrawn') &&
      <Button compact variant="link" href="/inscriere">Înscrie-te la eveniment →</Button>}
    {!member.registration_open && !curente.length && !trecute.length && <p>Înscrierile sunt închise.</p>}
    {istoric && trecute.length > 0 && <><h3>Ediții anterioare</h3>
      {trecute.map((e) => <div className={kit.rand} key={e.edition + e.status}>
        <span>Run + Lift · Ediția {e.edition}</span><span className={kit.pill} data-tone="off">{eticheta[e.status]}</span>
      </div>)}</>}
  </section>;
}
