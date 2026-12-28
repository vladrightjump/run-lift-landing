import type { Locator, Page } from '@playwright/test';
import { SUPABASE } from '../../src/shared/lib/backend';
import { installAdminResponses } from '../support/admin';
import { copieHandler, rulareCopie } from '../support/handlers';
import { EDITIA_DE_TEST } from '../support/builders/editiaDeTest';
import { member } from '../support/builders/member';
import { functionReply, type ResponseOptions } from '../support/responses';
import { expect, test } from '../support/playwright';
import { foaieFonturi } from './fonturi';

export type Cadru = {
  /** Numele fișierului, fără lățime. */
  nume: string;
  url: string;
  /** Elementul care arată că pagina e gata de fotografiat. */
  gata: (page: Page) => Locator;
  /** Pașii de după încărcare: deschide un dialog, trimite un formular. */
  pregateste?: (page: Page) => Promise<void>;
  /** Un mesaj care dispare singur după câteva secunde; rămâne pe ecran pentru captură. */
  mesaj?: string;
  raspunsuri?: Record<string, unknown>;
  /** Răspunsul unei funcții Edge: numele, corpul și statusul. */
  functie?: [nume: string, corp: unknown, optiuni?: ResponseOptions];
  /** Ora paginii. Implicit, ora datelor din `tests/support/adminEcrane.ts`. */
  moment?: number;
  /** Doar partea vizibilă, pentru dialoguri. Implicit, pagina întreagă. */
  fereastra?: boolean;
  /** Pixeli care au voie să difere. Peste o neclaritate, Chromium rotunjește altfel marginile de la o captură la alta. */
  pixeli?: number;
  admin?: boolean;
  cont?: boolean;
};

const MOMENT = Date.parse('2026-10-07T09:00:00Z');
const DIMENSIUNI = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const GITHUB = 'https://api.github.com';
const FONTURI = 'https://fonts.gstatic.com';
/** Butonul Google real vine de la Google și nu poate fi fotografiat stabil. */
const GOOGLE = `window.google={accounts:{id:{initialize(){},renderButton(c){
  const b=document.createElement('button');b.type='button';b.textContent='Google';c.append(b)}}}}`;

/** Câte o captură pe telefon și pe desktop, cu ceasul oprit și fără mișcare. */
export function captureaza(cadru: Cadru) {
  for (const viewport of DIMENSIUNI) {
    test.describe(`${viewport.width}px`, () => {
      test.use({ viewport });
      test(cadru.nume, async ({ page, network, baseURL }) => {
        // Aceeași ediție în ambele versiuni, chiar dacă una și-a aliniat instantaneul din cod.
        installAdminResponses(network, { public_config: EDITIA_DE_TEST, ...cadru.raspunsuri });
        // Ultima copie a bazei, din duminica dinaintea datelor de test.
        network.use(copieHandler([rulareCopie('2026-10-04T19:17:00Z')]));
        if (cadru.functie) network.use(functionReply(...cadru.functie));
        // Hărți, clipuri și postere: conținut din afara site-ului, diferit de la o rulare la alta.
        await page.route(
          ({ origin }) => ![baseURL, SUPABASE.url, FONTURI, GITHUB].includes(origin),
          (ruta) => ruta.request().url().startsWith('https://accounts.google.com/gsi/client')
            ? ruta.fulfill({ contentType: 'text/javascript', body: GOOGLE })
            : ruta.abort(),
        );
        await page.route('https://fonts.googleapis.com/**', foaieFonturi);
        await page.clock.setFixedTime(cadru.moment ?? MOMENT);
        await page.addInitScript(({ admin, cont, id }) => {
          if (admin) localStorage.setItem('runlift_admin_token', 'token-e2e');
          if (cont) localStorage.setItem('runlift-google-member', JSON.stringify({ token: 'token-e2e', user_id: id }));
        }, { admin: cadru.admin, cont: cadru.cont, id: member.user_id });

        await page.goto(cadru.url);
        await page.waitForLoadState('networkidle');
        await cadru.pregateste?.(page);
        await expect(cadru.gata(page)).toBeVisible();
        if (cadru.mesaj) {
          await expect(page.getByRole('status').getByText(cadru.mesaj)).toBeVisible();
          await opresteTemporizatoarele(page);
        }
        await asteaptaResursele(page, !cadru.fereastra);

        await expect(page).toHaveScreenshot(`${cadru.nume}-${viewport.width}.png`, { fullPage: !cadru.fereastra, maxDiffPixels: cadru.pixeli });
      });
    });
  }
}

/** Altfel mesajul dispare sau nu, după cât a durat încărcarea imaginilor. */
const opresteTemporizatoarele = (page: Page) => page.evaluate(() => {
  // Ceasul Playwright numără temporizatoarele de la 10^12, deci ne oprim după ultimele 5.000.
  const ultimul = window.setTimeout(() => {});
  for (let id = ultimul; id > ultimul - 5_000; id--) window.clearTimeout(id);
});

/** Fonturile și imaginile amânate; fără ele, prima captură diferă de a doua. */
async function asteaptaResursele(page: Page, sus: boolean) {
  await page.evaluate(async (deLaInceput) => {
    for (const img of document.querySelectorAll('img')) img.loading = 'eager';
    await Promise.all([...document.images].map((img) => img.complete || new Promise((gata) => {
      img.onload = img.onerror = gata;
    })));
    await document.fonts.ready;
    // Fundalul și mesajele fixe se așază după derulare, iar trimiterea unui formular derulează singură.
    if (deLaInceput) window.scrollTo({ top: 0, behavior: 'instant' });
  }, sus);
  const fonturi = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
  expect(fonturi.length, 'Fonturile Google nu s-au încărcat, deci captura ar arăta alt text').toBeGreaterThan(0);
}
