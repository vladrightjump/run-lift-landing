import type { OnlineProgram, OnlineProgramDay } from '../../src/shared/content/onlineProgram';
import { session, member } from '../support/builders/member';
import { installAdminResponses } from '../support/admin';
import { test, expect } from '../support/playwright';

const rest: OnlineProgramDay = { status: 'rest', title: '', blocks: [] };
const program: OnlineProgram = {
  version: 1, title: 'Program HYROX', source: 'Sursă de test', sourceStart: '2026-09-07',
  weeks: Array.from({ length: 12 }, (_, index) => ({
    title: '',
    days: [{
      status: 'training', title: 'Sesiunea ' + (index + 1), blocks: [
        { title: 'DELOAD WEEK', text: 'DELOAD WEEK', videos: [] },
        {
          title: 'B.Walking Lunge',
          text: '2-4 TOTAL SETS, Athletes choice:\nB.Walking Lunge\n4 sets of 15 reps\nRest as needed\n15 steps per leg\nChoose a load you can carry for all sets.',
          videos: ['example1234', 'example5678'],
        },
        {
          title: 'Strength circuit',
          text: 'Two Total Sets:\nMax Dumbbell Curl\nRest 30 seconds\nMax Ring Rows\nRest 2min between sets',
          videos: [],
        },
      ],
    }, rest, rest, rest, rest, rest, rest],
  })),
};

test('cititorul mobil alege data și săptămâna și structurează exercițiile', async ({ page, network }) => {
  installAdminResponses(network, {
    member_portal: ({p_action}: {p_action:string}) => p_action === 'program'
      ? {...member,online:true,program,program_key:'program'} : {saved:true},
  });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.addInitScript(value => localStorage.setItem('runlift-member',JSON.stringify(value)),session);
  await page.goto('/antrenamente-online');

  const start = page.getByRole('button', { name: /Prima zi a programului/ });
  await expect(start).toContainText('7 septembrie 2026');
  await expect(page.getByText('Sursă de test', { exact: true })).toHaveCount(0);
  await start.click();
  const calendar = page.getByRole('dialog', { name: 'Alege data de start' });
  await expect(calendar.getByRole('button', { name: '7 septembrie 2026', exact: true })).toBeFocused();
  await calendar.getByRole('button', { name: 'Luna următoare' }).click();
  await calendar.getByRole('button', { name: '1 octombrie 2026', exact: true }).click();
  await expect(start).toContainText('1 octombrie 2026');
  await expect(start).toBeFocused();

  const week = page.getByRole('button', { name: /^Săptămâna.*din 12/ });
  await week.click();
  const choices = page.getByRole('dialog', { name: 'Alege săptămâna' });
  await expect(choices).toBeVisible();
  await choices.getByRole('button', { name: 'Săptămâna 2', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sesiunea 2', exact: true })).toBeVisible();
  await expect(week).toBeFocused();
  const exercise = page.getByRole('article', { name: 'B. Walking Lunge', exact: true });
  await expect(exercise.getByRole('listitem').getByText('4 × 15 reps')).toBeVisible();
  await expect(exercise.getByText('As needed')).toBeVisible();
  await expect(exercise.getByText('B.Walking Lunge', { exact: true })).toHaveCount(0);
  const note = exercise.getByText('Choose a load you can carry for all sets.');
  await expect(note).toBeHidden();
  await exercise.getByText('Coach notes', { exact: true }).press('Enter');
  await expect(note).toBeVisible();
  const title = exercise.getByRole('button', { name: 'B. Walking Lunge', exact: true });
  const videos = exercise.getByRole('button', { name: 'Video pentru B. Walking Lunge, 2 clipuri' });
  await title.click();
  await expect(exercise.getByText('4 × 15 reps')).toBeHidden();
  await videos.click();
  const videoDialog = page.getByRole('dialog', { name: 'Videouri demonstrative' });
  await expect(videoDialog.getByRole('link', { name: 'Video 1' }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=example1234');
  await expect(videoDialog.getByRole('link', { name: 'Video 2' }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=example5678');
  await page.keyboard.press('Escape');
  await expect(videos).toBeFocused();
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  const circuit = page.getByRole('article', { name: 'Strength circuit', exact: true });
  const setRest = circuit.getByRole('listitem').filter({ hasText: 'Rest between sets' });
  await expect(setRest.getByText('2 min', { exact: true })).toBeVisible();
  await expect(circuit.getByRole('listitem').filter({ hasText: '30 seconds' })).toBeVisible();
  await expect(page.getByText('DELOAD WEEK')).toBeVisible();
  await expect(page.locator('details').filter({ hasText: 'DELOAD WEEK' })).toHaveCount(0);
});

test('în previzualizare, Escape închide doar selectorul activ', async ({ page, network }) => {
  installAdminResponses(network, {
    admin_read_online_program: { revision: 1, draft: program, published: null, published_at: null },
  });
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin#pagini');
  await page.getByRole('combobox', { name: 'Pagină', exact: true }).selectOption('online');
  await page.getByRole('button', { name: 'Program HYROX', exact: true }).click();
  await page.getByRole('button', { name: 'Previzualizează programul' }).click();
  const preview = page.getByRole('dialog', { name: 'Previzualizare program' });
  const videos = preview.getByRole('button', { name: /Video pentru B\. Walking Lunge/ });
  await videos.click();
  const videoDialog = page.getByRole('dialog', { name: 'Videouri demonstrative' });
  await expect(videoDialog.getByRole('link', { name: 'Video 1' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(videoDialog).toBeHidden();
  await expect(preview).toBeVisible();
  await expect(videos).toBeFocused();

  const week = preview.getByRole('button', { name: /^Săptămâna.*din 12/ });
  await week.click();
  const choices = page.getByRole('dialog', { name: 'Alege săptămâna' });
  await expect(choices.getByRole('button', { name: 'Săptămâna 1', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(choices.getByRole('button', { name: 'Săptămâna 3', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();
  await expect(preview).toBeVisible();
  await expect(week).toBeFocused();

  await week.click();
  const previewBox = await preview.boundingBox();
  if (!previewBox) throw new Error('Previzualizarea nu este vizibilă.');
  await page.mouse.click(previewBox.x + previewBox.width - 18, previewBox.y + 25);
  await expect(choices).toBeHidden();
  await expect(preview).toBeVisible();

  const start = preview.getByRole('button', { name: /Prima zi a programului/ });
  await start.click();
  const calendar = page.getByRole('dialog', { name: 'Alege data de start' });
  const manual = calendar.getByText('Introdu data manual', { exact: true });
  await manual.focus();
  await page.keyboard.press('Tab');
  await expect(calendar.getByRole('button', { name: 'Luna anterioară' })).toBeFocused();
  await manual.click();
  const date = calendar.getByLabel('Data de start', { exact: true });
  await date.fill('2026-10-05');
  await date.press('Enter');
  await expect(calendar).toBeHidden();
  await expect(start).toContainText('5 octombrie 2026');
  await expect(start).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('runlift-online-program:start'))).toBeNull();
});

test('salvează progresul în cont și îl recitește după reîncărcare', async ({page, network}) => {
  let history:object[]=[];
  installAdminResponses(network,{member_portal:({p_action,p_data}:{p_action:string;p_data:object})=>{
    if(p_action==='log') {
      history=[{...p_data,title:'Sesiunea 1',logged_at:new Date().toISOString()}];
      return {saved:true};
    }
    return {...member,online:true,program,program_key:'program',history};
  }});
  await page.addInitScript(value=>localStorage.setItem('runlift-member',JSON.stringify(value)),session);
  await page.goto('/antrenamente-online');
  const firstWeek = async () => {
    await page.getByRole('button',{name:/^Săptămâna.*din 12/}).click();
    await page.getByRole('button',{name:'Săptămâna 1',exact:true}).click();
  };
  await firstWeek();
  await page.getByLabel('Am terminat antrenamentul').check();
  await page.getByLabel('Rezultat sau observații').fill('10 km');
  await page.getByRole('button',{name:'Salvează jurnalul'}).click();
  await expect(page.getByText('Jurnal salvat în cont.')).toBeVisible();
  await page.reload();
  await firstWeek();
  await expect(page.getByLabel('Rezultat sau observații')).toHaveValue('10 km');
  await expect(page.getByText('1 din 12 antrenamente finalizate')).toBeVisible();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('10 km');
});
