import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../src/webhook.js';
import { prepareTrainingLink, trainingMessages, withTrainingLink } from '../src/jobs/training-dms.js';

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.TELEGRAM_GROUP_CHAT_ID = '-100';
process.env.TELEGRAM_BOT_TOKEN = 'test';
const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

function fixture(dm = true, state = 'member', fail = false) {
  const calls: {method:string; body:Record<string,any>}[] = [];
  const done = Promise.withResolvers<void>();
  let claimed = false;
  globalThis.fetch = async (url,init) => {
    const method = String(url).split('?')[0].split('/').at(-1)!;
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({method,body});
    const json = (data:unknown)=>Response.json(data);
    switch (method) {
      case 'getMe': return json({ok:true,result:{username:'TrainingTestBot'}});
      case 'members': return json({id:'m1',full_name:'Ana',bot_dm_enabled:dm});
      case 'telegram_group_memberships': return json({state:'in_group'});
      case 'training_sessions': return json({id:'s1',status:'scheduled',session_date:'2027-01-05',starts_at:'06:10',location:'Parc'});
      case 'attendance': return json(init?.method==='GET' ? [] : null);
      case 'getChatMember': return json({ok:true,result:{user:{id:5},status:state}});
      case 'claim_training_dm':
        if (claimed) return json(null);
        claimed = true;
        return json({recipient:'5',kind:body.p_user?'confirmation':'reminder',date:'2027-01-05',time:'06:10',location:'Parc',session:'s1'});
      case 'finish_training_dm': done.resolve(); return json(null);
      case 'sendMessage':
        if (fail) throw new Error('unconfirmed');
        return json({ok:true,result:{message_id:123}});
      case 'editMessageText':
      case 'answerCallbackQuery': return json({ok:true});
      default: return json(null);
    }
  };
  const vote = (answer='yes')=>handleUpdate({callback_query:{
    id:'cb',from:{id:5},message:{message_id:9,chat:{id:-100,type:'supergroup'}},data:'att:'+answer+':s1',
  }});
  const byName = (name:string)=>calls.filter(x=>x.method===name).map(x=>x.body);
  return { vote, byName, done:done.promise };
}
test('a saved yes gets a private confirmation with date, time and location, and a stable poll link',async()=>{
  const f=fixture();
  await prepareTrainingLink();
  assert.deepEqual(withTrainingLink([]),[]);
  assert.equal(await f.vote(),true);
  await f.done;
  assert.equal(f.byName('sendMessage')[0].chat_id,5);
  assert.match(f.byName('sendMessage')[0].text,/Te-ai înscris[^]*marți, 5 ian · 06:10[^]*Parc/);
  assert.equal(f.byName('editMessageText')[0].reply_markup.inline_keyboard[1][0].url,'https://t.me/TrainingTestBot?start=training');
  assert.equal(f.byName('finish_training_dm')[0].p_outcome,'sent');
  await f.vote('no');
  assert.equal(f.byName('claim_training_dm').length,1);
});
test('a vote without DM consent offers Start, and private Start catches the prior yes',async()=>{
  const f=fixture(false);
  assert.equal(await f.vote(),true);
  assert.match(f.byName('answerCallbackQuery')[0].text,/Activează mesajele private/);
  assert.equal(f.byName('sendMessage').length,0);
  assert.equal(f.byName('claim_training_dm').length,0);
  await handleUpdate({message:{from:{id:5},chat:{type:'private',id:5},text:'/start training'}});
  await f.done;
  assert.ok(f.byName('members').some(b=>b.bot_dm_enabled===true));
  assert.equal(f.byName('claim_training_dm')[0].p_session,null);
  assert.match(f.byName('sendMessage')[1].text,/Te-ai înscris/);
});
test('a periodic reminder checks current Telegram membership and never targets the group',async()=>{
  const gone=fixture(true,'left');
  await trainingMessages();
  assert.equal(gone.byName('sendMessage').length,0);
  const active=fixture();
  await trainingMessages();
  assert.equal(active.byName('sendMessage')[0].chat_id,5);
  assert.match(active.byName('sendMessage')[0].text,/Ne vedem în curând/);
});
test('a private send timeout never replays a successful group vote',async()=>{
  const f=fixture(true,'member',true);
  assert.equal(await f.vote(),true);
  await f.done;
  assert.equal(f.byName('finish_training_dm')[0].p_outcome,'unknown');
  assert.equal(f.byName('editMessageText').length,1);
});
