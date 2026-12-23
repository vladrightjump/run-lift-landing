import type { Goal } from './member';

/** Cât ține câmpul `goal` al contului, cu toate obiectivele la un loc. */
export const MAX_OBIECTIVE = 400;

/** Cel mai lung răspuns al organizatorilor la un obiectiv. */
export const MAX_RASPUNS = 600;

/** Un obiectiv activ fără răspuns sau schimbat după răspuns. */
export const asteaptaRaspuns = (o: Pick<Goal, 'text' | 'achieved_at' | 'reply_to'>) => !o.achieved_at && o.reply_to !== o.text;

/** Lista celor active, așa cum o ține contul: câte unul pe rând. */
export const obiective = (goal?: string | null) => (goal ?? '').split('\n').map((rand) => rand.trim()).filter(Boolean);
