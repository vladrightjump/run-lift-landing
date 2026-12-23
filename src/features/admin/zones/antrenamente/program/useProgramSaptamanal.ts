import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  listWeeklyWorkout,
  saveWeeklyWorkout,
  moveWeeklyWorkout,
  deleteWeeklyWorkout,
  restoreWeeklyWorkout,
  mesajRefuzAntrenament,
  type AdminWorkoutRow,
} from '../api';
import { useSesiuneAdmin } from '../../../data/adminSession';
import { useAdminResource } from '../../../data/useAdminResource';
import { useAdminMutation } from '../../../data/useAdminMutation';
import { continutSaptamana, textSaptamana, type ContinutSaptamana } from '../../../../antrenament/index';

const CONTINUT_GOL: ContinutSaptamana = { mod: 'faze', faze: {} };
const MESAJ_IESIRE = 'Antrenamentul are modificări nesalvate. Dacă pleci acum, se pierd. Continui?';

/** Ce e deschis în editor: o săptămână existentă, sau una nouă încă nescrisă. */
type Deschis = { fel: 'noua' } | { fel: 'existenta'; id: string };
export type TintaEditor = Deschis | { fel: 'copie'; sursa: AdminWorkoutRow };
type Garda = (garda: (() => boolean) | null) => void;

/**
 * Programul și săptămâna deschisă în editor: ce se scrie, ce e nesalvat și toate
 * scrierile spre server. Ecranul doar le așază.
 */
export const useProgramSaptamanal = (inregistreazaGardaIesire: Garda) => {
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
  const titluEditor = useRef<HTMLInputElement>(null);
  const [revizieEditor, setRevizieEditor] = useState(0);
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

  const atinge = <T,>(set: (v: T) => void) => (v: T) => {
    atinsRef.current = true;
    setAtins(true);
    generatieRef.current += 1;
    set(v);
  };

  const curenta = program.filter((saptamana) => saptamana.vizibil).at(-1);

  return {
    resource, randuri, program, urmatorul, ultimaSaptamana, curenta,
    deschis, saptamanaDeschisa, numarDeschis, istoric,
    titlu, setTitlu, continut, setContinut, corp, vizibil, setVizibil, pePagina, atins, atinge,
    salveaza, operatieProgram, ocupat, titluEditor, revizieEditor,
    deSters, setDeSters, deParasit, setDeParasit,
    cereDeschiderea, confirmaParasirea, trimite, muta, comutaVizibilitatea, confirmaStergerea, revinoLa,
  };
};

export type ProgramSaptamanal = ReturnType<typeof useProgramSaptamanal>;
