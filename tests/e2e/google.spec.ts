import { functionHandler } from '../support/handlers';
import { http, HttpResponse } from 'msw';
import { test, expect } from '../support/playwright';
import { functionReply, rpcResponse } from '../support/responses';

test.skip(!process.env.VITE_GOOGLE_WEB_CLIENT_ID,'Build Google separat');
test.beforeEach(({network}) => {
  network.use(http.get('https://accounts.google.com/gsi/client', () => new HttpResponse(`
    window.google = {accounts:{id:{
      initialize(options){ this.options=options; },
      renderButton(container){
        const b = document.createElement('button');
        b.type='button'; b.textContent='Google';
        b.onclick=()=>this.options.callback({credential:this.options.nonce});
        container.append(b);
      }
    }}};
  `, {headers:{'Content-Type':'text/javascript'}})));
});

test('Google member, sign out and public reader', async ({page,network}) => {
  network.use(functionReply('google-signin',{token:'sample',user_id:'member'}),
    rpcResponse('google_member',{user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@gmail.com',events:[],history:[]}),
    rpcResponse('public_online_program',null));
  await page.goto('/cont');
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await expect(page.getByText('Ana!')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Deconectare'}).click();
  await expect(page.getByRole('button',{name:'Google',exact:true})).toBeVisible();
  await page.goto('/antrenamente-online');
  await expect(page.getByText('Programul nu este publicat.')).toBeVisible();
});

test('organizer explicitly links a verified address with a password', async ({page,network}) => {
  network.use(functionReply('google-signin',{ticket:'proof',email:'demo@gmail.com'}),
    rpcResponse('google_manage',{token:'linked'}));
  await page.goto('/admin');
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await expect(page.getByText('demo@gmail.com')).toBeVisible();
  await page.getByLabel('Utilizator', {exact:true}).fill('demo');
  await page.locator('input[name=parola]').fill('test');
  await page.getByRole('button',{name:'Asociază și intră'}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('runlift_admin_token'))).toBe('linked');
});

test('email verification at registration, returning password login and recovery', async ({page,network}) => {
  const actions:string[]=[];
  network.use(functionHandler('member-login',async({request})=>{
    const data=await request.json() as {action:string;otp?:string};
    actions.push(data.action);
    return HttpResponse.json(['register','recover'].includes(data.action)?{sent:true}:{token:'sample',user_id:'member'});
  }),rpcResponse('google_member',{user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@example.com',events:[],history:[]}));
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  const email=()=>page.getByLabel('Adresa de email').fill('demo@example.com');
  const password=()=>page.locator('#member-pass').fill('test-password-demo');
  await page.setViewportSize({width:375,height:812});
  await page.goto('/cont');
  await click('Creează un cont');
  await email();
  await click('Trimite codul');
  await page.getByLabel('Cod din email').fill('123456');
  await password();
  await click('Creează contul');
  await click('Deconectare');
  await email();
  await password();
  await click('Intră în cont');
  await click('Deconectare');
  await click('Ai uitat parola?');
  await email();
  await click('Trimite codul');
  await page.getByLabel('Cod din email').fill('654321');
  await password();
  await click('Salvează parola');
  await expect(page.getByText('Ana!')).toBeVisible();
  expect(actions).toEqual(['register','confirm','login','recover','reset']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
