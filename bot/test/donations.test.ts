import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, registerMemberMenu, registerOrganizerMenu } from '../src/webhook.js';
import { donationReminders } from '../src/jobs/donation-reminders.js';
import type { InlineKeyboard } from '../src/lib/telegram.js';

const fetchImpl = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchImpl; });
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-role';
process.env.TELEGRAM_BOT_TOKEN = 'test-bot';
process.env.TELEGRAM_ADMIN_CHAT_IDS = '10,20';

function fixture() {
  const calls: { method: string; body: Record<string, any> }[] = [];
  const json = (data: unknown) => Response.json(data);
  const queue = ['-12', '14', '15', '16', '17'];
  globalThis.fetch = async (input, init) => {
    const method = String(input).split('/').at(-1)!;
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ method, body });
    switch (method) {
      case 'donations':
        assert.equal(new Headers(init?.headers).get('content-profile'), 'runlift');
        return json({
          today:'2027-01-12', month:'2027-01-01', firstSchedule:'2027-01-13', revision:2, newCount:0, message:'Bună!',
          members: ['Ana','B','C','D'].map((name,i) => ({
            id:String(13+i), name, dm:i!==1, date:i===2?'2027-01-01':null, excluded:i===3, delivery:null,
          })),
        });
      case 'claim_donation': return json(queue.length ? {id:queue.shift(),month:'2027-01-01',message:'Bună!'} : null);
      case 'finish_donation': return json(null);
      case 'getChatMember': return json({ok:true,result:{user:{id:body.user_id},status:body.user_id===15?'left':'member'}});
      case 'sendMessage':
        if (body.chat_id===16) throw new Error('timeout');
        if (body.chat_id===17) return json({ok:false,error_code:403});
        return json({ok:true,result:{message_id:8}});
      case 'editMessageText':
      case 'answerCallbackQuery':
      case 'setMyCommands': return json({ok:true,result:true});
      default: throw new Error(method);
    }
  };
  const sent = (method: string) => calls.filter(c=>c.method===method).map(c=>c.body);
  const button = (label: string) => {
    const kb: InlineKeyboard = calls.filter(c=>c.body.reply_markup).at(-1)!.body.reply_markup.inline_keyboard;
    const btn = kb.flat().find(b=>b.text.startsWith(label));
    assert.ok(btn,label);
    return btn.callback_data;
  };
  const tap = (data: string, id=10) => handleUpdate({ callback_query: {
    id:'cb', from:{id}, data, message:{message_id:8,chat:{type:'private',id}},
  }});
  const text = (value='/donation', id=10, type='private') => handleUpdate({message:{
    chat:{type,id},from:{id},text:value,
  }});
  return { sent, tap, button, text };
}

test('only the private organizer menu and chat can access the register', async () => {
  const f = fixture();
  await registerOrganizerMenu(10);
  await registerMemberMenu();
  assert.deepEqual(f.sent('setMyCommands').map(c=>c.commands.some((x:{command:string})=>x.command==='donation')),[true,false]);
  await f.text('/donation',11);
  await f.text('/donation',10,'group');
  assert.equal(f.sent('donations').length,0);
  await f.text();
  await f.tap(f.button('În așteptare'));
  await f.tap(f.button('Ana'));
  await f.tap(f.button('Alege data'));
  await f.tap(f.button('9'));
  const confirm = f.button('Confirmă');
  await f.tap(confirm,20);
  assert.equal(f.sent('donations').length,1);
  await f.tap(confirm);
  await f.tap(confirm);
  assert.deepEqual(f.sent('donations')[1].p_change,{action:'member',date:'2027-01-09',excluded:false,id:'13',revision:2});
  assert.equal(f.sent('donations').length,2);
});

test('customizes the message and confirms an exact private audience before scheduling', async () => {
  const f = fixture();
  await f.text();
  await f.tap(f.button('Text și'));
  await f.tap(f.button('Modifică'));
  await f.text('Mesaj nou');
  await f.tap(f.button('Confirmă'));
  assert.equal(f.sent('donations')[1].p_change.message,'Mesaj nou');
  await f.tap(f.button('Reminder privat'));
  await f.tap(f.button('Programează'));
  await f.tap(f.button('20'));
  assert.equal(f.sent('donations').length,2);
  await f.tap(f.button('Confirmă'));
  assert.deepEqual(f.sent('donations')[2].p_change,{action:'remind',ids:['13'],date:'2027-01-20',revision:2});
});

test('worker does nothing in December and sends only to verified private chats in January', async t => {
  const f = fixture();
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T21:59:00Z')});
  await donationReminders('-123');
  assert.equal(f.sent('claim_donation').length,0);
  t.mock.timers.tick(60000);
  await donationReminders('-123');
  assert.deepEqual(f.sent('sendMessage').map(b=>b.chat_id),[14,16,17]);
  assert.deepEqual(f.sent('finish_donation').map(b=>b.p_status),['failed','sent','failed','unknown','failed']);
});
