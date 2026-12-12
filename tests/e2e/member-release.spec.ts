import { test, expect } from '../support/playwright';
import { rpcResponse } from '../support/responses';

test('fără activare site-ul păstrează programul public și înscrierea fără cont', async ({page,network})=>{
  test.skip(process.env.VITE_MEMBER_ACCOUNTS === 'true', 'Verifică build-ul implicit, înainte de migrare.');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.addInitScript(() => {
    const fixed = new Date('2026-08-06T10:00:00+03:00').getTime();
    Date.now = () => fixed;
  });
  network.use(rpcResponse('public_online_program', null));
  await page.goto('/antrenamente-online');
  await expect(page.getByText('Programul nu este publicat.')).toBeVisible();
  await page.goto('/inscriere');
  await expect(page.getByPlaceholder('Popescu')).toBeVisible();
  await expect(page.locator('[name=account]')).toHaveCount(0);
  await page.goto('/cont');
  await expect.poll(()=>new URL(page.url()).pathname).toBe('/');
  await expect(page.locator('a[href^="/cont"]')).toHaveCount(0);
  await page.addInitScript(()=>localStorage.setItem('runlift_admin_token','token-e2e'));
  await page.goto('/admin#conturi');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByText('Conturi',{exact:true})).toHaveCount(0);
  expect(requests.filter(url=>/auth\/v1|member_portal|admin_accounts/.test(url))).toEqual([]);
});
