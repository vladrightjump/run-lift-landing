import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { functionHandler, rpcHandler } from '../support/handlers';
import { http, HttpResponse } from 'msw';
import { test, expect } from '../support/playwright';
import { antrenament, obiectiv, panou } from '../support/builders/member';
import { publicStats } from '../support/builders/public';
import { functionReply, rpcResponse, submitFormResponse } from '../support/responses';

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

test('Google member, sign out and private online program', async ({page,network}) => {
  network.use(functionReply('google-signin',{token:'sample',user_id:'member'}),
    rpcResponse('google_member',{user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@gmail.com',events:[],history:[],online:false}));
  await page.goto('/cont');
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await expect(page.getByRole('heading',{name:/^Ana/})).toBeVisible();
  await page.reload();
  await page.getByRole('tab',{name:'Cont'}).click();
  await page.getByRole('button',{name:'Deconectare'}).click();
  await expect(page.getByRole('button',{name:'Google',exact:true})).toBeVisible();
  await page.goto('/antrenamente-online');
  await expect(page.getByRole('heading',{name:'Intră în cont'})).toBeVisible();
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await expect(page.getByRole('button',{name:'Solicită acces online'})).toBeVisible();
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

test('an organizer sets a forgotten password after confirming with Google on a phone', async ({page,network}) => {
  let sent: unknown;
  network.use(functionReply('google-signin',{token:'proaspat'}),
    rpcHandler('admin_set_password',async({request})=>{ sent=await request.json(); return HttpResponse.json({saved:true,username:'demo'}); }));
  await page.setViewportSize({width:375,height:812});
  await page.goto('/admin');
  await page.getByRole('button',{name:'Ai uitat parola?'}).click();
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await page.getByLabel('Parola nouă',{exact:true}).fill('parola-de-test');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button',{name:'Salvează parola și intră'}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('runlift_admin_token'))).toBe('proaspat');
  expect(sent).toEqual({p_token:'proaspat',p_password:'parola-de-test'});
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
  await page.getByRole('tab',{name:'Cont'}).click();
  await click('Deconectare');
  await email();
  await password();
  await click('Intră în cont');
  await page.getByRole('tab',{name:'Cont'}).click();
  await click('Deconectare');
  await click('Ai uitat parola?');
  await email();
  await click('Trimite codul');
  await page.getByLabel('Cod din email').fill('654321');
  await password();
  await click('Salvează parola');
  await expect(page.getByRole('heading',{name:/^Ana/})).toBeVisible();
  expect(actions).toEqual(['register','confirm','login','recover','reset']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a new profile sees what it can unlock, then only the released event',async ({page,network})=>{
  const profile = {user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@example.com',
    group_status:'none',schedule:[],history:[],online:false,events:[],events_access:true,online_request:'none'};
  network.use(functionReply('google-signin',{token:'sample',user_id:'member'}),
    rpcResponse('google_member',profile));
  await page.goto('/cont');
  await page.getByRole('button',{name:'Google',exact:true}).click();
  await expect(page.getByRole('button',{name:'Solicită acces în grup'})).toBeVisible();
  await page.getByRole('tab',{name:'Cont'}).click();
  await expect(page.getByRole('button',{name:'Solicită acces online'})).toBeVisible();
  await page.getByRole('tab',{name:'Acum'}).click();
  await expect(page.getByRole('heading',{name:'Evenimente'})).toHaveCount(0);
  await expect(page.locator('a[href="/inscriere"]')).toHaveCount(0);
  await expect(page.locator('a[href="/antrenamente-online"]')).toHaveCount(0);
  network.use(rpcResponse('google_member',{...profile,event_visible:true,registration_open:true}));
  await page.reload();
  await expect(page.getByRole('link',{name:/Înscrie-te/})).toBeVisible();
  network.use(rpcResponse('google_member',{...profile,event_visible:false,events_access:false,registration_open:false}));
  await page.reload();
  await expect(page.getByRole('heading',{name:'Rezervă primul antrenament'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Evenimente'})).toHaveCount(0);
  await page.getByRole('tab',{name:'Grup'}).click();
  await expect(page.getByRole('heading',{name:'Grupul din parc'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Evenimente'})).toHaveCount(0);
});

test('un membru confirmă de pe telefon fără să deruleze și rămâne pe tabul ales',async ({page,network})=>{
  let mine: 'yes' | null = null;
  network.use(functionReply('google-signin',{token:'sample',user_id:'member'}),
    rpcHandler('google_member',async ({request})=>{
      const {p_action} = await request.json() as {p_action:string};
      if (p_action==='dash_answer') mine='yes';
      return HttpResponse.json(p_action==='read'
        ? {user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@example.com',group_status:'approved',schedule_access:true,events:[],history:[],online:false}
        : panou({user_id:'member',linked:true,trainings:[{date:'2026-07-21',came:true}],upcoming:[antrenament(2,{mine,coming:['Maria','Ion']}),antrenament(4)]}));
    }));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/cont');
  await page.getByRole('button',{name:'Google',exact:true}).click();
  const vin = page.getByRole('button',{name:'Vin',exact:true});
  await expect(vin).toBeInViewport({ratio:1});
  await vin.click();
  await expect(page.getByText('Te-ai înscris. Ne vedem acolo!')).toBeVisible();
  for (const name of ['Grup','Cont','Progres']) {
    await page.getByRole('tab',{name}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await page.reload();
  await expect(page.getByRole('tab',{name:'Progres'})).toHaveAttribute('aria-selected','true');
});

test('linkul din Telegram intră în cont pe telefon și nu rămâne în adresă',async ({page,network})=>{
  const code = 'a'.repeat(32);
  const cereri:object[] = [];
  network.use(rpcHandler('member_entry',async ({request})=>{
    const args = await request.json() as {p_confirm:boolean};
    cereri.push(args);
    return HttpResponse.json(args.p_confirm ? {status:'open',token:'sample',user_id:'member'} : {status:'confirm',name:'Ana Test'});
  }),rpcHandler('google_member',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    return HttpResponse.json(p_action==='read'
      ? {user_id:'member',first_name:'Ana',last_name:'Test',email:null,group_status:'approved',schedule_access:true,events:[],history:[],online:false}
      : panou({user_id:'member',linked:true,telegram_name:'Ana Test',upcoming:[antrenament(2)]}));
  }));
  await page.setViewportSize({width:375,height:812});
  await page.goto('/cont#intra='+code);
  await expect(page.getByRole('heading',{name:'Ești Ana Test?'})).toBeVisible();
  expect(page.url()).not.toContain(code);
  const da = page.getByRole('button',{name:'Da, intră în cont'});
  await expect(da).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await da.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button',{name:'Vin',exact:true})).toBeVisible();
  expect(cereri).toEqual([{p_code:code,p_confirm:false},{p_code:code,p_confirm:true}]);
  await page.getByRole('tab',{name:'Cont'}).click();
  await page.getByRole('button',{name:'adaugă întâi un email'}).click();
  await expect(page.getByRole('region',{name:'Adaugă un email'})).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('linkul de eveniment din Telegram duce la formularul completat, apoi la profil',async ({page,network})=>{
  const trimise:{mode:string;session:string;data:{email:string}}[] = [];
  let inscris = false;
  network.use(
    rpcHandler('member_entry',async ({request})=>HttpResponse.json((await request.json() as {p_confirm:boolean}).p_confirm
      ? {status:'open',token:'sample',user_id:'member'} : {status:'confirm',name:'Ana Test'})),
    rpcHandler('google_member',async ({request})=>{
      const {p_action} = await request.json() as {p_action:string};
      return HttpResponse.json(p_action==='read'
        ? {user_id:'member',first_name:'Ana',last_name:'Test',email:null,goal:'',group_status:'approved',schedule_access:true,
          event_visible:true,events:inscris ? [{edition:5,status:'registered',current:true}] : [],history:[],online:false}
        : panou({user_id:'member',linked:true,telegram_name:'Ana Test',upcoming:[antrenament(2)],trainings:[{date:'2026-07-21',came:true}],goals:[
          obiectiv('a','Primii 5 km fără pauză',{reply:'Începe cu 3 km ușor, de două ori pe săptămână. Marți alergăm împreună.',reply_by:'Vlad',reply_to:'Primii 5 km fără pauză',replied_at:new Date().toISOString()}),
          obiectiv('b','10 tracțiuni la rând, fără elastic, până la vară')]}));
    }),
    functionHandler('submit-form',async ({request})=>{
      trimise.push(await request.json() as typeof trimise[number]);
      inscris = true;
      return HttpResponse.json({ok:true,id:'x',linked:true});
    }),
  );
  await page.setViewportSize({width:375,height:812});
  network.use(rpcResponse('public_stats',publicStats({count:0,waitlist:0})));
  await page.clock.setFixedTime(new Date(Date.parse(`${SNAPSHOT_CONFIG.start}${SNAPSHOT_CONFIG.tz}`)-3*86_400_000));
  await page.goto('/cont?eveniment#intra='+'e'.repeat(32));
  await page.getByRole('button',{name:'Da, mergi la înscriere'}).click();
  await page.waitForURL('**/inscriere');
  await expect(page.locator('input[name=prenume]')).toHaveValue('Ana');
  await expect(page.locator('input[name=nume]')).toHaveValue('Test');
  await page.locator('input[name=telefon]').fill('069123456');
  await page.locator('input[name=email]').fill('ana@example.com');
  await page.getByLabel('Data nașterii, în format zi punct lună punct an').fill('15.05.1994');
  await page.locator('input[name=acord]').check();
  await page.getByRole('button',{name:/Trimite înscrierea/}).click();
  await page.getByRole('link',{name:/Vezi contul/}).click();
  await expect(page.getByText('Înscris',{exact:true}).first()).toBeVisible();
  expect(trimise).toMatchObject([{mode:'registration',session:'sample',data:{email:'ana@example.com'}}]);
  await expect(page.getByText('Primii 5 km fără pauză').first()).toBeVisible();
  await expect(page.getByText(/Începe cu 3 km ușor/)).toBeVisible();
  await expect(page.getByRole('button',{name:/^Schimbă: /})).toHaveCount(2);
  await page.getByRole('button',{name:'Dă feedback'}).click();
  await expect(page.getByLabel('Forță')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('emailul adăugat unește conturile doar după acord, pe telefon',async ({page,network})=>{
  const actiuni:string[] = [];
  network.use(functionHandler('member-login',async ({request})=>{
    const {action} = await request.json() as {action:string};
    actiuni.push(action);
    return HttpResponse.json(action==='attach' ? {sent:true} : action==='attach_confirm' ? {status:'exists'}
      : {status:'combined',token:'unit',user_id:'unit'});
  }),rpcHandler('google_member',async ({request})=>{
    const {p_action,p_token} = await request.json() as {p_action:string;p_token:string};
    return HttpResponse.json(p_action==='read'
      ? {user_id:p_token,first_name:p_token==='unit'?'Anca':'Ana',last_name:'Test',email:p_token==='unit'?'demo@example.com':null,group_status:'approved',schedule_access:true,events:[],history:[],online:false}
      : panou({user_id:p_token,linked:true,telegram_name:'Ana Test'}));
  }));
  await page.addInitScript(()=>{ if (!localStorage.getItem('runlift-google-member')) localStorage.setItem('runlift-google-member','{"token":"tg","user_id":"tg"}'); });
  await page.setViewportSize({width:375,height:812});
  await page.goto('/cont#cont');
  await page.getByLabel('Adresa de email').fill('demo@example.com');
  await page.getByRole('button',{name:'Trimite codul'}).click();
  await page.getByLabel('Cod din email').fill('123456');
  await page.getByRole('button',{name:'Confirmă emailul'}).click();
  await expect(page.getByText(/Unirea nu poate fi anulată/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(actiuni).toEqual(['attach','attach_confirm']);
  await page.getByRole('button',{name:'Unește conturile'}).click();
  await expect(page.getByRole('heading',{name:/^Anca/})).toBeVisible();
  await expect(page.getByText('demo@example.com')).toBeVisible();
});

test('owners toggle events, group, online and administrator access on mobile',async ({page,network})=>{
  let admin = false;
  const row = {user_id:'member',email:'demo@example.com',first_name:'Ana',last_name:'Test',group_status:'none',
    has_password:true,can_delegate:true,online:false,schedule_access:false,events_access:true,online_request:'none',completed:0,events:[]};
  network.use(rpcHandler('admin_accounts',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if (p_action==='approve') { row.group_status='approved'; row.schedule_access=true; }
    if (p_action==='disable_events') row.events_access=false;
    if (p_action==='enable') row.online=true;
    return HttpResponse.json([{...row,is_admin:admin}]);
  }),rpcHandler('admin_organizer',async ({request})=>{
    const args = await request.json() as {p_action:string;p_password:string;p_email:string;p_user:string};
    if (args.p_action==='owners') return HttpResponse.json([{username:'operator',self:true,google:true},{username:'second',self:false,google:false}]);
    if (args.p_action==='invites') return HttpResponse.json([]);
    if (args.p_password!=='test-only' || args.p_email!==row.email || args.p_user!==row.user_id) return HttpResponse.json({error:'password'});
    admin=args.p_action==='grant_admin';
    return HttpResponse.json({saved:true});
  }));
  await page.setViewportSize({width:375,height:812});
  await page.addInitScript(()=>localStorage.setItem('runlift_admin_token','token-e2e'));
  await page.goto('/admin#conturi');
  await expect(page.getByText('second · Parolă')).toBeVisible();
  const account = page.getByRole('article');
  for(const label of ['Grup','Evenimente','Online','Administrator','Administrator']) {
    await account.getByRole('button',{name:label,exact:true}).click();
    const modal = page.getByRole('dialog');
    if(label==='Administrator') await modal.getByLabel('Parola ta de organizator').fill('test-only');
    await modal.getByRole('button',{name:'Confirmă'}).click();
    await expect(modal).toHaveCount(0);
  }
  await expect(account.getByRole('button',{name:'Grup',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(account.getByRole('button',{name:'Evenimente',exact:true})).toHaveAttribute('aria-pressed','false');
  await expect(account.getByRole('button',{name:'Online',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Administrator',exact:true})).toHaveAttribute('aria-pressed','false');
  await expect(page.getByText('Evenimente oprite · În grup · Online')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('promoted members sign in with email and password at the admin form',async ({page,network})=>{
  let action = '';
  network.use(functionHandler('member-login',async({request})=>{
    action=(await request.json() as {action:string}).action;
    return HttpResponse.json({token:'admin-session'});
  }));
  await page.goto('/admin');
  await page.getByLabel('Utilizator',{exact:true}).fill('demo@example.com');
  await page.locator('input[name=parola]').fill('test-only-password');
  await page.getByRole('button',{name:'Intră în cont'}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('runlift_admin_token'))).toBe('admin-session');
  expect(action).toBe('admin');
});

for (const [path,submit,width] of [['/cont','Intră în cont',1440],['/cont','Intră în cont',375],['/admin','Intră în cont',1440],['/admin','Intră în cont',375]] as const) {
  test(`the Google button lines up with the form on ${path} at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto(path);
    await expect(page.getByRole('button',{name:'Google',exact:true})).toBeVisible();
    const main = (await page.getByRole('button',{name:submit,exact:false}).first().boundingBox())!;
    const google = (await page.locator('[data-kind] > div').boundingBox())!;
    for (const side of ['x','width','height'] as const) expect(Math.abs(google[side]-main[side])).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const [path,width] of [['/inscriere',375],['/inscriere',1280],['/?preview=landing',375],['/?preview=landing',1280]] as const) {
  test(`account created at event sign-up on ${path} at ${width}px`,async ({page,network})=>{
    const actions:string[]=[];
    network.use(submitFormResponse(),rpcResponse('public_stats',publicStats({count:0,waitlist:0})),
      functionHandler('member-login',async({request})=>{
        const {action,otp}=await request.json() as {action:string;otp?:string};
        actions.push(action);
        return action==='register' ? HttpResponse.json({sent:true})
          : otp==='123456' ? HttpResponse.json({token:'sample',user_id:'member'}) : HttpResponse.json({error:'code'},{status:401});
      }),rpcResponse('google_member',{user_id:'member',first_name:'Ana',last_name:'Test',email:'demo@example.com',events:[],history:[]}));
    await page.addInitScript(()=>{
      const fixed=new Date('2026-08-06T10:00:00+03:00').getTime();
      Date.now=()=>fixed;
    });
    await page.setViewportSize({width,height:812});
    await page.goto(path);
    const form=page.locator('form').filter({has:page.locator('input[name="acord"]')});
    await form.locator('input[name="nume"]').fill('Test');
    await form.locator('input[name="prenume"]').fill('Ana');
    await form.locator('input[name="telefon"]').fill('069509949');
    await form.locator('input[name="email"]').fill('demo@example.com');
    await form.getByPlaceholder('zz.ll.aaaa').fill('15.05.1994');
    const choice=form.getByLabel(/Creează-mi și un cont/);
    await expect(choice).not.toBeChecked();
    await choice.check();
    await form.locator('input[name="acord"]').check();
    await form.getByRole('button',{name:/trimite înscrierea/i}).click();
    await expect(page.getByText('demo@example.com')).toBeVisible();
    await page.getByLabel('Cod din email').fill('000000');
    await page.locator('#member-pass').fill('test-password-demo');
    await page.getByRole('button',{name:'Creează contul'}).click();
    await expect(page.getByRole('alert')).toContainText('Codul nu este valid');
    await expect(page.getByRole('link',{name:'Intră în cont'})).toHaveAttribute('href','/cont');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByLabel('Cod din email').fill('123456');
    await page.getByRole('button',{name:'Creează contul'}).click();
    await expect(page.getByText(/Contul tău e gata/)).toBeVisible();
    expect(actions).toEqual(['register','confirm','confirm']);
    await page.getByRole('link',{name:/Vezi contul/}).click();
    await expect(page.getByRole('heading',{name:/^Ana/})).toBeVisible();
  });
}
