import { EDITION } from '../../../shared/content/edition';
import { TITLU_REZUMAT, type Cifra } from './rezumat';

const L = 1080;
const H = 1920;
const MARGINE = 96;
const LATIME = L - 2 * MARGINE;
/** Unde începe explicația de lângă o cifră din listă. */
const COLOANA = 540;
/** Instagram acoperă sus și jos câte 250 px, deci rândurile se opresc la 1670. */
const RANDURI = { deLa: 1108, panaLa: 1570 };
/** Razele culoarelor, cu centrul în colțul din dreapta sus, ca în `Pagina`. Se opresc deasupra prenumelui. */
const RAZE = [180, 235, 290, 345, 400];

export interface Imagine { adresa: string; fisier: File }

/** Imaginea de trimis, 1080 × 1920: prenumele, cifrele de pe card, perioada și adresa site-ului. */
export async function deseneazaRezumat({ cifre, prenume }: { cifre: Cifra[]; prenume: string }): Promise<Imagine> {
  const [total, ...restul] = cifre;
  const canvas = document.createElement('canvas');
  canvas.width = L;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const tema = getComputedStyle(document.documentElement);
  const jeton = (nume: string) => tema.getPropertyValue(nume).trim();
  const [cerneala, alb, portocaliu, litera] = ['--color-text', '--color-surface', '--color-accent', '--font-display'].map(jeton);
  const adresa = EDITION.urls.site.replace('https://', '');

  const font = (marime: number, grosime = 650) => `${grosime} ${marime}px ${litera}`;
  // Cu textul exact: fontul vine pe bucăți, iar „ă”, „ș” și „ț” sunt în alta decât restul.
  const text = [prenume, TITLU_REZUMAT, adresa, ...cifre.flatMap((c) => [c.valoare, c.text])].join(' ');
  // Fără font, imaginea iese cu cel de rezervă.
  await Promise.all([650, 500].map((grosime) => document.fonts.load(font(100, grosime), text))).catch(() => {});

  /** Scrie un rând, micșorat cât să încapă în `latime`. Titlurile au literele mai strânse. */
  const scrie = (rand: string, x: number, y: number, marime: number, latime: number, grosime?: 500) => {
    const alege = (m: number) => { ctx.font = font(m, grosime); ctx.letterSpacing = grosime ? '0px' : `${-0.03 * m}px`; };
    alege(marime);
    alege(marime * Math.min(1, latime / ctx.measureText(rand).width));
    ctx.fillText(rand, x, y);
  };
  const arc = (raza: number, deLa: number, panaLa: number) => {
    ctx.beginPath();
    ctx.arc(L, 0, raza, deLa * Math.PI, panaLa * Math.PI);
    ctx.stroke();
  };

  ctx.fillStyle = cerneala;
  ctx.fillRect(0, 0, L, H);

  ctx.strokeStyle = alb;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 3;
  for (const raza of RAZE) arc(raza, 0.5, 1);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = portocaliu;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  arc(317, 0.62, 0.72);

  ctx.fillStyle = alb;
  scrie(prenume, MARGINE, 510, 104, LATIME);
  ctx.globalAlpha = 0.7;
  scrie(TITLU_REZUMAT, MARGINE, 588, 46, LATIME, 500);
  ctx.globalAlpha = 1;
  ctx.fillStyle = portocaliu;
  scrie(total.valoare, MARGINE - 16, 950, 410, LATIME);
  ctx.fillStyle = alb;
  scrie(total.text, MARGINE, 1038, 72, LATIME);

  const pas = (RANDURI.panaLa - RANDURI.deLa) / restul.length;
  restul.forEach(({ valoare, text: explicatie }, i) => {
    const sus = RANDURI.deLa + i * pas;
    const mijloc = sus + pas / 2;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(MARGINE, sus, LATIME, 3);
    ctx.globalAlpha = 1;
    scrie(valoare, MARGINE, mijloc + 27, 76, COLOANA - MARGINE - 32);
    const randuri = explicatie.replace(', ', ',\n').split('\n');
    randuri.forEach((rand, n) => scrie(rand, COLOANA, mijloc + 14 + (n - (randuri.length - 1) / 2) * 50, 40, L - MARGINE - COLOANA, 500));
  });
  ctx.fillStyle = portocaliu;
  scrie(adresa, MARGINE, 1660, 52, LATIME);

  const blob = await new Promise<Blob | null>((gata) => { canvas.toBlob(gata, 'image/png'); });
  if (!blob) throw new Error('Imaginea nu s-a putut codifica.');
  return { adresa: canvas.toDataURL('image/png'), fisier: new File([blob], 'run-lift-iulie-decembrie-2026.png', { type: 'image/png' }) };
}
