import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { isDuplicateError, sendConfirmationEmail } from '../../../../inscriere';
import { toCsv } from '../../../../../shared/lib/csv';
import { useAdminMutation } from '../../../data/useAdminMutation';
import { useSesiuneAdmin } from '../../../data/adminSession';
import {
  addRegistration, updateRegistration, deleteRegistration, undeleteRegistration,
  deleteWaitlist, undeleteWaitlist, promoteWaitlist, setPrezenta, refuzPrezenta,
} from '../api';
import type { AdminRegistration, AdminWaitlistEntry, Prezenta } from '../api';
import { motivUndoEsuat } from '../dashboardRezumate';
import { PARTICIPANT_GOL, randuriCsv, verificaParticipant } from './dateParticipant';
import type { DateParticipant } from './dateParticipant';

/** Motivele refuzului, traduse. Fiecare cere altceva de la operator. */
const MESAJ_PREZENTA: Record<NonNullable<ReturnType<typeof refuzPrezenta>>, string> = {
  numar_duplicat: 'Numărul e deja dat altcuiva din ediția asta.',
  numar_invalid: 'Numărul de concurs e un întreg pozitiv.',
  timp_invalid: 'Timpul nu a fost înțeles. Scrie-l ca 32:15 sau 1:02:15.',
  not_found: 'Înscrierea nu mai există — poate a fost ștearsă între timp.',
};

type Optiuni = {
  /** Ediția ale cărei rânduri sunt încărcate; schimbarea ei golește căutarea și dialogurile. */
  editieDate: number | null;
  rows: AdminRegistration[] | null;
  waitlist: AdminWaitlistEntry[] | null;
  setRows: Dispatch<SetStateAction<AdminRegistration[] | null>>;
  setWaitlist: Dispatch<SetStateAction<AdminWaitlistEntry[] | null>>;
  refresh: () => void;
  locuri: number;
};

type RandSters = { id: string; nume: string };

/**
 * Starea și scrierile ecranului Participanți.
 *
 * Se cheamă din dashboard, nu din ecran: ecranul se demontează când treci pe
 * altul, iar căutarea și rândul început trebuie să fie la locul lor la
 * întoarcere.
 */
export const useParticipanti = ({
  editieDate, rows, waitlist, setRows, setWaitlist, refresh, locuri,
}: Optiuni) => {
  const { token, onAuthError: handleAuthError, showToast } = useSesiuneAdmin();
  const addRegistrationMutation = useAdminMutation(addRegistration);
  const updateRegistrationMutation = useAdminMutation(updateRegistration);
  const deleteRegistrationMutation = useAdminMutation(deleteRegistration);
  const undeleteRegistrationMutation = useAdminMutation(undeleteRegistration);
  const deleteWaitlistMutation = useAdminMutation(deleteWaitlist);
  const undeleteWaitlistMutation = useAdminMutation(undeleteWaitlist);
  const promoteWaitlistMutation = useAdminMutation(promoteWaitlist);
  const setPrezentaMutation = useAdminMutation(setPrezenta);

  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DateParticipant>(PARTICIPANT_GOL);
  const [saving, setSaving] = useState(false);
  const [confirmRow, setConfirmRow] = useState<AdminRegistration | null>(null);
  const [prezentaRow, setPrezentaRow] = useState<AdminRegistration | null>(null);

  // Schimbarea ediției înseamnă alt set de date — golim ca să nu se vadă o clipă
  // lista ediției anterioare sub numărul nou.
  const [editieDatePrecedenta, setEditieDatePrecedenta] = useState(editieDate);
  if (editieDatePrecedenta !== editieDate) {
    // Ajustarea înaintea randării copiilor evită afișarea pentru un cadru a
    // cifrelor vechi sub titlul ediției noi (inclusiv la Back/Forward).
    setEditieDatePrecedenta(editieDate);
    setQuery('');
    setAddOpen(false);
    setEditId(null);
    // Altfel dialogul de confirmare rămâne deschis peste ediția nouă și
    // „Da, șterge" ar lovi un rând care nu mai e în lista vizibilă.
    setConfirmRow(null);
    setPrezentaRow(null);
  }

  /**
   * Rândurile cu o acțiune în zbor.
   *
   * Pe rând, nu global: un rând ocupat n-are de ce să înghețe restul tabelului,
   * iar organizatorul lucrează pe mai multe rânduri în aceeași fereastră de
   * câteva secunde. Butoanele se randau fără `disabled` cât ținea dus-întorsul,
   * deci al doilea clic pleca la server ca și primul.
   */
  const [randuriOcupate, setRanduriOcupate] = useState<ReadonlySet<string>>(new Set());
  const elibereaza = (id: string) =>
    setRanduriOcupate((s) => {
      const fara = new Set(s);
      fara.delete(id);
      return fara;
    });
  const ocupa = (id: string) => setRanduriOcupate((s) => new Set(s).add(id));

  // Promovează o persoană din așteptare în participanți + email de confirmare.
  const handlePromote = (row: AdminWaitlistEntry) => {
    if (randuriOcupate.has(row.id)) return;
    const before = waitlist ?? [];
    ocupa(row.id);
    setWaitlist(before.filter((w) => w.id !== row.id));
    promoteWaitlistMutation(token, row.id)
      .then((newId) => {
        if (newId) void sendConfirmationEmail(newId);
        refresh();
        showToast({ kind: 'success', msg: `${row.nume} a fost promovat la participanți.` });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        setWaitlist(before);
        showToast({ kind: 'error', msg: 'Promovarea nu a mers. Încearcă din nou.' });
      })
      .finally(() => elibereaza(row.id));
  };

  /**
   * Ștergerea cu „Anulează" în notificare, aceeași pentru înscriși și pentru
   * lista de așteptare.
   *
   * Reversare, nu reinserare: același rând, deci același `created_at` și aceeași
   * poziție în ordinea de promovare. Înainte, undo apela `addRegistration`, care
   * sărea peste garda de capacitate și dădea rândului recreat un `created_at` nou.
   */
  const stergeCuAnulare = <R extends RandSters>(
    row: R,
    pe: {
      lista: R[];
      pune: (lista: R[]) => void;
      sterge: (token: string, id: string) => Promise<unknown>;
      readu: (token: string, id: string) => Promise<unknown>;
      sters: string;
      readus: string;
    }
  ) => {
    if (randuriOcupate.has(row.id)) return;
    ocupa(row.id);
    pe.pune(pe.lista.filter((r) => r.id !== row.id));
    pe.sterge(token, row.id)
      .then(() => {
        showToast({
          kind: 'error',
          msg: `${row.nume} ${pe.sters}`,
          undo: () => {
            pe.readu(token, row.id)
              .then(() => {
                refresh();
                showToast({ kind: 'success', msg: `${row.nume} ${pe.readus}` });
              })
              .catch((err) => {
                if (handleAuthError(err)) return;
                refresh();
                showToast({ kind: 'error', msg: motivUndoEsuat(err, row.nume) });
              });
          },
        });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        pe.pune(pe.lista);
        showToast({ kind: 'error', msg: 'Ștergerea nu a mers. Încearcă din nou.' });
      })
      .finally(() => elibereaza(row.id));
  };

  const handleDeleteWaitlist = (row: AdminWaitlistEntry) =>
    stergeCuAnulare(row, {
      lista: waitlist ?? [],
      pune: setWaitlist,
      sterge: deleteWaitlistMutation,
      readu: undeleteWaitlistMutation,
      sters: 'a fost șters din așteptare.',
      readus: 'a fost readus pe listă.',
    });

  // Ștergerea efectivă — rulează doar după confirmarea din dialog.
  const handleDelete = (row: AdminRegistration) =>
    stergeCuAnulare(row, {
      lista: rows ?? [],
      pune: setRows,
      sterge: deleteRegistrationMutation,
      readu: undeleteRegistrationMutation,
      sters: 'a fost șters.',
      readus: 'a fost readus în listă.',
    });

  /** Datele din rândul deschis, curățate; `null` după ce a spus ce e greșit. */
  const dateVerificate = (): DateParticipant | null => {
    const rezultat = verificaParticipant(draft);
    if ('date' in rezultat) return rezultat.date;
    showToast({ kind: 'error', msg: rezultat.eroare });
    return null;
  };

  const handleAdd = () => {
    if (saving) return;
    const date = dateVerificate();
    if (!date) return;
    if ((rows ?? []).length >= locuri) {
      showToast({ kind: 'error', msg: `Toate cele ${locuri} locuri sunt ocupate.` });
      return;
    }
    setSaving(true);
    addRegistrationMutation(token, date)
      .then(() => {
        setAddOpen(false);
        setDraft(PARTICIPANT_GOL);
        refresh();
        showToast({ kind: 'success', msg: `${date.nume} a fost adăugat.` });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        // Garda de capacitate stă acum pe server, nu doar în verificarea de mai
        // sus: numărătoarea din client e mereu cu până la 15 secunde în urmă.
        const text = err instanceof Error ? err.message : String(err);
        showToast({
          kind: 'error',
          msg: isDuplicateError(err)
            ? 'Există deja o înscriere cu acest email.'
            : text.includes('event_full')
            ? 'Ediția e plină — s-a ocupat ultimul loc între timp.'
            : 'Nu am putut salva. Încearcă din nou.',
        });
      })
      .finally(() => setSaving(false));
  };

  const handleUpdate = () => {
    if (saving || !editId) return;
    const date = dateVerificate();
    if (!date) return;
    setSaving(true);
    updateRegistrationMutation(token, editId, date)
      .then(() => {
        setAddOpen(false);
        setEditId(null);
        setDraft(PARTICIPANT_GOL);
        refresh();
        showToast({ kind: 'success', msg: `${date.nume} a fost actualizat.` });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        showToast({
          kind: 'error',
          msg: isDuplicateError(err)
            ? 'Există deja o înscriere cu acest email.'
            : 'Nu am putut salva modificările. Încearcă din nou.',
        });
      })
      .finally(() => setSaving(false));
  };

  const handlePrezenta = (row: AdminRegistration, date: Prezenta) => {
    if (randuriOcupate.has(row.id)) return;
    ocupa(row.id);
    setPrezentaMutation(token, row.id, date)
      .then(() => {
        setPrezentaRow(null);
        refresh();
        showToast({ kind: 'success', msg: `Prezența pentru ${row.nume} a fost salvată.` });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        const motiv = refuzPrezenta(err);
        showToast({
          kind: 'error',
          msg: motiv ? MESAJ_PREZENTA[motiv] : 'Nu am putut salva. Încearcă din nou.',
        });
      })
      .finally(() => elibereaza(row.id));
  };

  const startEdit = (row: AdminRegistration) => {
    setEditId(row.id);
    setDraft({ nume: row.nume, telefon: row.telefon, email: row.email });
    setAddOpen(true);
  };

  /** „+ Adaugă": deschide sau închide rândul, mereu gol. */
  const comutaAdaugare = () => {
    setAddOpen((v) => !v);
    setEditId(null);
    setDraft(PARTICIPANT_GOL);
  };

  const renunta = () => {
    setAddOpen(false);
    setEditId(null);
  };

  const exportCsv = (editie: number) => {
    const csv = toCsv(randuriCsv(rows ?? []));
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `run-lift-participanti-editia-${editie}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return {
    query, setQuery,
    rand: { deschis: addOpen, ciorna: draft, setCiorna: setDraft, editId, saving },
    randuriOcupate,
    confirmRow, setConfirmRow,
    prezentaRow, setPrezentaRow,
    comutaAdaugare, startEdit, renunta,
    salveaza: editId ? handleUpdate : handleAdd,
    sterge: handleDelete,
    salveazaPrezenta: handlePrezenta,
    promoveaza: handlePromote,
    stergeDinAsteptare: handleDeleteWaitlist,
    exportCsv,
  };
};

export type Participanti = ReturnType<typeof useParticipanti>;
