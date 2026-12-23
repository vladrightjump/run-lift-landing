import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * Capturile de ecran, pornite doar de `npm run capturi` (vezi `scripts/capturi.ts`).
 * Nu fac parte din `npm run test:e2e` și nu rulează în CI: fonturile și
 * antialiasing-ul diferă între mașini, deci baza se face mereu pe aceeași mașină.
 */
const radacina = resolve(import.meta.dirname, '../..');
const dist = process.env.CAPTURI_DIST;
if (!dist) throw new Error('Capturile se pornesc cu `npm run capturi`.');

// Testele citesc registrul adminului în Node, unde doar variabila asta arată ecranul „Conturi".
process.env.VITE_MEMBER_ACCOUNTS = 'true';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  outputDir: resolve(radacina, '.capturi/rezultate'),
  snapshotPathTemplate: resolve(radacina, '.capturi/baza/{arg}{ext}'),
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: resolve(radacina, '.capturi/raport'), open: 'never' }]],
  // Niciun pixel diferit. `threshold` trece doar peste rotunjirea de o treaptă din 255 pe care
  // Chromium o face altfel de la o rulare la alta sub fundalul estompat al dialogurilor.
  expect: { timeout: 15_000, toHaveScreenshot: { threshold: 0.01, maxDiffPixels: 0, animations: 'disabled', caret: 'hide' } },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5173',
    contextOptions: { reducedMotion: 'reduce' },
    timezoneId: 'Europe/Chisinau',
    locale: 'ro-RO',
  },
  webServer: {
    command: `npx vite preview --port 5173 --strictPort --outDir "${dist}"`,
    cwd: radacina,
    url: 'http://localhost:5173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
