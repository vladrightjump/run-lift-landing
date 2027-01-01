import { useMemo, useRef, useState } from 'react';
import type { Portal } from '../../../shared/lib/member';
import { TabSanatate, raspunsulMarcii, useSanatate } from '../../sanatate';
import { useNow } from '../../../shared/lib/useNow';
import { usePanou } from '../data/usePanou';
import { aziLaChisinau } from '../../../shared/lib/formatare';
import { progres } from '../../../shared/lib/prezente';
import { realizari } from '../../../shared/lib/realizari';
import { useReguliRealizari } from '../../../shared/lib/reguliRealizari';
import { inAcum, rezumat } from '../lib/rezumat';
import { Antet } from './Antet';
import { Felicitare } from './Felicitare';
import { Taburi, tabId, type Tab } from './Taburi';
import { TabAcum } from './TabAcum';
import { ID_REALIZARI, TabProgres } from './TabProgres';
import { TabGrup } from './TabGrup';
import { TabCont } from './TabCont';

const DIN_ADRESA: Record<string, Tab> = { '#progres': 'progres', '#sanatate': 'sanatate', '#grup': 'grup', '#cont': 'cont' };

export function PanouMembru({ member, update, join, logout }: {
  member: Portal; update: (value: Portal) => void; join: boolean; logout: () => void;
}) {
  const sursa = usePanou(member.user_id);
  const { panou } = sursa;
  const poateCere = member.group_status === 'none' || member.group_status === 'declined';
  // Fără nume nu se poate cere nimic, deci profilul nou pornește de la date.
  const [tab, setTab] = useState<Tab>(() => !member.first_name || (join && poateCere) ? 'cont' : raspunsulMarcii() ? 'sanatate' : DIN_ADRESA[window.location.hash] ?? 'acum');
  const sanatate = useSanatate(member.user_id, tab === 'sanatate');
  // Până răspunde serverul, sau fără acces, legătura spre Sănătate arată prima filă.
  const activ = tab === 'sanatate' && !sanatate.acces ? 'acum' : tab;
  const [cere, setCere] = useState(join && poateCere);
  const prenume = useRef<HTMLInputElement>(null);
  const acum = useNow(30_000);
  const azi = aziLaChisinau(acum);
  const cifre = useMemo(() => panou?.linked ? progres(panou.trainings, azi) : undefined, [panou, azi]);
  const { reguli } = useReguliRealizari();
  const reusite = useMemo(() => panou?.linked && reguli?.active ? realizari(panou.trainings, azi, reguli) : undefined, [panou, azi, reguli]);
  // Lista de antrenamente rămâne aceeași între două citiri, deci imaginea deschisă nu se redesenează.
  const zile = panou?.linked ? panou.trainings : undefined;
  const sumar = useMemo(() => zile && rezumat(zile, reguli), [zile, reguli]);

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

  // Ținta apare abia după randare: panoul e ascuns, iar felicitarea pleacă.
  const focus = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus());

  const comun = { member, sursa, acum, cifre };
  return <main>
    <Antet member={member} panou={panou} azi={azi} editeaza={() => editeaza()} />
    {reusite && <Felicitare key={member.user_id} cont={member.user_id} prenume={member.first_name} obtinute={reusite.obtinute} azi={azi}
      vezi={() => { alege('progres'); focus(ID_REALIZARI); }} inchisa={() => focus(tabId(activ))} />}
    <Taburi activ={activ} alege={alege} necitite={panou?.conversation?.filter((m) => m.new).length ?? 0} panouri={{
      acum: <TabAcum {...comun} sumar={inAcum(azi) ? sumar : undefined} alege={alege} cereGrup={() => editeaza(true)} />,
      progres: <TabProgres {...comun} sumar={inAcum(azi) ? undefined : sumar} reusite={reusite} azi={azi} />,
      sanatate: sanatate.acces && <TabSanatate sursa={sanatate} acum={acum} azi={azi} urmatoarele={panou?.upcoming ?? []} />,
      grup: <TabGrup {...comun} cereGrup={() => editeaza(true)} />,
      cont: <TabCont member={member} sursa={sursa} update={update} cere={cere} setCere={setCere} prenume={prenume} logout={logout} />,
    }} />
  </main>;
}
