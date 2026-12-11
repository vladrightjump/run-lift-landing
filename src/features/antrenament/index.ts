/**
 * API-ul public al funcționalității `/antrenament`: ruta, cardul săptămânii
 * (refolosit de editorul adminului) și cardul „Până atunci" (de pe ecranul de
 * așteptare). Restul folderului e intern; vezi docs/ARCHITECTURE.md.
 */
export { rutaAntrenament, rutaAntrenamenteOnline } from './route';
export { CardSaptamana } from './components/CardSaptamana';
export { CardAntrenament } from './components/CardAntrenament';
export { continutSaptamana, FAZE_SAPTAMANA, textSaptamana } from './data/continutSaptamana';
export type { CheieFaza, ContinutSaptamana } from './data/continutSaptamana';
