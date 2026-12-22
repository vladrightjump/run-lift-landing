import { http, HttpResponse } from 'msw';
import { SUPABASE } from '../../src/shared/lib/backend';
import { rpcHandler } from '../support/handlers';
import { member, session } from '../support/builders/member';
import { expect, test } from '../support/playwright';

test('cont nou, cerere, revenire și deconectare',async ({page,network})=>{
  let profile = {...member,first_name:'',last_name:''};
  network.use(
    http.post(SUPABASE.url+'/auth/v1/verify',()=>HttpResponse.json(session)),
    http.post(SUPABASE.url+'/auth/v1/logout',()=>new HttpResponse(null,{status:204})),
    rpcHandler('member_portal',async ({request})=>{
      if (request.headers.get('Authorization') !== 'Bearer '+session.access_token) return new HttpResponse(null,{status:401});
      const {p_action,p_data} = await request.json() as {p_action:string;p_data:object};
      if(p_action==='apply') profile={...profile,...p_data,group_status:'pending'};
      return HttpResponse.json(profile);
    }),
  );
  await page.setViewportSize({width:375,height:812});
  await page.goto('/cont?grup=1');
  await page.getByLabel('Adresa de email').fill(session.user.email);
  await page.getByRole('button',{name:'Trimite codul'}).click();
  await page.getByLabel('Cod din email').fill('123456');
  await page.getByRole('button',{name:'Confirmă codul'}).click();
  await page.getByLabel('Prenume',{exact:true}).fill('Ana');
  await page.getByLabel('Nume',{exact:true}).fill('Popescu');
  await page.getByRole('button',{name:/Salvează și solicită/}).click();
  await expect(page.getByText('Cererea a fost trimisă organizatorilor.')).toBeVisible();
  await page.goto('/antrenamente-online');
  await expect(page.getByRole('button',{name:'Solicită acces online'})).toBeVisible();
  await page.goto('/cont');
  await expect(page.getByRole('heading',{name:'Ana Popescu'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Cererea ta e la organizatori'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('tab',{name:'Cont'}).click();
  await page.getByRole('button',{name:'Deconectare'}).click();
  await expect(page.getByLabel('Adresa de email')).toBeVisible();
  await expect(page.getByText(/Organizatorii verifică cererea ta\./)).toHaveCount(0);
});

test('organizatorul activează online separat de grup',async ({page,network})=>{
  let row = {...member,group_status:'pending'};
  network.use(rpcHandler('admin_accounts',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if (p_action==='enable') row={...row,online:true};
    if (p_action==='approve') row={...row,group_status:'approved'};
    if (p_action==='disable') row={...row,online:false};
    return HttpResponse.json([{...row,completed:0}]);
  }));
  await page.addInitScript(()=>localStorage.setItem('runlift_admin_token','token-e2e'));
  await page.goto('/admin#conturi');
  for(const label of ['Online','Aprobă accesul în grup','Online']){
    await page.getByRole('button',{name:label,exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Confirmă'}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await expect(page.getByText('Evenimente · În grup · Fără online')).toBeVisible();
});
