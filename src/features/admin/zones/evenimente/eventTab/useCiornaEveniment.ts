import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { parseEventConfig, type EventConfig } from '../../../../../shared/content/eventConfig';
import { useAdminResource } from '../../../data/useAdminResource';
import { useAdminMutation } from '../../../data/useAdminMutation';
import { useSesiuneAdmin } from '../../../data/adminSession';
import { listEventConfig, saveEventConfigDraft, publishEventConfig, restoreEventConfig, type AdminEventConfigRow } from '../api';
import { validateEventConfig, layoutComplet, type CampInvalid } from '../eventConfigForm';
import { mutaReperele, reperiiCareSeMuta } from '../reperele';
import { refuzCuPas, type Pas } from './ajutoare';
import { esteNesalvat } from './nesalvat';

/** Pagina publică randată din ciorna de pe server. */
export const PREVIEW_URL = '/?config=draft';

/**
 * Ciorna evenimentului, de la încărcare până la publicare.
 *
 * Ține documentul, reperul lui de pe server și gărzile care îl apără de o
 * plecare grăbită. Nu știe cum arată formularul: ecranul doar citește de aici
 * și cheamă acțiunile.
 */
export const useCiornaEveniment = (
  /** Vezi `AdminEventTab`: garda consultată de dashboard înainte să schimbe ecranul. */
  inregistreazaGardaIesire: (garda: (() => boolean) | null) => void
) => {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const client = useQueryClient();
  const saveDraft = useAdminMutation(saveEventConfigDraft);
  const publishDraft = useAdminMutation(publishEventConfig);
  const restoreDraft = useAdminMutation(restoreEventConfig);
  const [ciorna, setCiorna] = useState<EventConfig | null>(null);
  /**
   * Documentul așa cum e pe server — reperul față de care „nesalvat" e o
   * afirmație verificabilă.
   *
   * `null` cu o ciornă deschisă înseamnă „n-a ajuns niciodată acolo": ciorna
   * din dialogul de ediție nouă sau cea pornită din publicat trăiește doar în
   * browser. Vezi `eventTab/nesalvat.ts`.
   */
  const [salvat, setSalvat] = useState<EventConfig | null>(null);
  /**
   * Ediția ciornei ÎNCĂRCATE de pe server — nu cea din câmpul „Numărul ediției".
   *
   * Salvarea face `on conflict (editie) where status = 'draft'`, deci un număr
   * schimbat scrie o ciornă SEPARATĂ, iar cea veche rămâne pe server. Fără
   * reperul ăsta n-am avea cum spune că urmează să se întâmple.
   */
  const [editieIncarcata, setEditieIncarcata] = useState<number | null>(null);
  const [salveaza, setSalveaza] = useState(false);
  const [publica, setPublica] = useState(false);
  const [confirmPublicare, setConfirmPublicare] = useState(false);
  /**
   * Ultimul refuz, până la următoarea încercare.
   *
   * Toastul a pornit și n-a fost văzut: 3,2 secunde, peste bara pe care tocmai
   * ai apăsat, fix când se închide dialogul. Rămâne — e semnalul „tocmai s-a
   * întâmplat" — dar mesajul stă și în bară, unde e „încă e adevărat".
   */
  const [refuz, setRefuz] = useState<string | null>(null);
  // Ciorna nu se rescrie sub degetele organizatorului la fiecare poll.
  const atinsa = useRef(false);

  /**
   * Startul de la care s-a plecat — reperul față de care se măsoară o mutare.
   *
   * NU e „valoarea anterioară a câmpului": un `datetime-local` trimite `change`
   * la fiecare componentă parcursă (ziua, apoi luna, apoi ora), deci un delta
   * calculat din ultima valoare ar fi trei mutări mărunte în loc de una. Ancora
   * stă pe loc până când mutarea e acceptată sau refuzată explicit, iar oferta
   * spune atunci cât s-a mutat startul cu totul.
   */
  const [ancoraStart, setAncoraStart] = useState<string | null>(null);

  const { date: randuri } = useAdminResource(useCallback((t: string, signal: AbortSignal) => listEventConfig(t, undefined, signal), []), null, { queryKey: ['evenimente', 'config'] });
  useEffect(() => {
    if (!randuri || atinsa.current) return;
    const draft = randuri.find((r) => r.status === 'draft');
    if (draft) {
      const cfg = parseEventConfig(draft.config);
      setCiorna(cfg);
      setSalvat(cfg);
      setEditieIncarcata(draft.editie);
      setAncoraStart(cfg?.start ?? null);
    }
  }, [randuri]);
  const actualizeazaConfig = (publicat = false) => {
    void client.invalidateQueries({ queryKey: ['admin-resource', token, 'evenimente', 'config'] });
    if (publicat) {
      void client.invalidateQueries({ queryKey: ['admin-resource', token, 'evenimente', 'editions'], refetchType: 'none' });
      void client.invalidateQueries({ queryKey: ['public', 'config'] });
    }
  };

  const publicat = useMemo(() => {
    const row = randuri?.find((r) => r.status === 'published');
    return row ? parseEventConfig(row.config) : null;
  }, [randuri]);

  /**
   * Ciornele deschise pe server. Mai mult de una înseamnă că un număr de ediție
   * schimbat a bifurcat documentul — iar tabul încarcă cea mai NOUĂ
   * (`admin_get_event_config` sortează `created_at desc`), fără s-o spună.
   */
  const ciorne = useMemo(
    () => (randuri ?? []).filter((r) => r.status === 'draft'),
    [randuri]
  );

  const versiuni = useMemo(
    () =>
      (randuri ?? [])
        .filter((r) => r.status === 'superseded' && r.published_at)
        .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? '')),
    [randuri]
  );

  /**
   * O scriere e în zbor — formularul și toate butoanele care ating serverul
   * sunt inerte.
   *
   * Salvarea contează la fel de mult ca publicarea: și ea ține documentul pe
   * care l-a capturat, iar la succes resetează `atinsa` și cheamă `incarca()`,
   * care rescrie ciorna din server. Ce s-a tastat în timpul dus-întorsului
   * dispărea fără urmă.
   */
  const ocupat = salveaza || publica;

  const probleme: CampInvalid[] = ciorna ? validateEventConfig(ciorna) : [];
  /**
   * Ciorna de pe ecran nu e (încă) documentul de pe server.
   *
   * De aici pleacă toate cele trei gărzi: confirmarea la „Renunță", cea la
   * schimbarea tabului, și avertismentul browserului la închiderea paginii.
   * Până acum niciuna nu exista, iar tabul se demontează la schimbarea tabului
   * — deci un click greșit pierdea douăzeci de câmpuri fără o vorbă.
   */
  const nesalvat = esteNesalvat(salvat, ciorna);
  const atentieNumar =
    ciorna && editieIncarcata !== null && ciorna.number !== editieIncarcata
      ? `Salvarea va crea o ciornă separată pentru ediția ${ciorna.number}. ` +
        `Cea a ediției ${editieIncarcata} rămâne pe server, neatinsă.`
      : undefined;
  /**
   * Startul s-a mutat — și odată cu el ar trebui să se mute și ce atârnă de el.
   *
   * Oferit, nu aplicat: un formular care rescrie patru câmpuri pe care nu le-ai
   * atins e un formular în care nu mai știi ce ai setat tu. Dar netratat deloc
   * înseamnă ce se întâmpla până acum — ciorna ediției următoare pornește de la
   * cea publicată, deci moștenește momentul de anunț al ediției TRECUTE, iar
   * nimic nu-l semnala până pe site.
   *
   * Deltele absurde (câmp golit, an tastat pe jumătate) nu produc ofertă: sub
   * un minut n-are ce muta, peste doi ani e o stare de trecere, nu o decizie.
   */
  const mutareOferita = useMemo(() => {
    if (!ciorna || ancoraStart === null || ancoraStart === ciorna.start) return null;
    const delta =
      new Date(`${ciorna.start}${ciorna.tz}`).getTime() -
      new Date(`${ancoraStart}${ciorna.tz}`).getTime();
    if (!Number.isFinite(delta) || Math.abs(delta) < 60_000 || Math.abs(delta) > 730 * 86_400_000) {
      return null;
    }
    const nume = reperiiCareSeMuta({ ...ciorna, start: ancoraStart }, ciorna.start);
    return nume.length > 0 ? { delta, nume } : null;
  }, [ciorna, ancoraStart]);

  const mutaTot = () => {
    if (!ciorna || ancoraStart === null) return;
    atinsa.current = true;
    setCiorna(mutaReperele({ ...ciorna, start: ancoraStart }, ciorna.start));
    setAncoraStart(ciorna.start);
  };

  /**
   * Întrebarea pusă înainte de orice plecare care ar pierde ciorna.
   *
   * `window.confirm`, nu un dialog al nostru: e singura întrebare care poate fi
   * pusă SINCRON, dintr-un handler care trebuie să răspundă „da sau nu" pe loc
   * (schimbarea tabului), și e aceeași voce cu avertismentul nativ de la
   * închiderea paginii. Un dialog React ar fi cerut o mașinărie de intenție
   * amânată pentru o întrebare de o linie.
   */
  const potPleca = (): boolean =>
    !nesalvat ||
    window.confirm(
      'Ciorna are modificări nesalvate. Dacă pleci acum, se pierd. Continui?'
    );

  // Garda predată dashboardului. Se re-înregistrează când se schimbă
  // `nesalvat`, ca să nu răspundă niciodată din starea de acum două randări; se
  // retrage la demontare, altfel ar bloca navigarea din alt tab.
  useEffect(() => {
    inregistreazaGardaIesire(potPleca);
    return () => inregistreazaGardaIesire(null);
  });

  /**
   * Avertismentul nativ la închiderea sau reîncărcarea paginii.
   *
   * Înregistrat doar cât timp există ce pierde: un handler `beforeunload`
   * permanent face unele browsere să trateze pagina ca „ocupată" și blochează
   * restaurarea din bfcache degeaba.
   */
  useEffect(() => {
    if (!nesalvat) return;
    const avertizeaza = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Browserele moderne ignoră textul și afișează mesajul lor; `returnValue`
      // rămâne necesar pentru cele care nu se uită la `preventDefault`.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avertizeaza);
    return () => window.removeEventListener('beforeunload', avertizeaza);
  }, [nesalvat]);

  const seteaza = <K extends keyof EventConfig>(cheie: K, valoare: EventConfig[K]) => {
    atinsa.current = true;
    setCiorna((c) => (c ? { ...c, [cheie]: valoare } : c));
  };

  const seteazaRemindere = (reminders: EventConfig['reminders']) => {
    setCiorna((c) => {
      atinsa.current = true;
      return c ? { ...c, reminders } : c;
    });
  };

  /**
   * O ciornă nouă, venită din dialogul rapid — reperele îi sunt deja recalculate.
   *
   * Ancora se așază pe startul NOU, nu pe cel publicat: mutarea s-a produs
   * deja, iar o ancoră pe startul vechi ar face formularul să ofere imediat o
   * a doua mutare, peste una aplicată.
   *
   * Un refuz descrie documentul care l-a produs. Când se schimbă ciorna
   * deschisă, reproșul nu mai are despre ce să fie.
   */
  const pornesteCiorna = (noua: EventConfig) => {
    atinsa.current = true;
    setRefuz(null);
    setCiorna(noua);
    // Ciorna asta n-a fost niciodată pe server, deci e nesalvată din prima
    // clipă — și e chiar starea pe care ar durea cel mai tare s-o pierzi.
    setSalvat(null);
    setEditieIncarcata(null);
    setAncoraStart(noua.start);
  };

  /**
   * Deschide o ciornă anume dintre cele de pe server.
   *
   * Aceeași cale ca încărcarea inițială, doar că rândul e ales, nu ghicit:
   * `incarca()` ia întotdeauna cea mai nouă, ceea ce e util la deschiderea
   * tabului și inutil când vrei cealaltă.
   */
  const deschideCiorna = (rand: AdminEventConfigRow) => {
    if (!potPleca()) return;
    const cfg = parseEventConfig(rand.config);
    if (!cfg) return;
    atinsa.current = true;
    setRefuz(null);
    setCiorna(cfg);
    setSalvat(cfg);
    setEditieIncarcata(rand.editie);
    setAncoraStart(cfg.start);
  };

  const porneteDinPublicat = () => {
    if (!publicat) return;
    atinsa.current = true;
    setRefuz(null);
    setCiorna({ ...publicat, layout: layoutComplet(publicat.layout) });
    setSalvat(null);
    setEditieIncarcata(null);
    setAncoraStart(publicat.start);
  };

  /**
   * Previzualizarea arată ce e pe ecran, nu ce era pe server.
   *
   * `/?config=draft` reinterogează `admin_get_event_config` și randează rândul
   * `draft` (vezi `shared/lib/useEventConfig.tsx`). Cât timp butonul a fost o simplă
   * ancoră, editai șase câmpuri, deschideai previzualizarea, verificai
   * documentul de DINAINTEA editărilor — și publicai convins că ai văzut. E
   * aceeași clasă de capcană ca `launchAt` moștenit, doar mutată cu un ecran
   * mai jos.
   *
   * Tabul se deschide SINCRON, pe click: un `window.open` de după `await` nu
   * mai e o acțiune a utilizatorului, deci îl blochează browserul. La refuzul
   * salvării se închide la loc — un tab rămas deschis pe configul publicat ar
   * fi exact minciuna pe care o reparăm.
   */
  const previzualizeaza = async () => {
    if (!ciorna || probleme.length > 0) return;
    // Fără 'noopener' în al treilea argument: cu el, `window.open` întoarce
    // `null`, iar tabul rămânea gol, fără să-l mai putem îndrepta sau închide.
    // Legătura înapoi o tăiem de mână.
    const fereastra = window.open('', '_blank');
    if (fereastra) fereastra.opener = null;
    setRefuz(null);
    setSalveaza(true);
    try {
      await saveDraft(token, ciorna.number, ciorna);
      setSalvat(ciorna);
      setEditieIncarcata(ciorna.number);
      atinsa.current = false;
      actualizeazaConfig();
      if (fereastra) fereastra.location.href = PREVIEW_URL;
      // Popup blocat: documentul e salvat, deci linkul din bară (ancora de
      // lângă buton, activă cât timp nu mai sînt diferențe) arată deja ciorna
      // corectă. Nu inventăm o a doua cale.
    } catch (err) {
      fereastra?.close();
      if (!onAuthError(err)) {
        const msg = refuzCuPas('salvare', err);
        setRefuz(msg);
        showToast({ kind: 'error', msg });
      }
    } finally {
      setSalveaza(false);
    }
  };

  const salveazaCiorna = async () => {
    if (!ciorna || probleme.length > 0) return;
    setRefuz(null);
    setSalveaza(true);
    try {
      await saveDraft(token, ciorna.number, ciorna);
      showToast({
        kind: 'success',
        msg: `Ciorna ediției ${ciorna.number} a fost salvată.`,
      });
      // Reperul se mută pe documentul tocmai scris, fără să așteptăm
      // `incarca()`: între cerere și răspuns bara ar continua să spună
      // „Nesalvat" despre un document care e deja pe server.
      setSalvat(ciorna);
      setEditieIncarcata(ciorna.number);
      atinsa.current = false;
      actualizeazaConfig();
    } catch (err) {
      if (!onAuthError(err)) {
        const msg = refuzCuPas('salvare', err);
        setRefuz(msg);
        showToast({ kind: 'error', msg });
      }
    } finally {
      setSalveaza(false);
    }
  };

  /**
   * „Publică" salvează întâi ce e pe ecran, apoi publică.
   *
   * `admin_publish_event_config` primește doar `p_editie`: publică rândul
   * `draft` de pe server, nu documentul din câmpuri. Fără salvarea asta,
   * apăsarea pe „Publică" fără „Salvează" înainte n-avea ce publica
   * (`no_draft`) — iar cu o ciornă VECHE pe server publica documentul vechi
   * și raporta succes. Al doilea e mai rău: nimic nu te trimite să verifici.
   *
   * Cele două apeluri nu sînt o tranzacție. Dacă salvarea trece și publicarea
   * e refuzată, rămîi cu ciorna salvată și cu site-ul pe configul vechi — o
   * stare din care poți relua, și exact ce obții azi apăsînd „Salvează" și
   * eșuînd apoi la „Publică".
   */
  const publicaCiorna = async () => {
    // Aceeași gardă ca la salvare: butonul dezactivat nu e o gardă, iar
    // dialogul nu prinde focusul în capcană.
    if (!ciorna || probleme.length > 0) return;
    setConfirmPublicare(false);
    setRefuz(null);
    setPublica(true);
    // Care apel a picat — singurul lucru care spune dacă editările au ajuns
    // sau nu pe server. Motivul serverului nu-l poate spune.
    let pas: Pas = 'salvare';
    try {
      await saveDraft(token, ciorna.number, ciorna);
      pas = 'publicare';
      await publishDraft(token, ciorna.number);
      showToast({
        kind: 'success',
        msg: `Ediția ${ciorna.number} e publicată.`,
      });
      setSalvat(ciorna);
      atinsa.current = false;
      actualizeazaConfig(true);
    } catch (err) {
      if (!onAuthError(err)) {
        const msg = refuzCuPas(pas, err);
        setRefuz(msg);
        showToast({ kind: 'error', msg });
      }
    } finally {
      setPublica(false);
    }
  };

  const revino = async (id: string, editie: number) => {
    // Reîncărcarea de după revenire așază ciorna de pe server peste cea de pe ecran.
    if (!potPleca()) return;
    setRefuz(null);
    try {
      await restoreDraft(token, id);
      showToast({
        kind: 'success',
        msg: `Ai revenit la o versiune anterioară a ediției ${editie}.`,
      });
      atinsa.current = false;
      actualizeazaConfig(true);
    } catch (err) {
      if (!onAuthError(err)) {
        // Republicarea e singurul buton care schimbă site-ul dintr-un click.
        // Refuzul ei merită aceeași bară ca al celorlalte două scrieri, nu doar
        // toastul de 3,2 secunde.
        const msg = refuzCuPas('revenire', err);
        setRefuz(msg);
        showToast({ kind: 'error', msg });
      }
    }
  };

  const renunta = () => {
    if (!potPleca()) return;
    atinsa.current = false;
    setRefuz(null);
    setCiorna(null);
    setSalvat(null);
    setEditieIncarcata(null);
    setAncoraStart(null);
  };

  return {
    incarcat: randuri !== null,
    ciorna, publicat, ciorne, versiuni, editieIncarcata,
    probleme, nesalvat, atentieNumar, refuz,
    salveaza, publica, ocupat,
    confirmPublicare, setConfirmPublicare,
    mutareOferita, mutaTot, ancoreaza: setAncoraStart,
    seteaza, seteazaRemindere,
    pornesteCiorna, porneteDinPublicat, deschideCiorna, renunta,
    previzualizeaza, salveazaCiorna, publicaCiorna, revino,
  };
};
