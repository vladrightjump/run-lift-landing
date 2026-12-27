import { useState } from 'react';
import { HOMEPAGE_MODES, loadPublicHomepage, type HomepageMode } from '../../../../shared/lib/homepagePublic';
import { Button } from '../../../../shared/ui/Button';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import { setHomepageMode } from './api';
import { GroupHomeEditor } from './GroupHomeEditor';
import styles from './EcranPaginaPrincipala.module.css';

const incarca = (_token: string, signal: AbortSignal) => loadPublicHomepage(signal);

/** Ce vede vizitatorul la adresa principală: pagina grupului sau ecranul cursei. */
function AlegePaginaPrincipala() {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const { date, eroare, reincarca } = useAdminResource(incarca, null, { queryKey: ['site', 'homepage-mode'] });
  const scrie = useAdminMutation(setHomepageMode);
  const [publicat, setPublicat] = useState<HomepageMode>();
  const [ales, setAles] = useState<HomepageMode>();
  const [ocupat, setOcupat] = useState(false);
  const [problema, setProblema] = useState('');
  const activ = publicat ?? date?.homepageMode;

  if (!activ) return eroare ? <div role="alert" className={styles.alege}>
    Nu am putut citi ce pagină este activă.
    <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncarcă</Button>
  </div> : null;

  const aplica = async () => {
    if (!ales || ocupat) return;
    setOcupat(true);
    setProblema('');
    try {
      await scrie(token, ales);
      setPublicat(ales);
      setAles(undefined);
      showToast({ kind: 'success', msg: 'Pagina principală a fost schimbată.' });
    } catch (err) {
      if (!onAuthError(err)) setProblema('Pagina principală nu a putut fi schimbată. Încearcă din nou.');
    } finally {
      setOcupat(false);
    }
  };

  return <div className={styles.alege}>
    <label className={styles.camp}>Pagina principală a site-ului
      <select value={ales ?? activ} disabled={ocupat} onChange={event => setAles(event.target.value as HomepageMode)}>
        <option value="community">{HOMEPAGE_MODES.community}</option>
        <option value="race">{HOMEPAGE_MODES.race}</option>
      </select>
    </label>
    <div className={styles.stare}>
      <small>Activă acum · {HOMEPAGE_MODES[activ]}</small>
      <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat || !ales || ales === activ}
        onClick={() => void aplica()}>Aplică pagina principală</Button>
    </div>
    {problema && <p role="alert">{problema}</p>}
  </div>;
}

export function EcranPaginaPrincipala({ inregistreazaGardaIesire }: {
  inregistreazaGardaIesire: (garda: (() => boolean) | null) => void;
}) {
  return <>
    <AlegePaginaPrincipala />
    <GroupHomeEditor register={inregistreazaGardaIesire} />
  </>;
}
