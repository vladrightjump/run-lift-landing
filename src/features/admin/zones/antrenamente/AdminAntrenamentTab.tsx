import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './AdminAntrenamentTab.module.css';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowSquareOutIcon, CopyIcon, EyeIcon, ListBulletsIcon } from '@phosphor-icons/react';
import {
  listWeeklyWorkout,
  saveWeeklyWorkout,
  moveWeeklyWorkout,
  deleteWeeklyWorkout,
  restoreWeeklyWorkout,
  mesajRefuzAntrenament,
  type AdminWorkoutRow,
} from './api';
import { InvelisEditare } from '../../components/InvelisEditare';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminResource } from '../../data/useAdminResource';
import { useAdminMutation } from '../../data/useAdminMutation';
import { continutSaptamana, textSaptamana, type ContinutSaptamana } from '../../../antrenament/index';
import { Dialog } from '../../../../shared/ui/Dialog';
import { EditorCorpSaptamana } from './EditorCorpSaptamana';
import { MeniuActiuni } from '../../../../shared/ui/MeniuActiuni';
import { DialogPrevizualizareSaptamana, PrevizualizareSaptamana } from './PrevizualizareSaptamana';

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
const CONTINUT_GOL: ContinutSaptamana = { mod: 'faze', faze: {} };
const MESAJ_IESIRE = 'Antrenamentul are modificări nesalvate. Dacă pleci acum, se pierd. Continui?';

/** Momentul salvării, scurt. Primește un timestamptz din DB (cu fus), nu ISO
 *  local — de asta nu e `candScurt` din `reperele.ts`, care cere altceva. */
const candSalvat = (iso: string): string =>
  new Date(iso).toLocaleString('ro-RO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Ce e deschis în editor: o săptămână existentă, sau una nouă încă nescrisă. */
type Deschis = { fel: 'noua' } | { fel: 'existenta'; id: string };
type TintaEditor = Deschis | { fel: 'copie'; sursa: AdminWorkoutRow };
type Props = { inregistreazaGardaIesire: (garda: (() => boolean) | null) => void };

export const AdminAntrenamentTab = ({ inregistreazaGardaIesire }: Props) => {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const client = useQueryClient();
  const resource = useAdminResource(listWeeklyWorkout, null, { queryKey: ['antrenamente', 'weekly'] });
  const randuri = resource.date;
  const save = useAdminMutation(saveWeeklyWorkout);
  const move = useAdminMutation(moveWeeklyWorkout);
  const remove = useAdminMutation(deleteWeeklyWorkout);
  const restore = useAdminMutation(restoreWeeklyWorkout);
  const [deschis, setDeschis] = useState<Deschis>({ fel: 'noua' });
  const [titlu, setTitlu] = useState('');
  const [continut, setContinut] = useState<ContinutSaptamana>(CONTINUT_GOL);
  const corp = textSaptamana(continut);
  const [vizibil, setVizibil] = useState(false);
  /**
   * Dacă săptămâna deschisă se vede acum pe pagină, după ultima scriere de aici.
   *
   * Lista o spune și ea, dar după „Publică" editorul trece pe rândul nou
   * înainte ca `incarca()` să-l aducă — iar dacă reîncărcarea cade, nu-l mai
   * aduce deloc. Între timp săptămâna ar părea nepublicată și „Salvează" ar
   * reapărea pe un text care e deja pe pagină.
   */
  const [pePagina, setPePagina] = useState(false);
  const [salveaza, setSalveaza] = useState(false);
  const [operatieProgram, setOperatieProgram] = useState<'lista' | 'editor' | null>(null);
  const ocupat = salveaza || operatieProgram !== null;
  const biblioteca = useRef<HTMLFieldSetElement>(null);
  const titluEditor = useRef<HTMLInputElement>(null);
  const [previzDeschisa, setPrevizDeschisa] = useState(false);
  const [revizieEditor, setRevizieEditor] = useState(0);
  const deschidePreviz = (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.focus();
    setPrevizDeschisa(true);
  };
  const [deSters, setDeSters] = useState<AdminWorkoutRow | null>(null);
  const [deParasit, setDeParasit] = useState<TintaEditor | null>(null);
  /**
   * Oglinda lui `atinsRef`, pentru randare.
   *
   * Ref-ul rămâne autoritatea în cursa de peste `await` (vezi mai jos); starea
   * există fiindcă bara trebuie să ARATE „Nesalvat", iar un ref citit în timpul
   * randării nu declanșează o re-randare când se schimbă.
   */
  const [atins, setAtins] = useState(false);

  /**
   * Formularul a fost atins de om.
   *
   * Ref, nu state, și citit în callback-ul de încărcare, nu într-un efect de
   * sincronizare: valoarea contează exact în clipa în care sosește răspunsul,
   * iar un efect ar fi însemnat o rundă de randare în plus pentru o decizie
   * care nu se vede pe ecran.
   *
   * Cursa pe care o apără: salvezi, componenta reinterogează lista, iar tu
   * începi deja să scrii antrenamentul următor. Răspunsul poartă valoarea de
   * dinainte și n-are voie să-ți șteargă textul din mână.
   *
   * A doua treabă, de la programul numerotat încoace: cu text netrimis în
   * editor, un clic pe altă săptămână ar fi șters în tăcere ce tocmai ai scris.
   * Acum cere confirmare.
   */
  const atinsRef = useRef(false);

  /**
   * Câte atingeri a primit formularul. Crește la fiecare tastă și la fiecare
   * comutare, și nu se resetează niciodată.
   *
   * Nu e o a doua gardă, ci ceasul primeia: `atinsRef` spune DACĂ s-a scris,
   * generația spune CÂND, iar peste un `await` doar a doua întrebare are răspuns
   * corect.
   */
  const generatieRef = useRef(0);

  useEffect(() => {
    inregistreazaGardaIesire(() => !atinsRef.current || window.confirm(MESAJ_IESIRE));
    return () => inregistreazaGardaIesire(null);
  }, [inregistreazaGardaIesire]);

  useEffect(() => {
    if (!atins) return;
    const avertizeaza = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', avertizeaza);
    return () => window.removeEventListener('beforeunload', avertizeaza);
  }, [atins]);

  const incarca = useCallback(async () => {
    const queryKey = ['admin-resource', token, 'antrenamente', 'weekly'];
    await client.cancelQueries({ queryKey });
    await client.invalidateQueries({ queryKey });
  }, [client, token]);

  /** Programul: doar săptămânile publicate, în ordinea lor. */
  const program = (randuri ?? [])
    .filter((r) => r.status === 'published')
    .sort((a, b) => a.numar - b.numar);

  const urmatorul = program.length + 1;
  const ultimaSaptamana = program.at(-1);

  const saptamanaDeschisa =
    deschis.fel === 'existenta' ? (program.find((s) => s.id === deschis.id) ?? null) : null;

  /** Numărul săptămânii din editor — cel pe care-l va primi, dacă e nouă. */
  const numarDeschis = randuri === null ? '—'
    : deschis.fel === 'noua' ? urmatorul : (saptamanaDeschisa?.numar ?? '—');

  /** Versiunile înlocuite ale săptămânii deschise — nu ale întregului program. */
  const istoric =
    saptamanaDeschisa === null
      ? []
      : (randuri ?? []).filter(
          (r) => r.status === 'superseded' && r.numar === saptamanaDeschisa.numar
        );

  const puneInEditor = (s: AdminWorkoutRow | null) => {
    setRevizieEditor((revizie) => revizie + 1);
    atinsRef.current = false;
    setAtins(false);
    if (s === null) {
      setDeschis({ fel: 'noua' });
      setTitlu('');
      setContinut((curent) => curent.mod === 'text' ? { mod: 'text', text: '' } : CONTINUT_GOL);
      setVizibil(false);
      setPePagina(false);
      return;
    }
    setDeschis({ fel: 'existenta', id: s.id });
    setTitlu(s.titlu);
    setContinut(continutSaptamana(s.corp));
    setVizibil(s.vizibil);
    setPePagina(s.vizibil);
  };

  const deschideTinta = (tinta: TintaEditor) => {
    // Pe telefon, lista e sub editor. La alegerea unei săptămâni, focusul
    // revine în editor după ce React a închis eventuala confirmare.
    window.requestAnimationFrame(() => titluEditor.current?.focus());
    if (tinta.fel === 'copie') {
      puneInEditor(null);
      setTitlu(tinta.sursa.titlu);
      atinge(setContinut)(continutSaptamana(tinta.sursa.corp));
      return;
    }
    puneInEditor(tinta.fel === 'noua' ? null : program.find((s) => s.id === tinta.id) ?? null);
  };

  /** Deschide altceva în editor, dar nu peste text netrimis fără să întrebe. */
  const cereDeschiderea = (tinta: TintaEditor) => {
    if (atinsRef.current) {
      setDeParasit(tinta);
      return;
    }
    deschideTinta(tinta);
  };

  const confirmaParasirea = () => {
    if (deParasit === null) return;
    const tinta = deParasit;
    setDeParasit(null);
    deschideTinta(tinta);
  };

  const trimite = async (vizibilDupa: boolean) => {
    setSalveaza(true);
    /**
     * Generația de dinainte de `await`. La întoarcere spune dacă s-a mai tastat
     * ceva cât timp cererea era în zbor.
     *
     * Contor, nu o copie a valorilor: după `await`, `titlu`/`corp`/`vizibil` din
     * corpul funcției sunt cele din randarea în care a pornit salvarea, deci o
     * comparație cu ele ar compara vechiul cu vechiul și ar răspunde mereu „nu
     * s-a schimbat nimic". Ref-ul e citit în clipa întoarcerii.
     */
    const generatia = generatieRef.current;
    try {
      /**
       * Id-ul întors NU se aruncă.
       *
       * O editare de conținut trece rândul `p_id` în `superseded` și inserează
       * unul nou, cu alt uuid. Fără re-ancorare, `deschis` ar rămâne pe rândul
       * înlocuit: legenda ar deveni „Săptămâna —", panoul de versiuni ar
       * dispărea, iar a doua salvare ar fi refuzată cu `not_found` — adică exact
       * drumul „corectez o greșeală, apoi încă una".
       *
       * Corect pe amândouă căile serverului: peticul de vizibilitate întoarce
       * `p_id` neschimbat, editarea de conținut întoarce id-ul nou.
       */
      const idNou = await save(
        token,
        deschis.fel === 'noua' ? null : deschis.id,
        titlu,
        corp,
        vizibilDupa
      );
      // Golim garda de text nesalvat DOAR dacă nimeni n-a mai scris între timp.
      // Altfel ce s-a tastat în timpul salvării ar fi trecut drept salvat, iar
      // schimbarea săptămânii l-ar fi aruncat fără să întrebe.
      const faraEditariNoi = generatieRef.current === generatia;
      if (faraEditariNoi) {
        atinsRef.current = false;
        setAtins(false);
      }
      showToast({
        kind: 'success',
        msg:
          deschis.fel === 'noua'
            ? vizibilDupa
              ? `Săptămâna ${urmatorul} e publicată — pagina o arată.`
              : `Săptămâna ${urmatorul} e salvată, încă ascunsă.`
            : vizibilDupa
              ? 'Publicat. Pagina arată textul nou.'
              : 'Salvat. Săptămâna rămâne ascunsă.',
      });
      // După o săptămână nouă, editorul se pregătește pentru următoarea.
      if (deschis.fel === 'noua' && faraEditariNoi) puneInEditor(null);
      else {
        setDeschis({ fel: 'existenta', id: idNou });
        if (faraEditariNoi) setVizibil(vizibilDupa);
        setPePagina(vizibilDupa);
      }
      incarca();
    } catch (err) {
      if (!onAuthError(err)) showToast({ kind: 'error', msg: mesajRefuzAntrenament(err) });
    } finally {
      setSalveaza(false);
    }
  };

  const modificaProgramul = async (zona: 'lista' | 'editor', scrie: () => Promise<void>) => {
    // Ține selecția și vizibilitatea stabile până știm ce rând a fost scris.
    setOperatieProgram(zona);
    try {
      await scrie();
      await incarca();
    } catch (err) {
      if (!onAuthError(err)) showToast({ kind: 'error', msg: mesajRefuzAntrenament(err) });
    } finally {
      setOperatieProgram(null);
    }
  };

  const muta = (s: AdminWorkoutRow, directie: -1 | 1) =>
    modificaProgramul('lista', async () => { await move(token, s.id, directie); });

  const comutaVizibilitatea = (s: AdminWorkoutRow) =>
    modificaProgramul('lista', async () => {
      await save(token, s.id, s.titlu, s.corp, !s.vizibil);
      if (deschis.fel === 'existenta' && deschis.id === s.id) {
        setVizibil(!s.vizibil);
        setPePagina(!s.vizibil);
      }
    });

  const confirmaStergerea = async () => {
    if (deSters === null) return;
    const s = deSters;
    setDeSters(null);
    await modificaProgramul('editor', async () => {
      await remove(token, s.id);
      // Ștergerea renumerotează tot ce urmează, deci editorul nu mai poate ține
      // o săptămână care s-ar putea să nu mai fie aceeași.
      if (deschis.fel === 'existenta' && deschis.id === s.id) puneInEditor(null);
      showToast({ kind: 'success', msg: `Săptămâna ${s.numar} a fost ștearsă.` });
    });
  };

  const revinoLa = async (id: string) => {
    if (atinsRef.current && !window.confirm('Restaurarea versiunii înlocuiește modificările nesalvate. Continui?')) return;
    /**
     * Versiunea la care revenim, citită ÎNAINTE de cerere.
     *
     * `incarca()` nu mai scrie în câmpurile editorului — `puneInEditor` e singurul
     * care o face. Fără linia asta, revenirea ar reîmprospăta lista și ar lăsa în
     * textarea textul tocmai înlocuit: ecranul ar spune că versiunea veche e
     * publicată, dar ar arăta conținutul celei noi, iar următoarea salvare l-ar
     * fi scris înapoi peste restaurare.
     */
    const versiune = (randuri ?? []).find((r) => r.id === id) ?? null;
    await modificaProgramul('editor', async () => {
      await restore(token, id);
      showToast({ kind: 'success', msg: 'Versiunea aceea e din nou publicată.' });
      // Rândul acela e acum cel publicat al săptămânii. `puneInEditor` golește și
      // garda de text nesalvat.
      if (versiune) puneInEditor({ ...versiune, status: 'published' });
      else setDeschis({ fel: 'existenta', id });
    });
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

  const atinge = <T,>(set: (v: T) => void) => (v: T) => {
    atinsRef.current = true;
    setAtins(true);
    generatieRef.current += 1;
    set(v);
  };

  const curenta = program.filter((saptamana) => saptamana.vizibil).at(-1);
  const saptamanaPreviz = { numar: numarDeschis, titlu, corp };

  return (
    <InvelisEditare
      titlu="Program săptămânal"
      actiuni={
        <>
          <button type="button" className={styles['salt-biblioteca']} onClick={() => biblioteca.current?.focus()}>
            <ListBulletsIcon size={17} aria-hidden="true" /> Săptămâni
          </button>
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={copiaza}>
            <CopyIcon size={17} aria-hidden="true" /> Copiază linkul
          </button>
          <a className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" href={LINK} target="_blank" rel="noopener noreferrer">
            <ArrowSquareOutIcon size={17} aria-hidden="true" /> Vezi pagina
          </a>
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
          <button
            type="button"
            className={`${adminRoot['admin-btn-ghost']} ${styles['previz-bara-mobil']}`}
            data-css="admin-btn-ghost"
            aria-label="Previzualizează ciorna"
            aria-haspopup="dialog"
            onClick={deschidePreviz}
          >
            <EyeIcon size={17} aria-hidden="true" /> Previzualizează
          </button>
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
        <fieldset ref={biblioteca} tabIndex={-1} className={styles.biblioteca} disabled={ocupat}>
          <legend>Săptămâni</legend>
          {randuri !== null && (
            <div className={styles['rezumat-biblioteca']}>
              <span>{program.length} {program.length === 1 ? 'săptămână' : 'săptămâni'}</span>
              <p>Pe site acum <strong>{curenta ? `Săptămâna ${curenta.numar}` : 'nimic'}</strong></p>
            </div>
          )}

          {randuri === null && (resource.eroare ? (
            <div className={styles['lista-stare']}>
              <p role="alert" className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nu am putut încărca programul.</p>
              <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => void resource.reincarca()}>Reîncearcă</button>
            </div>
          ) : (
            <p role="status" className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Se încarcă programul…</p>
          ))}
          {randuri !== null && program.length === 0 && (
            <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Programul e gol. Compune prima săptămână în editor.</p>
          )}

          {program.length > 0 && (
            <ol className={styles['lista-program']} aria-label="Săptămânile din program">
              {program.map((s, i) => (
                <li key={s.id} data-selectata={deschis.fel === 'existenta' && deschis.id === s.id || undefined}>
                  <span className={styles['numar-saptamana']} aria-hidden="true">{String(s.numar).padStart(2, '0')}</span>
                  <div className={styles['info-saptamana']}>
                    <button
                      type="button"
                      className={`${adminStyles['admin-layout-nume']} ${adminStyles['admin-btn-link']} ${styles['alege-saptamana']}`}
                      data-css="admin-layout-nume admin-btn-link"
                      onClick={() => cereDeschiderea({ fel: 'existenta', id: s.id })}
                      aria-current={deschis.fel === 'existenta' && deschis.id === s.id ? 'true' : undefined}
                    >
                      {s.titlu || '(fără titlu)'}
                    </button>
                    <span className={styles['stare-saptamana']} data-vizibila={s.vizibil || undefined}>
                      {s.id === curenta?.id ? 'Curentă pe site' : s.vizibil ? 'Vizibilă' : 'Ascunsă'}
                    </span>
                  </div>
                  <MeniuActiuni eticheta={`Acțiuni săptămâna ${s.numar}`} elemente={[
                    { eticheta: `Mută săptămâna ${s.numar} mai sus`, icon: 'sus', dezactivat: i === 0, onAlege: () => void muta(s, -1) },
                    { eticheta: `Mută săptămâna ${s.numar} mai jos`, icon: 'jos', dezactivat: i === program.length - 1, onAlege: () => void muta(s, 1) },
                    { eticheta: `${s.vizibil ? 'Ascunde' : 'Arată'} săptămâna ${s.numar}`, onAlege: () => void comutaVizibilitatea(s) },
                    { eticheta: `Șterge săptămâna ${s.numar}`, icon: 'sterge', distructiv: true, separatInainte: true, onAlege: () => setDeSters(s) },
                  ]} />
                </li>
              ))}
            </ol>
          )}

          <div className={styles['actiuni-biblioteca']}>
            <button
              type="button"
              className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
              onClick={() => cereDeschiderea({ fel: 'noua' })}
              disabled={randuri === null || deschis.fel === 'noua'}
            >
              + Săptămâna {urmatorul}
            </button>
            {ultimaSaptamana && (
              <button
                type="button"
                className={adminRoot['admin-btn-ghost']}
                data-css="admin-btn-ghost"
                onClick={() => cereDeschiderea({ fel: 'copie', sursa: ultimaSaptamana })}
              >
                Copiază Săptămâna {ultimaSaptamana.numar}
              </button>
            )}
          </div>
        </fieldset>

        <PrevizualizareSaptamana saptamana={saptamanaPreviz} onDeschide={deschidePreviz} />
      </div>

      {previzDeschisa && <DialogPrevizualizareSaptamana saptamana={saptamanaPreviz} onInchide={() => setPrevizDeschisa(false)} />}

      {istoric.length > 0 && saptamanaDeschisa && (
        <div className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
          <h3>Versiuni anterioare ale Săptămânii {saptamanaDeschisa.numar}</h3>
          <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
            Doar editările de conținut lasă o versiune. Ascunderea și arătarea nu — altfel lista
            ar fi plină de rânduri identice.
          </p>
          {/* Aceleași clase ca istoricul ediției din tabul „Evenimentul" — e
              aceeași listă, cu aceeași treabă. */}
          <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
            <div className={adminStyles['admin-table']} data-css="admin-table">
              {istoric.map((v) => (
                <div key={v.id} className={adminStyles['admin-row']} data-css="admin-row">
                  <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">{v.titlu || '(fără titlu)'}</span>
                  <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">{candSalvat(v.creat_la)}</span>
                  <button
                    type="button"
                    className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                    onClick={() => void revinoLa(v.id)}
                    disabled={ocupat}
                  >
                    Revino la ea
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {deSters && (
        <Dialog
          titlu={`Ștergi Săptămâna ${deSters.numar}?`}
          rol="alertdialog"
          onInchide={() => setDeSters(null)}
        >
          <p>
            „{deSters.titlu || '(fără titlu)'}" dispare cu tot cu versiunile ei, iar săptămânile
            de după se renumerotează. Nu se poate anula.
          </p>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => setDeSters(null)}>
              Nu șterge
            </button>
            <button
              type="button"
              className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
              onClick={() => void confirmaStergerea()}
            >
              Șterge săptămâna
            </button>
          </div>
        </Dialog>
      )}

      {deParasit && (
        <Dialog
          titlu="Ai text nesalvat"
          rol="alertdialog"
          onInchide={() => setDeParasit(null)}
        >
          <p>
            Ce-ai scris în editor nu e salvat. Dacă deschizi altă săptămână acum, se pierde.
          </p>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => setDeParasit(null)}>
              Rămân aici
            </button>
            <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" onClick={confirmaParasirea}>
              Renunț la text
            </button>
          </div>
        </Dialog>
      )}
    </InvelisEditare>
  );
};
