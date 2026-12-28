import type { AntrenamentNotat, Intrebari } from '../../../src/features/admin/zones/antrenamente/dupaAntrenamentApi';
import type { MesajMembru, OmCuMesaje } from '../../../src/features/admin/zones/antrenamente/mesajeApi';
import type { OmCuObiective } from '../../../src/features/admin/zones/antrenamente/obiectiveApi';
import type { Dashboard, Goal, MemberMessage } from '../../../src/shared/lib/member';

export const session = {
  user: {id:'member-a',email:'ana@example.com'}, access_token:'example-access', refresh_token:'example-refresh',
  token_type:'bearer', expires_in:3600, expires_at:Math.floor(Date.now()/1000)+3600,
};
export const member = {
  user_id:session.user.id, email:session.user.email, first_name:'Ana', last_name:'Popescu', goal:'',
  group_status:'none', online:false, schedule:[], history:[], events:[], starts_on:'2026-09-07',
};

/** Antrenament la `peste` zile de acum; ora rămâne 06:10, ca în programul real. */
export const antrenament = (peste: number, rest: Partial<Dashboard['upcoming'][number]> = {}): Dashboard['upcoming'][number] => {
  const at = new Date(Date.now() + peste * 86_400_000).toISOString();
  return { date: at.slice(0, 10), at, starts_at: '06:10', location: 'Strada Vadul lui Vodă 21/3, Chișinău', status: 'scheduled', mine: null, coming: [], ...rest };
};
export const obiectiv = (id: string, text: string, rest: Partial<Goal> = {}): Goal => ({
  id, text, achieved_at: null, reply: null, reply_by: null, replied_at: null, reply_to: null, ...rest,
});
export const omCuObiective = (goals: Goal[], rest: Partial<OmCuObiective> = {}): OmCuObiective => ({
  person: 'ana', name: 'Ana Popescu', username: null, member_id: null, came: null,
  goals: goals.map((g) => ({ created_at: '2026-10-01T09:00:00Z', ...g })), ...rest,
});
export const mesaj = (id: string, text: string, rest: Partial<MemberMessage> = {}): MemberMessage => ({
  id, text, author: null, created_at: '2026-10-06T07:00:00Z', new: false, date: null, ...rest,
});
export const mesajMembru = (id: string, text: string, rest: Partial<MesajMembru> = {}): MesajMembru => ({
  id, text, author: null, created_at: '2026-10-06T07:00:00Z', telegram: true, delivered: null, unsure: false, seen: false, date: null, effort: null, ...rest,
});
export const omCuMesaje = (id: string, name: string, messages: MesajMembru[] = [], rest: Partial<OmCuMesaje> = {}): OmCuMesaje => ({
  id, name, telegram: true, recent: false, account: false, messages, ...rest,
});
export const antrenamentNotat = (rest: Partial<AntrenamentNotat> = {}): AntrenamentNotat => ({
  id: 's1', date: '2026-10-06', starts_at: '06:10', came: 12,
  ratings: [{ member_id: 'ana', name: 'Ana Popescu', effort: 3 }, { member_id: 'ion', name: 'Ion Rusu', effort: 2 }], ...rest,
});
export const intrebari = (rest: Partial<Intrebari> = {}): Intrebari => ({
  auto: true, everyone: false, picked: ['ana'], bot_on: true,
  people: [{ id: 'ana', name: 'Ana Popescu', telegram: true, account: true }, { id: 'ion', name: 'Ion Rusu', telegram: true, account: false },
    { id: 'maria', name: 'Maria Ionescu', telegram: false, account: true }, { id: 'dan', name: 'Dan Cojocaru', telegram: false, account: false }],
  trainings: [{ id: 's1', date: '2026-10-06', starts_at: '06:10', came: ['ana', 'ion', 'dan'], asked: ['ana'] }], ...rest,
});
export const panou = (rest: Partial<Dashboard> = {}): Dashboard => ({
  user_id: session.user.id, linked: false, left_group: false, telegram_name: null, member_status: null, messages: null, member_since: '2026-07-21',
  goals: [], goal: 8, upcoming: [], trainings: [], event: null, results: [], link: null, ...rest,
});

/** Marțea și joia, de la 21 iulie până la 6 octombrie, cu o absență în august: toate felurile de realizări. */
export const antrenamenteRegulate = Array.from({ length: 78 }, (_, i) => new Date(Date.parse('2026-07-21') + i * 86_400_000))
  .filter((z) => [2, 4].includes(z.getUTCDay()))
  .map((z) => z.toISOString().slice(0, 10)).map((date) => ({ date, came: date !== '2026-08-13' }));
