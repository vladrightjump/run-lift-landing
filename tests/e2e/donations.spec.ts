import { test, expect } from '../support/playwright';
import { installAdminResponses } from '../support/admin';
import type { Change, Register } from '../../bot/src/lib/donations';

test('donații · marchează data, verifică destinatarii și programează în privat', async ({ page, network }) => {
  const data: Register = {
    month:'2027-01-01', today:'2027-01-05', firstSchedule:'2027-01-06', revision:1, message:'Salut, mulțumim!', newCount:0,
    members:['Ana', 'Dan', 'Ion'].map((name,i) => ({
      id:String(1001+i), name, dm:i!==2, date:null, excluded:false, delivery:null, due:null,
    })),
  };
  const saved: Change[] = [];
  installAdminResponses(network, {
    admin_sala_donations: ({ p_change }: {p_change: Change}) => {
      if (p_change.action) {
        saved.push(p_change);
        if (p_change.action === 'member') data.members[0].date = p_change.date;
        data.revision++;
      }
      return data;
    },
  });
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token','token-e2e'));
  await page.goto('/admin#grup-donatii');
  await page.getByRole('button',{name:'Editează',exact:true}).first().click();
  await page.getByRole('combobox',{name:'Stare'}).selectOption('paid');
  await page.getByLabel('Data donației').fill('2027-01-03');
  await page.getByRole('button',{name:'Confirmă',exact:true}).click();
  await expect(page.getByText(/Donat 03.01.2027/)).toBeVisible();
  await page.getByRole('button',{name:'Verifică destinatarii (1)'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Dan · 1002')).toBeVisible();
  await expect(dialog.getByText(/Ana|Ion/)).toHaveCount(0);
  await dialog.getByRole('combobox',{name:'Trimitere'}).selectOption('later');
  await dialog.getByLabel('Data trimiterii').fill('2027-01-18');
  expect(saved).toHaveLength(1);
  await dialog.getByRole('button',{name:'Programează'}).click();
  await expect(dialog).toHaveCount(0);
  expect(saved).toEqual([
    {action:'member',revision:1,id:'1001',date:'2027-01-03',excluded:false},
    {action:'remind',revision:2,ids:['1002'],date:'2027-01-18'},
  ]);
});
