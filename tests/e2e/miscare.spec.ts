import { test, expect, type NetworkFixture } from '../support/playwright';
import { rpcResponse } from '../support/responses';
import { publicStats } from '../support/builders/public';
import type { Locator, Page } from '@playwright/test';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';

/**
 * Mișcarea de pe landing — efectele legate de scroll, hover și reduced-motion.
 *
 * De ce există fișierul ăsta: restul suitei verifică *conținut*, iar
 * `toBeVisible()` din Playwright ignoră `opacity`. Un efect care nu pornește
 * deloc, sau un bloc rămas la `opacity: 0`, trece nedetectat prin toate
 * celelalte 100 de teste. Aici verificăm stiluri calculate, nu prezență.
 *
 * Testele de hover și de parallax au fost cândva `test.fail()` — două bug-uri
 * în care animația exista în CSS dar nu pornea niciodată în pagină. Sunt acum
 * teste de regresie normale; comentariul de deasupra fiecăruia spune ce anume
 * păzesc, ca reparația să nu fie desfăcută din greșeală.
 */

const EMPTY = publicStats();

/** Tokenii de brand, în forma în care îi raportează `getComputedStyle`. */
const SURFACE = 'rgb(255, 255, 255)'; //  --color-surface #FFFFFF
const BORDER = 'rgb(208, 211, 214)'; //   --color-border #D0D3D6

const mockStats = (network: NetworkFixture, body: unknown) =>
  network.use(rpcResponse('public_stats', body));

/** `scaleX` din matricea de transform a unui element (0 dacă n-are transform). */
const scaleX = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return -1;
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 0;
    return new DOMMatrixReadOnly(t).a;
  }, selector);

/** `translateY` din matricea de transform (0 dacă n-are transform). */
const translateY = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return NaN;
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 0;
    return new DOMMatrixReadOnly(t).f;
  }, selector);

/** `translateX` din matricea de transform (0 dacă n-are transform). */
const translateX = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return NaN;
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 0;
    return new DOMMatrixReadOnly(t).e;
  }, selector);

/** Canalele r/g/b ale unei proprietăți de culoare, ca numere. */
const rgbOf = (page: Page, selector: string, prop: 'borderTopColor' | 'backgroundColor') =>
  page.evaluate(
    ([sel, p]) => {
      const el = document.querySelector(sel as string);
      if (!el) return [-1, -1, -1];
      const raw = getComputedStyle(el)[p as 'borderTopColor'];
      return (raw.match(/\d+/g) ?? []).slice(0, 3).map(Number);
    },
    [selector, prop] as const
  );

/**
 * Așteaptă ca layoutul să se stabilizeze înainte de măsurători geometrice.
 *
 * Anton/Archivo vin de la Google Fonts cu `display=swap`: până se schimbă
 * fonturile, textul are alte metrici și tot ce e sub el sare. Fără așteptarea
 * asta, `hover()` calculează poziția cardului, fontul intră, cardul coboară
 * ~250px, iar mouse-ul aterizează pe gol — testul pică nedeterminist, doar
 * când cache-ul de fonturi e rece.
 */
const settle = async (page: Page) => {
  // `document.fonts.ready` singur nu ajunge: dacă foaia Google Fonts din
  // `index.html` n-a fost încă parsată, nu există încărcări în așteptare și promisiunea se
  // rezolvă imediat. Cerem explicit cele două familii înainte.
  await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load('400 1em Anton').catch(() => {}),
      document.fonts.load('600 1em Archivo').catch(() => {}),
    ]);
    await document.fonts.ready;
  });
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))
  );
};

/**
 * Scroll fără `scroll-behavior: smooth` — altfel citim stilurile în mijlocul
 * animației de scroll și testele devin nedeterministe.
 */
const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  }, y);
  // Două cadre: unul pentru scroll, unul pentru ca timeline-urile să se recalculeze.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))
  );
};

/**
 * Blocul din ecran e dezvăluit și ajunge la opacity 1.
 *
 * `useScrollReveal` scoate `opacity: 0` când blocul intră în ecran, apoi pornește
 * fade-up-ul. Pe o mașină încărcată browserul nu mai desenează cadre, iar
 * animația stă pe loc secunde întregi deși pagina e corectă. Așteptăm deci
 * dezvăluirea, ducem animația la capăt și verificăm unde ajunge.
 */
const seDezvaluie = async (bloc: Locator) => {
  await bloc.scrollIntoViewIfNeeded();
  await expect
    .poll(() => bloc.evaluate((el: HTMLElement) => el.style.opacity), {
      message: 'blocul din ecran a rămas ascuns',
      timeout: 3000,
    })
    .not.toBe('0');
  await bloc.evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
  await expect(bloc).toHaveCSS('opacity', '1', { timeout: 3000 });
};

test.beforeEach(async ({ page, network }) => {
  await page.addInitScript(() => {
    const base = new Date('2026-08-06T10:00:00+03:00').getTime();
    const start = performance.now();
    Date.now = () => base + (performance.now() - start);
  });
  mockStats(network, EMPTY);
});

test.describe('Mișcare — efecte legate de scroll', () => {
  test('bara de progres se umple pe măsură ce cobori pagina', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const bar = page.locator("[data-css~=\"e3-progress\"]");
    await expect(bar).toHaveCount(1);

    // În vârful paginii bara e goală.
    expect(await scaleX(page, "[data-css~=\"e3-progress\"]")).toBeLessThan(0.02);

    await scrollTo(page, 1200);
    await expect
      .poll(() => scaleX(page, "[data-css~=\"e3-progress\"]"), {
        message: 'bara de progres nu a avansat la scroll — timeline-ul de scroll nu e activ',
      })
      .toBeGreaterThan(0.05);
  });

  test('scrollul în sus pe mobil scade progresul și readuce textul din hero', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?preview=landing');
    await settle(page);

    const progress = () => scaleX(page, '[data-css~="e3-progress"]');
    const title = page.getByRole('heading', { level: 1 });
    await scrollTo(page, 1200);
    await expect(title).not.toBeInViewport();
    const progressBefore = await progress();
    expect(progressBefore).toBeGreaterThan(0.05);

    await page.mouse.move(24, 300);
    await page.mouse.wheel(0, -500);
    await expect.poll(progress).toBeLessThan(progressBefore);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);

    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect.poll(progress).toBeLessThan(0.02);
    await expect(title).toBeInViewport();
    expect(await translateY(page, '[data-css~="e3-hero-copy"]')).toBe(0);
  });

  test('titlurile de secțiune se dezvăluie complet, nu rămân tăiate', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const title = page.locator("[data-css~=\"e3-title\"]").first();

    // Aducem titlul în ecran și-l lăsăm să-și parcurgă intervalul.
    await title.scrollIntoViewIfNeeded();
    await scrollTo(page, await page.evaluate(() => window.scrollY + 400));

    // Starea finală e `inset(-30% -6%)`; ce contează e să NU fie `inset(100% ...)`,
    // care ar însemna un titlu invizibil permanent.
    const clip = await page.evaluate(
      () => getComputedStyle(document.querySelector("[data-css~=\"e3-title\"]") as Element).clipPath
    );
    expect(clip).not.toContain('100%');
  });

  test('blocurile cu data-reveal ajung la opacity 1 (nu rămân invizibile)', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const revealables = page.locator('[data-reveal]');
    // Pagina se randează după `goto`: numărate prea devreme, blocurile sunt 0.
    await expect(revealables).not.toHaveCount(0);
    const n = await revealables.count();

    // `useScrollReveal` pune opacity:0 pe ce e sub fold și o scoate la intersecție.
    // Dacă observer-ul nu se declanșează, blocul rămâne invizibil — iar
    // `toBeVisible()` NU prinde asta, fiindcă ignoră opacity.
    for (let i = 0; i < n; i++) {
      await seDezvaluie(revealables.nth(i));
    }
  });
});

test('estomparea unei cutii mate rămâne după minificare', async ({ page, network }) => {
  // Prefixul scris de mână DUPĂ proprietatea standard o ștergea din build (LightningCSS).
  network.use(rpcResponse('public_homepage', { homepage_mode: 'community' }));
  await page.goto('/');
  const galerie = page.getByRole('region', { name: 'Fotografii de la antrenamente' });
  await galerie.scrollIntoViewIfNeeded();
  await galerie.getByRole('button', { name: 'Oprește mișcarea fotografiilor' }).click();
  await galerie.getByRole('listitem').nth(1).getByRole('button').click();
  await expect(page.getByRole('dialog').getByRole('paragraph')).toHaveCSS('backdrop-filter', 'blur(18px)');
});

test.describe('Mișcare — reduced motion', () => {
  // `test.use({ reducedMotion })` nu ajunge la pagină aici (matchMedia raportează
  // false), deci emulăm explicit per pagină — API-ul de runtime funcționează.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('fără mișcare: hero-ul arată fotografia fără să încarce clipul', async ({ page }) => {
    const videoRequests: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'media') videoRequests.push(request.url());
    });
    await page.goto('/?preview=landing');
    await settle(page);
    await expect(page.locator("[data-css~=\"e3-progress\"]")).toBeHidden();
    await expect(page.locator('[data-css="hero-poster"]')).toBeVisible();
    await expect(page.locator('[data-css="e3-hero-video"]')).toHaveCount(0);
    expect(videoRequests).toEqual([]);
  });

  test('fără mișcare: titlurile nu rămân tăiate de mască', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    // Regula din PublicLayout.module.css scoate clip-path-ul cu !important.
    await expect(page.locator("[data-css~=\"e3-title\"]").first()).toHaveCSS('clip-path', 'none');
  });

  test('fără mișcare: conținutul de sub fold rămâne vizibil, nu la opacity 0', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    // `useScrollReveal` iese devreme la reduced-motion, deci nu setează opacity:0.
    const revealables = page.locator('[data-reveal]');
    const n = await revealables.count();
    for (let i = 0; i < n; i++) {
      await expect(revealables.nth(i)).toHaveCSS('opacity', '1');
    }
  });

  test('fără mișcare: contorul ajunge la valoarea finală', async ({ page, network }) => {
    mockStats(network, { count: 7, participants: [], waitlist: 0 });
    await page.goto('/?preview=landing');
    await settle(page);
    // Garda din useCountUp scurtcircuitează rAF-ul. Testul păzește faptul că
    // ramura aia livrează valoarea corectă — nu că lipsește animația (un contor
    // animat ar ajunge tot la 7). Absența mișcării o acoperă aserțiunile CSS
    // de mai sus, care chiar discriminează.
    await expect(page.getByText(`7 / ${SNAPSHOT_CONFIG.slots.total}`)).toBeVisible({
      timeout: 2000,
    });
  });

  test('Covers AE4. fără mișcare: banda de sosire și panoul exploratorului stau pe loc', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    await expect(page.locator("#inscriere [data-css~=\"e3-finish-band\"]")).toHaveCSS('animation-name', 'none');
    await expect(page.locator("#inscriere [data-css~=\"e3-finish-band\"]")).toHaveCSS('transform', 'none');
    const panou = page.getByRole('tabpanel');
    await expect(panou).toHaveCSS('animation-name', 'none');
    await expect(panou).toHaveCSS('opacity', '1');
  });

  test('fără mișcare: banda rulantă stă pe loc, dar textul rămâne', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const track = page.locator("[data-css~=\"e3-marquee-track\"]");
    // Mesajul e text, nu mișcare — banda rămâne vizibilă, doar înghețată.
    await expect(track).toBeVisible();
    await expect(track).toHaveCSS('transform', 'none');
    // Împinsul din scroll merge pe `translate`, separat de bucla de pe `transform`.
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(track).toHaveCSS('translate', 'none');
  });
});

test.describe('Mișcare — banda rulantă', () => {
  test('pista chiar se mișcă', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const track = page.locator("[data-css~=\"e3-marquee-track\"]");
    await expect(track).toBeVisible();

    const first = await translateX(page, "[data-css~=\"e3-marquee-track\"]");
    await expect
      .poll(() => translateX(page, "[data-css~=\"e3-marquee-track\"]"), {
        message: 'pista nu s-a deplasat — animația buclei nu rulează',
      })
      .not.toBe(first);
  });

  test('conținutul e duplicat, dar citit o singură dată', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    // Bucla continuă cere două copii identice; a doua e aria-hidden, altfel
    // cititoarele de ecran ar citi lista de două ori.
    await expect(page.locator("[data-css~=\"e3-marquee-group\"]")).toHaveCount(2);
    await expect(page.locator("[data-css~=\"e3-marquee-group\"][aria-hidden=\"true\"]")).toHaveCount(1);
    // Copiile trebuie să fie identice — dacă s-ar desincroniza, bucla ar sări
    // vizibil la reluare.
    const [vizibil, ascuns] = await Promise.all([
      page.locator("[data-css~=\"e3-marquee-group\"]:not([aria-hidden])").innerText(),
      page.locator("[data-css~=\"e3-marquee-group\"][aria-hidden=\"true\"]").innerText(),
    ]);
    expect(ascuns).toBe(vizibil);
  });

  test('se oprește la hover, ca textul să se poată citi', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const marquee = page.locator("[data-css~=\"e3-marquee\"]");
    await marquee.hover();
    await expect(page.locator("[data-css~=\"e3-marquee-track\"]")).toHaveCSS(
      'animation-play-state',
      /paused/
    );
  });

  // O mișcare care nu se oprește singură trebuie să poată fi oprită (WCAG 2.2.2).
  // Hover-ul nu se pune: nu există pe touch și nu se ajunge la el cu tastatura.
  test('are un buton de pauză, care chiar oprește', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const track = page.locator("[data-css~=\"e3-marquee-track\"]");
    const pauza = page.getByRole('button', { name: 'Oprește banda' });

    await pauza.click();
    await expect(track).toHaveCSS('animation-play-state', /paused/);
    await expect(pauza).toHaveCount(0);

    // Repornirea readuce mișcarea — starea e comutator, nu drum fără întoarcere.
    const pornire = page.getByRole('button', { name: 'Pornește banda' });
    await pornire.click();
    // Mouse-ul e încă deasupra benzii după click, iar hover-ul o ține pe pauză;
    // îl mutăm ca să măsurăm starea butonului, nu a cursorului.
    await page.mouse.move(0, 0);
    await expect(track).toHaveCSS('animation-play-state', /running/);
  });

  test('pauza se ajunge cu tastatura', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    await page.getByRole('button', { name: 'Oprește banda' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator("[data-css~=\"e3-marquee-track\"]")).toHaveCSS(
      'animation-play-state',
      /paused/
    );
  });
});

test.describe('Mișcare — titlul din hero', () => {
  test('cuvintele ajung la masca finală, nu rămân tăiate', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    // Aceeași capcană ca la titlurile de secțiune: o mască prost calculată
    // lasă textul retezat, iar `toBeVisible()` nu vede nimic în neregulă.
    const words = page.locator("[data-css~=\"e3-word\"]");
    await expect(words).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      await expect(words.nth(i)).toHaveCSS('clip-path', 'inset(-35% -8%)');
      await expect(words.nth(i)).toHaveCSS('opacity', '1');
    }
  });

  // KTD7: primul ecran nu așteaptă animațiile. Titlul e posibilul element LCP,
  // deci nu pornește niciodată de la opacitate zero și nici complet mascat.
  test('titlul are formă din primul cadru: fără opacitate zero, jumătate de literă vizibilă', async ({ page }) => {
    await page.goto('/?preview=landing');
    const start = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-css~=\"e3-hero-title\"], [data-css~=\"e3-word\"]")).map((el) => {
        for (const a of el.getAnimations()) {
          a.pause();
          a.currentTime = 0;
        }
        const cs = getComputedStyle(el);
        return { opacity: cs.opacity, clip: cs.clipPath };
      })
    );
    for (const { opacity, clip } of start) {
      expect(opacity).toBe('1');
      expect(clip).not.toMatch(/inset\((10[0-9]|100)%/);
    }
  });

  test('intrările din primul ecran se termină în cel mult 700 ms', async ({ page }) => {
    await page.goto('/?preview=landing');
    const capete = await page.evaluate(() =>
      document
        .querySelector("[data-css~=\"e3-hero\"]")!
        .getAnimations({ subtree: true })
        // Doar animațiile pe timpul documentului; cele legate de scroll
        // (parallaxul) n-au durată în milisecunde.
        .filter((a) => a.timeline === document.timeline)
        .map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0))
    );
    expect(capete.length).toBeGreaterThan(0);
    for (const t of capete) expect(t).toBeLessThanOrEqual(700);
  });

  test('CTA-ul din hero nu mai strălucește la nesfârșit', async ({ page }) => {
    await page.goto('/?preview=landing');
    const infinite = await page.evaluate(() =>
      document
        .querySelector("[data-css~=\"e3-hero-cta\"]")!
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length
    );
    expect(infinite).toBe(0);
  });
});

test.describe('Mișcare — exploratorul formatului', () => {
  test('săgețile schimbă fotografia și păstrează înălțimea exploratorului', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?preview=landing');
    await settle(page);
    const run = page.getByRole('tab', { name: 'RUN' });
    await run.focus();
    const sequence = page.locator('[data-css="format-sequence"]');
    const photo = sequence.locator('img');
    const height = await sequence.evaluate((el) => el.clientHeight);

    for (const [name, image] of [['LIFT', 'lift'], ['REPEAT', 'repeat']]) {
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('tabpanel', { name })).toBeVisible();
      await expect(photo).toHaveAttribute('src', `/landing/${image}.webp`);
      await expect
        .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      expect(await sequence.evaluate((el) => el.clientHeight)).toBe(height);
    }
  });

  test('bara de sub etapa aleasă se mută odată cu selecția', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const lift = page.getByRole('tab', { name: /LIFT/ });
    await lift.scrollIntoViewIfNeeded();
    await lift.click();
    const bara = (nume: string) =>
      page.evaluate((n) => {
        const tab = [...document.querySelectorAll('[role="tab"]')].find((t) =>
          t.textContent?.includes(n)
        )!;
        return getComputedStyle(tab, '::after').transform;
      }, nume);
    await expect.poll(() => bara('LIFT')).toBe('matrix(1, 0, 0, 1, 0, 0)');
    await expect.poll(() => bara('RUN')).toMatch(/^matrix\(0, 0, 0, 1/);
  });

  test('tab-ul primește un indicator de focus la tastatură', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const run = page.getByRole('tab', { name: /RUN/ });
    await run.scrollIntoViewIfNeeded();
    await run.focus();
    await page.keyboard.press('ArrowRight');
    const lift = page.getByRole('tab', { name: /LIFT/ });
    await expect(lift).toBeFocused();
    await expect(lift).toHaveCSS('outline-style', 'solid');
  });
});

test.describe('Mișcare — hover pe carduri', () => {
  test('cardul se ridică la hover', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const card = page.locator("#inscriere [data-css~=\"e3-card\"]").first();
    await card.scrollIntoViewIfNeeded();

    // Reveal-ul rulează cu `fill: 'backwards'`, deci ține cardul la
    // translateY(20px) până își termină cursa. Așteptăm să se așeze, altfel
    // măsurăm starea de intrare și testul devine nedeterminist.
    await expect.poll(() => translateY(page, "#inscriere [data-css~=\"e3-card\"]")).toBe(0);

    // Re-facem hover-ul la fiecare încercare: dacă layoutul se mai mișcă între
    // calculul poziției și mișcarea mouse-ului, cursorul aterizează pe gol și
    // un `hover()` unic ar rămâne definitiv pe lângă card.
    await expect
      .poll(
        async () => {
          await card.hover();
          return translateY(page, "#inscriere [data-css~=\"e3-card\"]");
        },
        { timeout: 10_000 }
      )
      .toBeLessThan(-2); // translateY(-4px)
  });

  // Regresie: declarațiile de bază (fundal + bordură) trebuie să rămână în
  // clasa `.e3-card`. Mutate inline pe componentă, ar bate `:hover` la
  // specificitate și conturul de cerneală ar dispărea fără ca nimic să pară stricat.
  test('cardul primește contur de cerneală la hover', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);
    const card = page.locator("#inscriere [data-css~=\"e3-card\"]").first();
    await card.scrollIntoViewIfNeeded();

    await expect(card).toHaveCSS('border-top-color', BORDER);
    await expect(card).toHaveCSS('background-color', SURFACE);

    // Aceeași grijă ca la testul de mai sus: reveal-ul mai mișcă rândul de
    // carduri, deci re-facem hover-ul la fiecare încercare.
    await expect.poll(() => translateY(page, "#inscriere [data-css~=\"e3-card\"]")).toBe(0);
    await expect
      .poll(
        async () => {
          await card.hover();
          // Nu comparăm exact cu cerneala (#14171A): tranziția cardului merge pe arc
          // (`--ease-spring`), deci culoarea o DEPĂȘEȘTE înainte să se așeze pe ea.
          const [r, g, b] = await rgbOf(page, "#inscriere [data-css~=\"e3-card\"]", 'borderTopColor');
          return Math.max(r, g, b) < 40;
        },
        { message: 'conturul nu s-a închis la culoare la hover', timeout: 10_000 }
      )
      .toBe(true);
  });
});

/**
 * `/despre-noi` are propria rădăcină (`.dn-root`) și propriul set de clase, deci
 * nu moștenește nimic din stratul de mișcare al landing-ului doar pentru că
 * trăiesc în același bundle. A rămas o dată în urmă exact așa: hero animat și
 * nimic sub el. Testele de aici păzesc că cele două pagini se mișcă la fel.
 */
test.describe('Mișcare — pagina „Despre noi"', () => {
  test('are aceleași efecte de scroll ca landing-ul', async ({ page }) => {
    await page.goto('/despre-noi');
    await settle(page);

    await expect(page.locator("[data-css~=\"e3-marquee-track\"]")).toBeVisible();
    // Titlurile de secțiune se dezvăluie prin mască, nu apar pur și simplu.
    expect(await page.locator("[data-css~=\"e3-title\"]").count()).toBeGreaterThan(0);

    // Bara de progres: `toBeVisible()` n-o vede la scroll 0, fiindcă e la
    // `scaleX(0)`. Ce contează e că se umple pe măsură ce cobori.
    await scrollTo(page, 900);
    await expect
      .poll(() => scaleX(page, "[data-css~=\"e3-progress\"]"), {
        message: 'bara de progres nu s-a umplut',
      })
      .toBeGreaterThan(0.05);
  });

  test('titlurile de secțiune nu rămân tăiate de mască', async ({ page }) => {
    await page.goto('/despre-noi');
    await settle(page);
    const titlu = page.locator("[data-css~=\"e3-title\"]").first();
    await titlu.scrollIntoViewIfNeeded();
    // Aceeași capcană ca pe landing: o mască prost calculată lasă textul
    // retezat, iar `toBeVisible()` nu vede nimic în neregulă.
    await expect(titlu).not.toHaveCSS('clip-path', 'inset(100% 0px 0px 0px)');
  });

  test('blocurile de sub fold ajung la opacity 1', async ({ page }) => {
    await page.goto('/despre-noi');
    await settle(page);
    const blocuri = page.locator('[data-reveal]');
    await expect(blocuri).not.toHaveCount(0);
    const n = await blocuri.count();
    for (let i = 0; i < n; i++) {
      await seDezvaluie(blocuri.nth(i));
    }
  });

  test('cardurile se ridică și primesc contur de cerneală la hover', async ({ page }) => {
    await page.goto('/despre-noi');
    await settle(page);
    const card = page.locator("[data-css~=\"dn-step\"]").first();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => translateY(page, "[data-css~=\"dn-step\"]")).toBe(0);
    await expect
      .poll(
        async () => {
          await card.hover();
          const [r, g, b] = await rgbOf(page, "[data-css~=\"dn-step\"]", 'borderTopColor');
          return Math.max(r, g, b) < 40;
        },
        { message: 'bordura nu a devenit de cerneală la hover', timeout: 10_000 }
      )
      .toBe(true);
  });

  test('parallaxul din hero pornește', async ({ page }) => {
    await page.goto('/despre-noi');
    await settle(page);
    // Regresie: rama trebuie să rămână pe `overflow: clip`. Pe `hidden`
    // devine container de scroll fără overflow, iar timeline-ul nu avansează.
    expect(await translateY(page, '[data-css~="dn-hero-video"]')).toBe(0);
    await scrollTo(page, 900);
    await expect
      .poll(() => translateY(page, '[data-css~="dn-hero-video"]'), {
        message: 'filmul nu s-a mișcat — timeline-ul de view nu e activ',
      })
      .toBeGreaterThan(5);
  });
});

test.describe('Mișcare — parallax în hero', () => {
  // Regresie: secțiunea hero trebuie să rămână pe `overflow: clip`. Pe
  // `overflow: hidden` devenea ea însăși container de scroll — unul fără
  // overflow scrollabil — iar `view(block)` se lega de ea, deci progresul nu
  // avansa niciodată și parallaxul era mort fără ca nimic să pară stricat.
  test('doar imaginea din hero se deplasează la scroll', async ({ page }) => {
    await page.goto('/?preview=landing');
    await settle(page);

    const footage = '[data-css="hero-footage"]';
    expect(await translateY(page, footage)).toBe(0);
    const top = await page.locator(footage).evaluate((el) => el.getBoundingClientRect().top);
    await scrollTo(page, top + 300);

    await expect
      .poll(() => translateY(page, footage), {
        message: 'hero-ul nu s-a mișcat — timeline-ul de view nu e activ',
      })
      .toBeLessThan(-2);
    expect(await translateY(page, '[data-css~="e3-hero-copy"]')).toBe(0);
  });
});

test('clipul se oprește din tastatură și păstrează pauza după scroll', async ({ page }) => {
  await page.goto('/?preview=landing');
  const video = page.locator('[data-css="e3-hero-video"]');
  const pause = page.getByRole('button', { name: 'Pauză videoclip' });
  await expect(pause).toBeVisible();
  await pause.focus();
  await page.keyboard.press('Enter');
  const resume = page.getByRole('button', { name: 'Redă videoclipul' });
  await expect(resume).toBeFocused();
  await expect(video).toHaveJSProperty('paused', true);

  await scrollTo(page, 1200);
  await scrollTo(page, 0);
  await expect(video).toHaveJSProperty('paused', true);
  await resume.click();
  await expect(video).toHaveJSProperty('paused', false);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(video).toHaveCount(0);
  await expect(page.locator('[data-css="hero-poster"]')).toBeVisible();
});
