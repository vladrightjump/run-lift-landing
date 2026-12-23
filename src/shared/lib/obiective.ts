/** Cât ține câmpul `goal` al contului, cu toate obiectivele la un loc. */
export const MAX_OBIECTIVE = 400;

/** Obiectivele stau în același câmp, câte unul pe rând: așa le scrie și omul în „Datele mele”. */
export const obiective = (goal?: string | null) => (goal ?? '').split('\n').map((rand) => rand.trim()).filter(Boolean);
