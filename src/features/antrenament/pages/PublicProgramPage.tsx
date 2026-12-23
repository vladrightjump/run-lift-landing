import { useEffect } from 'react';
import { onlineProgramHasGaps, parseOnlineProgram } from '../data/onlineProgram';
import { rpcStrict } from '../../../shared/lib/rpc';
import { usePublicQuery } from '../../../shared/lib/usePublicQuery';
import { CadruScurt, TitluScurt } from '../../../shared/ui/CadruScurt';
import { Button } from '../../../shared/ui/Button';
import { OnlineProgramReader } from '../components/OnlineProgramReader';
import comun from '../../../shared/ui/Ascuns.module.css';
import styles from '../styles/AntrenamenteOnlinePage.module.css';

async function loadOnlineProgram(signal: AbortSignal) {
  const result = await rpcStrict<unknown>('public_online_program', {}, signal);
  if (result === null) return null;
  const program = parseOnlineProgram(result);
  if (!program || onlineProgramHasGaps(program)) throw new Error('program_invalid');
  return program;
}

const pageTitle = 'Antrenamente online · Run + Lift';

export function PublicProgramPage() {
  const query = usePublicQuery('online-program', loadOnlineProgram);
  const program = query.data?.value;

  useEffect(() => {
    const previous = document.title;
    document.title = pageTitle;
    return () => { if (document.title === pageTitle) document.title = previous; };
  }, []);

  return <CadruScurt meta="Antrenamente online" subsol={false}>
    <div className={styles.content}>
      {program
        ? <>
          <h1 className={comun.ascuns}>Antrenamente online</h1>
          <OnlineProgramReader program={program} />
        </>
        : <>
          <TitluScurt>Antrenamente online</TitluScurt>
          {query.isError
            ? <div role="alert">
              <p>Programul nu s-a putut încărca.</p>
              <Button variant="secondary" size="small" onClick={() => void query.refresh()}>Încearcă din nou</Button>
            </div>
            : <p role="status">{query.isPending ? 'Se încarcă programul…' : 'Programul nu este publicat.'}</p>}
        </>}
      <a className={styles.group} href="/antrenament">Antrenamentele grupului</a>
    </div>
  </CadruScurt>;
}
