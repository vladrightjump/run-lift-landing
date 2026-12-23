// Tells people without an email about the organizers' access decisions (people
// with an email get those from send-email), and anyone on Telegram about a reply to a goal.
import { withinDeadline } from '../lib/deadline.js';
import { botFailure } from '../lib/log.js';
import { createAdminClient } from '../lib/supabase.js';
import { sendMessage } from '../lib/telegram.js';

const TEXT: Record<string, string> = {
  approve: 'Ai acces la grupul din parc pe site. Vezi programul și confirmi antrenamentele din contul tău.',
  decline: 'Cererea ta de acces în grup pe site nu a fost aprobată. Poți trimite una nouă din cont.',
  revoke: 'Accesul tău la grupul din parc pe site a fost retras. Pentru întrebări, scrie-i unui organizator.',
  enable: 'Programul online este activ în contul tău de pe site.',
  disable: 'Accesul la programul online a fost oprit. Istoricul tău rămâne salvat.',
  decline_online: 'Cererea ta pentru programul online nu a fost aprobată. Poți cere din nou din cont.',
  enable_events: 'Evenimentele sunt din nou active în contul tău de pe site.',
  goal_reply: 'Un organizator ți-a răspuns la un obiectiv. Scrie /cont ca să deschizi contul și să citești răspunsul.',
  disable_events: 'Secțiunea de evenimente a fost oprită în contul tău de pe site.',
};

type Notice = { id: number; recipient: string; action: string };
export interface AccessNoticePorts {
  claim(): Promise<Notice | null>;
  finish(id: number, sent: boolean): Promise<void>;
  send(id: number, text: string): Promise<{ ok: boolean }>;
}

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await withinDeadline(5000, signal =>
    createAdminClient().schema('runlift').rpc(name, args).abortSignal(signal));
  if (error) throw error;
  return data;
}

const livePorts = (): AccessNoticePorts => ({
  claim: () => rpc('claim_access_notice') as Promise<Notice | null>,
  finish: async (id, sent) => { await rpc('finish_access_notice', { p_id: id, p_sent: sent }); },
  send: (id, text) => sendMessage(id, text),
});

/** A claimed notice is never sent again: Telegram may deliver a message whose reply was lost. */
export async function accessNotices(ports = livePorts()): Promise<void> {
  const started = performance.now();
  try {
    for (let i = 0; i < 25; i++) {
      const item = await ports.claim();
      if (!item) return;
      const text = TEXT[item.action];
      const sent = !!text && await ports.send(Number(item.recipient), text).then(reply => reply.ok, () => false);
      await ports.finish(item.id, sent);
    }
  } catch (error) {
    botFailure('access_notice.dispatch', 'supabase', started, error);
  }
}
