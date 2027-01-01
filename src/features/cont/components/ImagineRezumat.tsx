import { useEffect, useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';
import { deseneazaRezumat, type Imagine } from '../lib/imagineRezumat';
import { TITLU_REZUMAT, type Cifra } from '../lib/rezumat';
import styles from './ImagineRezumat.module.css';

const descarca = (fisier: File) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(fisier);
  a.download = fisier.name;
  a.click();
  URL.revokeObjectURL(a.href);
};

// Foaia închisă de om ajunge tot în `catch`; imaginea rămâne pe ecran, de salvat ținând apăsat.
const trimite = (fisier: File) => void navigator.share({ files: [fisier] }).catch(() => {});

/** Imaginea rezumatului, de trimis sau de salvat. Se desenează la deschidere: trimiterea cere o apăsare proaspătă. */
export function ImagineRezumat({ cifre, prenume, onInchide }: { cifre: Cifra[]; prenume: string; onInchide: () => void }) {
  const [imagine, setImagine] = useState<Imagine | 'esuata'>();
  useEffect(() => {
    let deschis = true;
    deseneazaRezumat({ cifre, prenume }).then((gata) => { if (deschis) setImagine(gata); }, () => { if (deschis) setImagine('esuata'); });
    return () => { deschis = false; };
  }, [cifre, prenume]);

  const gata = imagine === 'esuata' ? undefined : imagine;
  const seTrimite = !gata || navigator.canShare?.({ files: [gata.fisier] });
  return <Dialog titlu="Imaginea ta" onInchide={onInchide}>
    {imagine === 'esuata' ? <p role="alert">Imaginea nu s-a putut face. Închide și încearcă din nou.</p> : <>
      <div className={styles.cadru}>
        <span role="status">{gata ? '' : 'Se desenează imaginea…'}</span>
        {gata && <img src={gata.adresa} alt={`${prenume}, ${TITLU_REZUMAT}: ${cifre.map((c) => `${c.valoare} ${c.text}`).join('; ')}`} />}
      </div>
      <p className={styles.indiciu}>Sau ține apăsat pe imagine ca s-o salvezi.</p>
    </>}
    <div className={styles.butoane}>
      <Button compact disabled={!gata} onClick={() => gata && (seTrimite ? trimite : descarca)(gata.fisier)}>{seTrimite ? 'Trimite' : 'Descarcă'}</Button>
      <Button compact variant="secondary" onClick={onInchide}>Închide</Button>
    </div>
  </Dialog>;
}
