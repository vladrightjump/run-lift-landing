import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../../shared/ui/Icon';
import type { NotificareInZona } from '../../../shared/ui/NotificariZona';
import { ADMIN_REFRESH_MS } from '../data/constants';
import type { EcranAdmin } from '../data/stareCurenta';
import { useAdminResource } from '../data/useAdminResource';
import { incarcaNoutati, type Noutate } from './api';
import { CHEIE, adauga, citesteMemoria, scrieMemoria, type Memorie } from './memorie';
import { cunoscute, detaliulNoutatii, ecranulNoutatii, rezumatulNoutatilor, semnulNoutatii, titlulNoutatii, titlulRezumatului } from './noutati';

/** Peste atâtea deodată, un singur rezumat: un teanc de carduri n-ar mai fi citit. */
const CATE_DEODATA = 2;

export const semnDin = (n: Noutate) => {
  const semn = semnulNoutatii(n);
  return semn === '+1' || semn === '−1' ? semn : <Icon nume={semn} />;
};

const ids = (randuri: Noutate[]) => randuri.map((n) => n.id);

/**
 * Noutățile adminului: le cere la 15 secunde, arată ce a apărut între timp și ține minte pe
 * dispozitiv ce s-a citit. La prima deschidere de pe un dispozitiv nou, tot ce e deja în listă
 * se consideră știut, ca intrarea să nu înceapă cu două săptămâni de notificări.
 */
export const useNoutati = (onEcran: (ecran: EcranAdmin) => void) => {
  const { date } = useAdminResource<Noutate[]>(incarcaNoutati, ADMIN_REFRESH_MS, { queryKey: ['noutati'] });
  const randuri = useMemo(() => date && cunoscute(date), [date]);
  const [memorie, setMemorie] = useState<Memorie | null>(citesteMemoria);
  const [pePagina, setPePagina] = useState<NotificareInZona[]>([]);
  const [deschis, setDeschis] = useState(false);

  const citite = useMemo(() => new Set(memorie?.citite), [memorie]);
  const necitite = useMemo(() => new Set(memorie && randuri ? ids(randuri).filter((id) => !citite.has(id)) : []), [memorie, randuri, citite]);

  const citeste = useCallback((care: string[]) => setMemorie((m) => m && { ...m, citite: adauga(m.citite, care) }), []);

  const deschide = useCallback(() => { setPePagina([]); setDeschis(true); }, []);
  const inchideLista = useCallback(() => {
    setDeschis(false);
    if (randuri) citeste(ids(randuri));
  }, [randuri, citeste]);

  // Se prelucrează o dată fiecare răspuns al serverului, în randare, ca lista și notificările să apară împreună.
  const [prelucrat, setPrelucrat] = useState<Noutate[] | null>(null);
  if (randuri && randuri !== prelucrat) {
    setPrelucrat(randuri);
    const toate = ids(randuri);
    const stiute = new Set([...(memorie?.citite ?? toate), ...(memorie?.aratate ?? toate)]);
    const proaspete = randuri.filter((n) => !stiute.has(n.id));
    setMemorie({ citite: memorie?.citite ?? toate, aratate: adauga(memorie?.aratate ?? [], toate) });
    if (proaspete.length && !deschis) {
      const noi: NotificareInZona[] = proaspete.length > CATE_DEODATA
        ? [{
            id: `rezumat-${proaspete[0].id}`,
            titlu: titlulRezumatului(proaspete.length),
            detaliu: rezumatulNoutatilor(proaspete),
            semn: proaspete.length > 99 ? '99+' : `+${proaspete.length}`,
            actiune: { eticheta: 'Vezi lista', onAlege: deschide },
          }]
        : proaspete.map((n) => ({
            id: n.id,
            titlu: titlulNoutatii(n),
            detaliu: detaliulNoutatii(n, true),
            semn: semnDin(n),
            actiune: { eticheta: 'Vezi', onAlege: () => { citeste([n.id]); onEcran(ecranulNoutatii(n)); } },
          }));
      setPePagina((v) => [...noi, ...v].slice(0, CATE_DEODATA));
    }
  }
  useEffect(() => { if (memorie) scrieMemoria(memorie); }, [memorie]);
  // Citit într-un tab, citit și în celelalte.
  useEffect(() => {
    const dinAltTab = (e: StorageEvent) => { if (e.key === CHEIE) setMemorie(citesteMemoria()); };
    window.addEventListener('storage', dinAltTab);
    return () => window.removeEventListener('storage', dinAltTab);
  }, []);

  const inchideNotificarea = useCallback((id: string) => setPePagina((v) => v.filter((n) => n.id !== id)), []);

  return { randuri, necitite, deschis, deschide, inchideLista, pePagina, inchideNotificarea };
};
