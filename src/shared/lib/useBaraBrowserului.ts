import { useEffect } from 'react';

/** `--color-bg` din tema „linii". */
export const FOND = '#F3F4F5';

/** Bara browserului de pe telefon ia culoarea paginii cât timp pagina e deschisă. */
export function useBaraBrowserului(culoare: string) {
  useEffect(() => {
    const bara = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!bara) return;
    const inainte = bara.content;
    bara.content = culoare;
    return () => { bara.content = inainte; };
  }, [culoare]);
}
