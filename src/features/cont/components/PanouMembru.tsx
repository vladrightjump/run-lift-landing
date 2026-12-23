import { useMemo, useRef, useState } from 'react';
import type { Portal } from '../../../shared/lib/member';
import { useNow } from '../../../shared/lib/useNow';
import { usePanou } from '../data/usePanou';
import { aziLaChisinau } from '../lib/date';
import { progres } from '../lib/progres';
import { Antet } from './Antet';
import { Taburi, type Tab } from './Taburi';
import { TabAcum } from './TabAcum';
import { TabProgres } from './TabProgres';
import { TabGrup } from './TabGrup';
import { TabCont } from './TabCont';

const DIN_ADRESA: Record<string, Tab> = { '#progres': 'progres', '#grup': 'grup', '#cont': 'cont' };

export function PanouMembru({ member, update, join, logout }: {
  member: Portal; update: (value: Portal) => void; join: boolean; logout: () => void;
}) {
  const sursa = usePanou(member.user_id);
  const { panou } = sursa;
  const poateCere = member.group_status === 'none' || member.group_status === 'declined';
  // Fără nume nu se poate cere nimic, deci profilul nou pornește de la date.
  const [tab, setTab] = useState<Tab>(() => !member.first_name || (join && poateCere) ? 'cont' : DIN_ADRESA[window.location.hash] ?? 'acum');
  const [cere, setCere] = useState(join && poateCere);
  const prenume = useRef<HTMLInputElement>(null);
  const acum = useNow(30_000);
  const azi = aziLaChisinau(acum);
  const cifre = useMemo(() => panou?.linked ? progres(panou.trainings, azi) : undefined, [panou, azi]);

  const alege = (nou: Tab) => {
    setTab(nou);
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + (nou === 'acum' ? '' : '#' + nou));
  };
  const editeaza = (cerere = false) => {
    alege('cont');
    setCere(cerere);
    // Câmpul e ascuns până la randarea tabului.
    window.setTimeout(() => prenume.current?.focus());
  };

  const comun = { member, sursa, acum, cifre };
  return <main>
    <Antet member={member} panou={panou} azi={azi} editeaza={() => editeaza()} />
    <Taburi activ={tab} alege={alege} panouri={{
      acum: <TabAcum {...comun} update={update} editeaza={() => editeaza()} alege={alege} cereGrup={() => editeaza(true)} />,
      progres: <TabProgres {...comun} azi={azi} />,
      grup: <TabGrup {...comun} cereGrup={() => editeaza(true)} />,
      cont: <TabCont member={member} sursa={sursa} update={update} cere={cere} setCere={setCere} prenume={prenume} logout={logout} />,
    }} />
  </main>;
}
