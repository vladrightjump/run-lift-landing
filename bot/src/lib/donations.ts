// Shared with the web admin. The database supplies the Chișinău calendar.
export type Donor = {
  id: string;
  name: string;
  date: string | null;
  excluded: boolean;
  dm: boolean;
  delivery: 'queued' | 'sending' | 'sent' | 'failed' | 'unknown' | null;
  due: string | null;
};
export type Register = {
  month: string;
  today: string;
  firstSchedule: string;
  revision: number;
  message: string;
  newCount: number;
  members: Donor[];
};
export type Change =
  | { action: 'sync' | 'cancel' }
  | { action: 'message'; message: string }
  | { action: 'member'; id: string; date: string | null; excluded: boolean }
  | { action: 'remind'; ids: string[]; date: string | null };

export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + 'T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}
export const monthName = (month: string) => new Intl.DateTimeFormat('ro', {
  timeZone: 'UTC', month: 'long', year: 'numeric',
}).format(new Date(month + 'T00:00:00Z'));

export const localDate = (date: string) => date.split('-').reverse().join('.');
export const donorLabel = (m: Donor) => m.name + ' · ' + m.id.slice(-4);
export const donorStatus = (m: Donor) => m.excluded ? 'Exceptat'
  : m.date ? 'Donat ' + localDate(m.date) : 'În așteptare';
export function deliveryLabel(m: Donor) {
  switch (m.delivery) {
    case 'queued': return 'Programat ' + m.due;
    case 'sending': return 'În curs';
    case 'sent': return 'Trimis';
    case 'unknown': return 'Livrare neconfirmată';
    case 'failed': return 'Netrimis';
    default: return m.dm ? 'Mesaje active' : 'Fără mesaje private';
  }
}
export function registerInfo(d: Register) {
  const current = d.today.slice(0, 7) + '-01';
  const pending = d.members.filter(m => !m.excluded && !m.date);
  const paid = d.members.filter(m => m.date);
  const recipients = pending.filter(m => m.dm && (!m.delivery || m.delivery === 'failed'));
  return {
    paid, pending, recipients,
    unavailable: pending.filter(m => !m.dm).length,
    queued: pending.filter(m => m.delivery === 'queued').length,
    past: d.month < current, future: d.month > current,
    previous: d.month > '2027-01-01' ? shiftMonth(d.month, -1) : null,
    next: d.month <= current ? shiftMonth(d.month, 1) : null,
    firstSchedule: d.firstSchedule,
    lastDay: new Date(Date.parse(shiftMonth(d.month, 1)) - 86400000).toISOString().slice(0, 10),
  };
}
