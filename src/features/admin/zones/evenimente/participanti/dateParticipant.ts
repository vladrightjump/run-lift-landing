import { durataCsv } from '../../../../../shared/lib/csv';
import { EMAIL_RE, PHONE_RE, normalizePhone } from '../../../../../shared/lib/validation';
import type { AdminRegistration } from '../api';

/** Cele trei câmpuri de identitate, așa cum se tastează și cum pleacă la server. */
export type DateParticipant = { nume: string; telefon: string; email: string };

export const PARTICIPANT_GOL: DateParticipant = { nume: '', telefon: '', email: '' };

/**
 * Curăță ce s-a tastat și spune primul lucru greșit, în ordinea câmpurilor.
 *
 * O singură regulă pentru adăugare și editare: cât au fost două copii, o
 * corectură făcută într-una se putea uita în cealaltă.
 */
export const verificaParticipant = (
  ciorna: DateParticipant
): { date: DateParticipant } | { eroare: string } => {
  const date = {
    nume: ciorna.nume.trim(),
    telefon: normalizePhone(ciorna.telefon),
    email: ciorna.email.trim(),
  };
  if (date.nume.split(/\s+/).length < 2) return { eroare: 'Scrie numele complet (nume și prenume).' };
  if (!PHONE_RE.test(date.telefon)) return { eroare: 'Numărul de telefon nu arată valid.' };
  if (!EMAIL_RE.test(date.email)) return { eroare: 'Emailul nu arată valid.' };
  return { date };
};

/** Antetul și rândurile exportului, gata de serializat. */
export const randuriCsv = (participanti: readonly AdminRegistration[]): string[][] => [
  // Coloanele de prezență vin la coadă, ca ordinea existentă să nu se mute
  // sub formulele cuiva care deja lucrează cu exportul.
  ['Nr', 'Nume', 'Telefon', 'Email', 'Data înscrierii', 'Prezent', 'Număr', 'Timp final'],
  ...participanti.map((r, i) => [
    String(i + 1),
    r.nume,
    r.telefon,
    r.email,
    new Date(r.created_at).toLocaleString('ro-RO'),
    // Necompletat rămâne CELULĂ GOALĂ, nu „false" și nu „nu": „încă nu se
    // știe" și „n-a venit" sunt lucruri diferite, iar exportul e adesea
    // singurul loc unde cineva le compară.
    r.prezent === true ? 'da' : r.prezent === false ? 'nu' : '',
    r.numar == null ? '' : String(r.numar),
    durataCsv(r.timp_final),
  ]),
];
