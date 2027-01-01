import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { http, HttpResponse } from 'msw';
import { SUPABASE } from '../../src/shared/lib/backend';
import { rpcHandler } from '../support/handlers';
import { antrenamenteRegulate, member, panou, session } from '../support/builders/member';
import { expect, test, type NetworkFixture } from '../support/playwright';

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

/** Contul unui om cu peste 10 antrenamente, în ianuarie, cu imaginea rezumatului deschisă. */
const deschideImaginea = async (page:Page,network:NetworkFixture)=>{
  network.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    return HttpResponse.json(p_action.startsWith('dash')
      ? panou({linked:true,trainings:antrenamenteRegulate}) : {...member,group_status:'approved',schedule_access:true});
  }));
  await page.clock.setFixedTime('2027-01-10T09:00:00Z');
  await page.addInitScript((sesiune)=>localStorage.setItem('runlift-member',JSON.stringify(sesiune)),{...session,expires_at:Date.parse('2027-01-11T09:00:00Z')/1000});
  await page.setViewportSize({width:375,height:667});
  await page.goto('/cont');
  await page.getByRole('region',{name:'Iulie–decembrie 2026'}).getByRole('button',{name:'Fă o imagine'}).click();
  const imagine = page.getByRole('dialog').getByRole('img');
  await expect.poll(()=>imagine.evaluate((img:HTMLImageElement)=>[img.naturalWidth,img.naturalHeight])).toEqual([1080,1920]);
};

test('imaginea rezumatului e un PNG vertical și pleacă din telefon la apăsare',async ({page,network})=>{
  await page.addInitScript(()=>{
    const trimise: File[] = [];
    Object.assign(window,{trimise});
    Object.defineProperties(Navigator.prototype,{
      canShare:{configurable:true,value:()=>true},
      share:{configurable:true,value:async ({files}:ShareData)=>{ trimise.push(...files!); }},
    });
  });
  await deschideImaginea(page,network);
  const trimise = ()=>page.evaluate(async ()=>Promise.all((window as unknown as {trimise:File[]}).trimise.map(async (f)=>{
    const {width,height} = await createImageBitmap(f);
    return {semnatura:[...new Uint8Array(await f.slice(1,4).arrayBuffer())],width,height};
  })));
  expect(await trimise()).toEqual([]);
  for(const name of ['Trimite','Închide']) await expect(page.getByRole('button',{name})).toBeInViewport({ratio:1});
  await page.getByRole('button',{name:'Trimite'}).click();
  expect(await trimise()).toEqual([{semnatura:[...Buffer.from('PNG')],width:1080,height:1920}]);
});

test('politica de securitate din producție lasă imaginea rezumatului',async ({page,network})=>{
  test.skip(!process.env.E2E_PREVIEW,'Serverul de dezvoltare pune scripturi în pagină, pe care politica le oprește');
  const {headers} = JSON.parse(readFileSync(resolve(import.meta.dirname,'../../vercel.json'),'utf8')) as {headers:{headers:{key:string;value:string}[]}[]};
  // Serverul local nu trimite antetul, iar pe http cererile n-au cum să treacă pe https.
  const politica = headers.flatMap((h)=>h.headers).find((h)=>h.key==='Content-Security-Policy')!.value.replace('; upgrade-insecure-requests','');
  await page.route('**/cont',async (ruta)=>{
    const raspuns = await ruta.fetch();
    await ruta.fulfill({response:raspuns,headers:{...raspuns.headers(),'content-security-policy':politica}});
  });
  await page.addInitScript(()=>{
    const incalcari: string[] = [];
    Object.assign(window,{incalcari});
    document.addEventListener('securitypolicyviolation',(e)=>incalcari.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const pagina = page.waitForResponse('**/cont');
  await deschideImaginea(page,network);
  expect((await pagina).headers()['content-security-policy']).toBe(politica);
  expect(politica).not.toContain('upgrade-insecure-requests');
  expect(await page.evaluate(()=>(window as unknown as {incalcari:string[]}).incalcari)).toEqual([]);
});
