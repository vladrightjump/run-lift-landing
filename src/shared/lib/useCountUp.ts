import { useEffect, useState } from 'react';

/**
 * Urcă de la valoarea afișată anterior la `target`, ca cifrele să nu sară.
 * Se folosește la contoare (locuri rămase, participanți înscriși): datele vin
 * pe rând de la Supabase, iar saltul brusc de la „–" la „37" trece neobservat.
 *
 * Prima valoare cunoscută pornește de la 0; actualizările ulterioare pornesc
 * de unde era. Returnează `null` cât timp `target` e `null` (încă se încarcă),
 * ca apelantul să-și păstreze propriul marcaj de gol.
 */
export const useCountUp = (target: number | null, duration = 700): number | null => {
  // `from` e ultima valoare la care s-a așezat contorul.
  const [stare, setStare] = useState<{ target: number | null; from: number; value: number | null }>({
    target: null,
    from: 0,
    value: null,
  });

  // Ținta s-a schimbat. Cazurile fără animație se rezolvă chiar în randare, nu
  // într-un efect, ca să nu pornească o a doua randare în cascadă.
  if (target !== stare.target) {
    const direct =
      target !== null &&
      (target === stare.from ||
        // Fără mișcare: sare direct la valoare.
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setStare(direct ? { target, from: target, value: target } : { ...stare, target });
  }

  const { from } = stare;

  useEffect(() => {
    if (target === null || from === target) return;

    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min((now - start) / duration, 1);
      // easeOutCubic — rapid la început, se așază lin pe valoarea finală.
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(from + (target - from) * eased);
      // Un cadru rămas de la ținta veche nu mai are voie să scrie.
      setStare((s) => (s.target === target ? { target, from: t < 1 ? from : target, value: current } : s));
      if (t < 1) frame = requestAnimationFrame(step);
    });

    return () => cancelAnimationFrame(frame);
  }, [target, from, duration]);

  return stare.value;
};
