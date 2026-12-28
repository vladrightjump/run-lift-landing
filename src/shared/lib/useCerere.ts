import { useRef } from 'react';

/**
 * Id-ul unei trimiteri. Același conținut, retrimis după o eroare, îl păstrează, ca serverul să nu-l scrie de două ori;
 * alt conținut primește altul. `gata` uită trimiterea reușită: același text, scris din nou, e alt mesaj.
 */
export function useCerere() {
  const ultima = useRef<{ continut: string; id: string }>(undefined);
  return {
    id: (...parti: (string | null | undefined)[]) => {
      const continut = JSON.stringify(parti);
      if (ultima.current?.continut !== continut) ultima.current = { continut, id: crypto.randomUUID() };
      return ultima.current.id;
    },
    gata: () => { ultima.current = undefined; },
  };
}
