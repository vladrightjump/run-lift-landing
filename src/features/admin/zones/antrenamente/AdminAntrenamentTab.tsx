import adminStyles from '../../components/AdminStyles.module.css';
import styles from './AdminAntrenamentTab.module.css';
import { useRef, useState, type MouseEvent } from 'react';
import { ArrowSquareOutIcon, CopyIcon, EyeIcon, ListBulletsIcon } from '@phosphor-icons/react';
import { InvelisEditare } from '../../components/InvelisEditare';
import { useSesiuneAdmin } from '../../data/adminSession';
import { textSaptamana } from '../../../antrenament/index';
import { EditorCorpSaptamana } from './EditorCorpSaptamana';
import { DialogPrevizualizareSaptamana, PrevizualizareSaptamana } from './PrevizualizareSaptamana';
import { BibliotecaSaptamani } from './program/BibliotecaSaptamani';
import { DialogStergeSaptamana, DialogTextNesalvat } from './program/DialoguriProgram';
import { VersiuniSaptamana } from './program/VersiuniSaptamana';
import { useProgramSaptamanal } from './program/useProgramSaptamanal';
import { Button } from '../../../../shared/ui/Button';

/**
 * Programul antrenamentelor — scrii săptămâna următoare, o pornești, copiezi linkul.
 *
 * De ce un ecran separat și nu un grup în tabul „Evenimentul": cadența.
 * Documentul ediției se schimbă de câteva ori pe ediție și merită pașii ciornă
 * → previzualizare → publică. Antrenamentul se schimbă săptămânal, miza e mică,
 * iar treaba pentru care se deschide ecranul durează treizeci de secunde.
 * Trecut prin fluxul ediției, ar fi moștenit exact greutatea care face
 * configurarea obositoare.
 *
 * Efect imediat, ca la „Coming Soon" — și din același motiv: e o manetă, nu o
 * ediție. Scurtătura e de PAȘI, nu de verificări: serverul refuză „vizibil și
 * gol", iar versiunile anterioare rămân, deci orice salvare se poate întoarce.
 *
 * Ecranul are două jumătăți: LISTA programului (ordine, vizibilitate,
 * ștergere) și EDITORUL săptămânii deschise. Numărul nu se tastează niciodată —
 * îl pune serverul, iar butonul de adăugare îl arată dinainte.
 */

const LINK = '/antrenament';

type Props = { inregistreazaGardaIesire: (garda: (() => boolean) | null) => void };

export const AdminAntrenamentTab = ({ inregistreazaGardaIesire }: Props) => {
  const { showToast } = useSesiuneAdmin();
  const date = useProgramSaptamanal(inregistreazaGardaIesire);
  const {
    randuri, deschis, saptamanaDeschisa, numarDeschis, istoric,
    titlu, setTitlu, continut, setContinut, corp, vizibil, setVizibil, pePagina, atins, atinge,
    salveaza, operatieProgram, ocupat, titluEditor, revizieEditor,
    deSters, setDeSters, deParasit, setDeParasit, confirmaParasirea, trimite, confirmaStergerea, revinoLa,
  } = date;
  const biblioteca = useRef<HTMLFieldSetElement>(null);
  const [previzDeschisa, setPrevizDeschisa] = useState(false);
  const deschidePreviz = (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.focus();
    setPrevizDeschisa(true);
  };

  const copiaza = () => {
    const url = `${window.location.origin}${LINK}`;
    navigator.clipboard
      .writeText(url)
      .then(() => showToast({ kind: 'success', msg: 'Link copiat.' }))
      // Clipboard-ul poate fi refuzat (permisiuni, context ne-securizat). Linkul
      // e vizibil pe ecran oricum, deci eșecul nu blochează treaba.
      .catch(() => showToast({ kind: 'error', msg: `Nu am putut copia. Linkul e ${url}` }));
  };

  const saptamanaPreviz = { numar: numarDeschis, titlu, corp };

  return (
    <InvelisEditare
      titlu="Program săptămânal"
      actiuni={
        <>
          <button type="button" className={styles['salt-biblioteca']} onClick={() => biblioteca.current?.focus()}>
            <ListBulletsIcon size={17} aria-hidden="true" /> Săptămâni
          </button>
          <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={copiaza}>
            <CopyIcon size={17} aria-hidden="true" /> Copiază linkul
          </Button>
          <Button compact variant="ghost" data-css="admin-btn-ghost" href={LINK} target="_blank" rel="noopener noreferrer">
            <ArrowSquareOutIcon size={17} aria-hidden="true" /> Vezi pagina
          </Button>
          <button type="button" className={styles['deschide-previz']} aria-haspopup="dialog" onClick={deschidePreviz}>
            <EyeIcon size={19} aria-hidden="true" /> Previzualizează
          </button>
        </>
      }
      bara={{
        identitate: (
          <strong>
            {`Săptămâna ${numarDeschis}${deschis.fel === 'noua' ? ' (nouă)' : ''}`}
          </strong>
        ),
        detaliu: titlu || undefined,
        nesalvat: atins,
        probleme: [],
        refuz: null,
        ocupat,
        poatePublica: randuri !== null && (titlu.trim() !== '' || corp.trim() !== ''),
        previzLocala: (
          <Button compact variant="ghost" className={styles['previz-bara-mobil']}
            data-css="admin-btn-ghost"
            aria-label="Previzualizează ciorna"
            aria-haspopup="dialog"
            onClick={deschidePreviz}
          >
            <EyeIcon size={17} aria-hidden="true" /> Previzualizează
          </Button>
        ),
        /* „Publică" înseamnă aici salvează ȘI arată săptămâna asta.
           Săptămânile sînt un program, iar `vizibil` alege care se vede —
           deci verbul nu putea însemna același lucru ca pe clipuri fără să se
           lovească de controlul de vizibilitate al programului. */
        // Pe o săptămână de pe pagină, „Salvează" ar publica textul nou fără
        // previzualizare. Rămâne doar dacă săptămâna nu se vede — sau dacă tocmai
        // a fost trecută pe „Ascunsă", când salvarea n-arată nimic nimănui.
        onSalveaza:
          pePagina && vizibil ? undefined : () => trimite(vizibil),
        onPublica: () => trimite(true),
        seSalveaza: salveaza,
        sePublica: false,
      }}
    >

      <div className={`${adminStyles['admin-config-form']} ${styles['atelier-program']}`} data-css="admin-config-form">
        <div className={styles['editor-program']}>
          <fieldset className={styles.compozitie} disabled={operatieProgram === 'editor'}>
            <legend>
              {`Săptămâna ${numarDeschis}${deschis.fel === 'noua' ? ' (nouă)' : ''}`}
            </legend>
            <div className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
              <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="an-titlu">
                Titlu
              </label>
              <input
                ref={titluEditor}
                id="an-titlu"
                type="text"
                autoComplete="off"
                placeholder="De ex. Intervale și forță"
                value={titlu}
                onChange={(e) => atinge(setTitlu)(e.target.value)}
              />
            </div>

            <EditorCorpSaptamana
              key={revizieEditor}
              continut={continut}
              onSchimba={(nou) => {
                if (textSaptamana(nou) === corp) setContinut(nou);
                else atinge(setContinut)(nou);
              }}
            />
          </fieldset>

          <fieldset className={styles.vizibilitate} disabled={operatieProgram !== null}>
            <legend>Vizibilitatea săptămânii</legend>
            <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
              {vizibil ? 'Săptămâna devine vizibilă după publicare.' : 'Săptămâna rămâne privată dacă o salvezi ca ascunsă.'}
            </p>
            <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator">
              {(
                [
                  [true, 'Vizibilă'],
                  [false, 'Ascunsă'],
                ] as const
              ).map(([val, eticheta]) => (
                <button
                  key={eticheta}
                  type="button"
                  className={`${adminStyles['admin-sursa-tab']}${vizibil === val ? ' activ' : ''}`} data-css={`admin-sursa-tab${vizibil === val ? ' activ' : ''}`}
                  aria-pressed={vizibil === val}
                  onClick={() => atinge(setVizibil)(val)}
                >
                  {eticheta}
                </button>
              ))}
            </div>
          </fieldset>

        </div>
        <BibliotecaSaptamani ref={biblioteca} date={date} />

        <PrevizualizareSaptamana saptamana={saptamanaPreviz} onDeschide={deschidePreviz} />
      </div>

      {previzDeschisa && <DialogPrevizualizareSaptamana saptamana={saptamanaPreviz} onInchide={() => setPrevizDeschisa(false)} />}

      {istoric.length > 0 && saptamanaDeschisa && (
        <VersiuniSaptamana
          numar={saptamanaDeschisa.numar}
          versiuni={istoric}
          ocupat={ocupat}
          onRevino={(id) => void revinoLa(id)}
        />
      )}

      {deSters && (
        <DialogStergeSaptamana
          saptamana={deSters}
          onInchide={() => setDeSters(null)}
          onSterge={() => void confirmaStergerea()}
        />
      )}

      {deParasit && <DialogTextNesalvat onInchide={() => setDeParasit(null)} onRenunta={confirmaParasirea} />}
    </InvelisEditare>
  );
};
