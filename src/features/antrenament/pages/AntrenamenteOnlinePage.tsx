import { useEffect, useState } from 'react';
import { onlineProgramHasGaps, parseOnlineProgram, type OnlineProgram } from '../data/onlineProgram';
import { memberRequest, newsBy, useMember, type Portal, type WorkoutResult } from '../../../shared/lib/member';
import { CadruScurt, TitluScurt } from '../../../shared/ui/CadruScurt';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { AccessLayout } from '../../../shared/ui/AccessLayout';
import { Button } from '../../../shared/ui/Button';
import { MemberLogin } from '../../../shared/ui/MemberLogin';
import { EmailLogin } from '../../../shared/ui/EmailLogin';
import { OnlineProgramReader } from '../components/OnlineProgramReader';
import comun from '../../../shared/ui/Ascuns.module.css';
import styles from '../styles/AntrenamenteOnlinePage.module.css';

function AthleteProgram({ member, program }: { member: Portal; program: OnlineProgram }) {
  const [entries, setEntries] = useState<Record<number, WorkoutResult>>(() =>
    Object.fromEntries(member.history.map(row => [row.day_index, row])));
  const completed = Object.values(entries).filter(entry => entry.done).length;
  const total = program.weeks.flatMap(week => week.days).filter(day => day.status === 'training').length;
  const program_key = member.program_key;
  return <>
    <h1 className={comun.ascuns}>Antrenamente online</h1>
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

/** Fără acces online: cererea se trimite de aici, ca omul venit din linkul public să nu ajungă într-o fundătură. */
function RequestAccess({ member, update }: { member: Portal; update: (value: Portal) => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const request = member.online_request ?? 'none';
  if (request === 'pending') return <p role="status">Cererea ta pentru programul online este în verificare. Primești {newsBy(member)} când organizatorii decid.</p>;
  if (!member.first_name) return <p>Programul online se acordă de organizatori. <a href="/cont">Completează-ți numele în cont</a>, apoi cere accesul.</p>;
  const send = async () => {
    setState('busy');
    try { update(await memberRequest(member.user_id, 'request_online')); setState('idle'); }
    catch { setState('failed'); }
  };
  return <div className={styles.request}>
    <p>{request === 'declined' ? 'Cererea ta anterioară nu a fost aprobată. Poți cere din nou.'
      : `Programul online se acordă de organizatori. Trimite o cerere și primești ${newsBy(member)} când decid.`}</p>
    {state === 'failed' && <p role="alert">Cererea nu a fost confirmată. Încearcă din nou.</p>}
    <Button compact onClick={() => void send()} disabled={state === 'busy'}>
      {state === 'busy' ? 'Se trimite…' : 'Solicită acces online'}</Button>
  </div>;
}

export function AntrenamenteOnlinePage() {
  const { member, signedOut, failed, reload, setMember } = useMember('program');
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
            <Button variant="secondary" size="small" onClick={reload}>Încearcă din nou</Button>
          </div> : member && !member.online ? <RequestAccess member={member} update={setMember} />
            : <p role="status">{!member ? 'Se încarcă programul…' : 'Programul nu este publicat.'}</p>}
        </>}
      <a className={styles.group} href="/cont">Profil și istoric →</a>
    </div>
  </CadruScurt>;
}
