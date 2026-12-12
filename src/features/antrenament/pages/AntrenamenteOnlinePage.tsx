import { useEffect, useState } from 'react';
import { onlineProgramHasGaps, parseOnlineProgram, type OnlineProgram } from '../../../shared/content/onlineProgram';
import { memberRequest, useMember, type Portal, type WorkoutResult } from '../../../shared/lib/member';
import { CadruScurt, TitluScurt } from '../../../shared/ui/CadruScurt';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { AccessLayout } from '../../../shared/ui/AccessLayout';
import { MemberLogin } from '../../../shared/ui/MemberLogin';
import { EmailLogin } from '../../../shared/ui/EmailLogin';
import { OnlineProgramReader } from '../../../shared/ui/OnlineProgramReader';
import styles from '../styles/AntrenamenteOnlinePage.module.css';

function AthleteProgram({ member, program }: { member: Portal; program: OnlineProgram }) {
  const [entries, setEntries] = useState<Record<number, WorkoutResult>>(() =>
    Object.fromEntries(member.history.map(row => [row.day_index, row])));
  const completed = Object.values(entries).filter(entry => entry.done).length;
  const total = program.weeks.flatMap(week => week.days).filter(day => day.status === 'training').length;
  const program_key = member.program_key;
  return <>
    <h1 className={styles.srOnly}>Antrenamente online</h1>
    <div className={styles.progress}>
      <span>{completed} din {total} antrenamente finalizate</span>
      <progress aria-label="Progres în program" value={completed} max={total || 1} />
    </div>
    <OnlineProgramReader program={program} journal={{
      start: member.starts_on, entries,
      changeStart: async date => { await memberRequest(member.user_id,'start',{ date, program_key }); },
      save: async (day_index, {done, note, effort}) => {
        await memberRequest(member.user_id,'log',{ day_index, program_key, done, note, effort });
        setEntries(previous => ({...previous, [day_index]: {done, note, effort}}));
      },
    }} />
  </>;
}

export function AntrenamenteOnlinePage() {
  const { member, signedOut, failed, reload } = useMember('program');
  const program = parseOnlineProgram(member?.program);
  useEffect(() => {
    const previous = document.title;
    document.title = 'Antrenamente online · Run + Lift';
    return () => { document.title = previous; };
  }, []);
  if (signedOut && googleMembers) return <AccessLayout><MemberLogin page /></AccessLayout>;
  return <CadruScurt meta={<a className={styles.group} href="/cont">Contul meu</a>} subsol={false}>
    <div className={styles.content}>
      {member?.online && program && member.program_key && !onlineProgramHasGaps(program)
        ? <AthleteProgram key={member.user_id + member.program_key} member={member} program={program} />
        : <>
          <TitluScurt>Antrenamente online</TitluScurt>
          {signedOut ? <EmailLogin /> : failed || (member?.program && !program) ? <div role="alert">
            <p>Programul nu s-a putut încărca.</p>
            <button type="button" onClick={reload}>Încearcă din nou</button>
          </div> : <p role="status">{!member ? 'Se încarcă programul…' : member.online
              ? 'Programul nu este publicat.' : 'Accesul la antrenamente online se activează de către organizatori.'}</p>}
        </>}
      <a className={styles.group} href="/cont">Profil și istoric →</a>
    </div>
  </CadruScurt>;
}
