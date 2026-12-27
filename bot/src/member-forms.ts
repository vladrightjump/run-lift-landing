import { randomUUID } from 'node:crypto';
import { DRAFT_TTL_MS } from './lib/drafts.js';
import { currentTelegramMember } from './lib/membership.js';
import {
  ensureFormsAvailable, FEELINGS, readMemberProfile, saveFeedback, saveMemberProfile, TOPICS,
  type FeedbackFields, type ProfileFields, type Topic,
} from './lib/member-form-data.js';
import { answerCallbackQuery, editMessageText, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import { todayInTz } from './lib/tz.js';

export const MEMBER_COMMANDS = [
  { command: 'scrie', description: 'Scrie-le organizatorilor în privat' },
  { command: 'feedback', description: 'Spune-ne cum e în grup' },
  { command: 'profil', description: 'Completează sau editează profilul de antrenament' },
  { command: 'aniversare', description: 'Alege dacă vrei urări la ziua ta de naștere' },
  { command: 'cont', description: 'Contul meu de pe site: antrenamente, progres, recorduri' },
  { command: 'eveniment', description: 'Înscrie-te la evenimentul deschis' },
  { command: 'eu', description: 'Statisticile tale: antrenamente, serie, loc' },
];

const PRIVACY = 'Răspunsurile se salvează fără nume și fără legătură cu profilul. Evită detaliile care te pot identifica.';
const UNAVAILABLE = 'Formularul e indisponibil momentan. Încearcă din nou mai târziu.';
const MEMBERS_ONLY = 'Formularul este disponibil membrilor grupului de antrenament.';
const TOPIC_KEYS = Object.keys(TOPICS) as Topic[];

interface DraftBase {
  group: string;
  token: string;
  expires: number;
  promptId?: number;
  lastMessageId?: number;
}

type FeedbackDraft = DraftBase & {
  kind: 'feedback';
  step: 'feeling' | 'topics' | 'comment' | 'preview';
  submissionId: string;
  fields: FeedbackFields;
};
type ProfileDraft = DraftBase & {
  kind: 'profil';
  step: 'name' | 'birthday' | 'goal' | 'preview';
  supportsBirthDate: boolean;
  birthRevision: number;
  initialBirthDate: string | null;
  fields: ProfileFields;
};
type Draft = FeedbackDraft | ProfileDraft;

interface PrivateText {
  chatId: number;
  fromId: number;
  fromName: string;
  chatType: string;
  text: string;
  messageId?: number;
}

interface FormCallback {
  id: string;
  chatId: number | undefined;
  chatType: string | undefined;
  fromId: number;
  data: string;
}

const drafts = new Map<number, Draft>();
const pending = new Map<number, Promise<void>>();

function runInOrder(id: number, work: () => Promise<void>): Promise<void> {
  const next = (pending.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
  pending.set(id, next);
  return next.finally(() => {
    if (pending.get(id) === next) pending.delete(id);
  });
}

setInterval(() => {
  const now = Date.now();
  for (const [id, draft] of drafts) {
    if (draft.expires <= now && !pending.has(id)) drafts.delete(id);
  }
}, 60_000).unref();

function liveDraft(id: number): Draft | undefined {
  const draft = drafts.get(id);
  if (draft && draft.expires <= Date.now()) {
    drafts.delete(id);
    return undefined;
  }
  return draft;
}

export function sendFormText(chatId: number | string, text: string, keyboard?: InlineKeyboard) {
  return sendMessage(chatId, text, {
    link_preview_options: { is_disabled: true },
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

function parseBirthDate(value: string): string | null {
  const parts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (!parts) return null;
  const [, day, month, year] = parts;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  if (iso < '1900-01-01' || iso > todayInTz()) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

const formatBirthDate = (date: string) => date.split('-').reverse().join('.');

function profilePreview({ fields, supportsBirthDate }: ProfileDraft): string {
  return [
    'Verifică profilul înainte de salvare.',
    'Nume complet: ' + fields.display_name,
    ...(supportsBirthDate ? ['Data nașterii: ' + (fields.birth_date ? formatBirthDate(fields.birth_date) : 'nespecificată')] : []),
    'Obiectiv: ' + (fields.training_goal ?? 'nespecificat'),
  ].join('\n');
}

function prompt(draft: Draft): { text: string; keyboard: InlineKeyboard } {
  const key = (text: string, action: string) => ({ text, callback_data: 'f:' + draft.token + ':' + action });
  const show = (text: string, keyboard: InlineKeyboard = []) => ({
    text, keyboard: [...keyboard, [key('Renunță', 'cancel')]],
  });
  if (draft.kind === 'feedback') {
    const { fields } = draft;
    switch (draft.step) {
      case 'feeling':
        return show(PRIVACY + '\n\nCum te simți în grup în ultima perioadă?',
          FEELINGS.map((label, i) => [key(label, String(i + 1))]));
      case 'topics':
        return show('Ce ai vrea să facem mai des? Poți alege mai multe.', [
          ...TOPIC_KEYS.map(topic => [key((fields.topics.includes(topic) ? '✓ ' : '') + TOPICS[topic], topic)]),
          [key('Continuă', 'next')],
        ]);
      case 'comment':
        return show('Ce am putea schimba ca să vii mai ușor sau cu mai mult drag la antrenament?\n\nScrie aici sau sari peste.',
          [[key('Sari peste', 'skip')]]);
      case 'preview':
        return show([
          'Verifică răspunsurile.',
          'Cum te simți: ' + FEELINGS[fields.feeling - 1],
          'Ce vrei mai des: ' + fields.topics.map(topic => TOPICS[topic]).join(', '),
          'Sugestie: ' + (fields.comment ?? '—'),
          '',
          PRIVACY,
        ].join('\n'), [[key('Trimite feedbackul', 'save')]]);
    }
  }

  const { fields } = draft;
  switch (draft.step) {
    case 'name':
      return show('Scrie numele tău complet. Organizatorii îl folosesc pentru a găsi fișa ta de membru.' +
        (fields.display_name ? '\n\nNumele propus: ' + fields.display_name : ''),
      fields.display_name.trim().length >= 2 && fields.display_name.length <= 80
        ? [[key('Păstrează numele', 'keep')]] : []);
    case 'birthday':
      return show('Opțional, scrie data nașterii în format ZZ.LL.AAAA. O pot vedea organizatorii în profil. Pentru urări în grup, poți activa separat opțiunea /aniversare.' +
        (fields.birth_date ? '\n\nData salvată: ' + formatBirthDate(fields.birth_date) : ''),
      [...(fields.birth_date ? [[key('Păstrează data', 'keep')]] : []), [key('Fără dată', 'skip')]]);
    case 'goal':
      return show('Ce vrei să obții prin antrenament? Scrie în cuvintele tale sau sari peste.\n\nDe exemplu, „Vreau să alerg 5 km fără să mă opresc”.',
        [...(fields.training_goal ? [[key('Păstrează obiectivul', 'keep')]] : []), [key('Fără obiectiv', 'skip')]]);
    case 'preview':
      return show(profilePreview(draft), [[key('Salvează profilul', 'save'), key('Modifică', 'edit')]]);
  }
}

async function showPrompt(id: number, draft: Draft, options?: { edit?: boolean; note?: string }): Promise<void> {
  draft.token = randomUUID();
  draft.expires = Date.now() + DRAFT_TTL_MS;
  const { text, keyboard } = prompt(draft);
  const message = options?.note ? options.note + '\n\n' + text : text;
  if (options?.edit && draft.promptId !== undefined) {
    const edited = await editMessageText(id, draft.promptId, message, {
      reply_markup: { inline_keyboard: keyboard },
      link_preview_options: { is_disabled: true },
    }).catch(() => null);
    if (edited?.ok) return;
  }
  const sent = await sendFormText(id, message, keyboard);
  if (!sent.ok) throw new Error('Form prompt refused');
  draft.promptId = sent.result?.message_id;
}

async function openForm(input: PrivateText, kind: Draft['kind']): Promise<void> {
  const id = input.fromId;
  drafts.delete(id);
  const group = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!group) throw new Error('Park group unavailable');
  if (!(await currentTelegramMember(group, id))) {
    await sendFormText(id, MEMBERS_ONLY);
    return;
  }
  await ensureFormsAvailable();
  const base: DraftBase = { group, token: '', expires: Date.now() + DRAFT_TTL_MS, lastMessageId: input.messageId };
  let draft: Draft;
  if (kind === 'feedback') {
    draft = { ...base, kind, step: 'feeling', submissionId: randomUUID(), fields: { feeling: 0, topics: [], comment: null } };
  } else {
    const profile = await readMemberProfile(id, input.fromName);
    draft = { ...base, kind, step: 'name', ...profile, initialBirthDate: profile.fields.birth_date };
  }
  drafts.set(id, draft);
  await showPrompt(id, draft);
}

async function applyText(id: number, draft: Draft, value: string): Promise<void> {
  let note: string | undefined;
  if (draft.kind === 'feedback' && draft.step === 'comment') {
    if (value.length > 600) note = 'Scrie cel mult 600 de caractere.';
    else {
      draft.fields.comment = value;
      draft.step = 'preview';
    }
  } else if (draft.kind === 'profil') {
    if (draft.step === 'name') {
      const name = value.replace(/\s+/g, ' ');
      if (name.length < 2 || name.length > 80) note = 'Numele trebuie să aibă între 2 și 80 de caractere.';
      else {
        draft.fields.display_name = name;
        draft.step = draft.supportsBirthDate ? 'birthday' : 'goal';
      }
    } else if (draft.step === 'birthday') {
      const date = parseBirthDate(value);
      if (!date) note = 'Introdu o dată validă în format ZZ.LL.AAAA, de exemplu 29.02.2000.';
      else {
        draft.fields.birth_date = date;
        draft.step = 'goal';
      }
    } else if (draft.step === 'goal') {
      if (value.length > 500) note = 'Scrie cel mult 500 de caractere.';
      else {
        draft.fields.training_goal = value;
        draft.step = 'preview';
      }
    } else return;
  } else return;
  await showPrompt(id, draft, { note });
}

function advanceFeedback(draft: FeedbackDraft, action: string): string | undefined {
  if (draft.step === 'feeling' && /^[1-4]$/.test(action)) {
    draft.fields.feeling = Number(action);
    draft.step = 'topics';
  } else if (draft.step === 'topics') {
    const topic = TOPIC_KEYS.find(key => key === action);
    if (topic) {
      const selected = draft.fields.topics;
      draft.fields.topics = selected.includes(topic) ? selected.filter(key => key !== topic) : [...selected, topic];
    } else if (action === 'next') {
      if (!draft.fields.topics.length) return 'Alege cel puțin o opțiune ca să continui.';
      draft.step = 'comment';
    }
  } else if (draft.step === 'comment' && action === 'skip') draft.step = 'preview';
  return undefined;
}

function advanceProfile(draft: ProfileDraft, action: string): void {
  const { fields } = draft;
  if (draft.step === 'name' && action === 'keep') draft.step = draft.supportsBirthDate ? 'birthday' : 'goal';
  else if (draft.step === 'birthday' && (action === 'keep' || action === 'skip')) {
    if (action === 'skip') fields.birth_date = null;
    draft.step = 'goal';
  }
  else if (draft.step === 'goal' && (action === 'keep' || action === 'skip')) {
    if (action === 'skip') fields.training_goal = null;
    draft.step = 'preview';
  } else if (draft.step === 'preview' && action === 'edit') draft.step = 'name';
}

async function submit(id: number, draft: Draft): Promise<void> {
  try {
    if (draft.group !== process.env.TELEGRAM_GROUP_CHAT_ID || !(await currentTelegramMember(draft.group, id))) {
      drafts.delete(id);
      await sendFormText(id, MEMBERS_ONLY);
      return;
    }
    if (draft.kind === 'feedback') await saveFeedback(draft.submissionId, draft.fields);
    else await saveMemberProfile(id, draft.fields, draft.supportsBirthDate
      ? { initialDate: draft.initialBirthDate, revision: draft.birthRevision } : undefined);
  } catch (error) {
    if (error && typeof error === 'object' && 'message' in error && error.message === 'birthday_profile_changed') {
      drafts.delete(id);
      await sendFormText(id, 'Data nașterii a fost schimbată între timp. Redeschide /profil ca să vezi datele actuale.');
      return;
    }
    console.error('[member-forms] submission unavailable');
    await showPrompt(id, draft, { note: 'Salvarea nu a putut fi confirmată. Încearcă din nou.' });
    return;
  }
  drafts.delete(id);
  await sendFormText(id, draft.kind === 'feedback' ? 'Mulțumim pentru feedback!' : 'Profilul a fost salvat. Îl poți edita oricând cu /profil.');
}

async function safely(id: number, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    console.error('[member-forms] form operation unavailable');
    await sendFormText(id, UNAVAILABLE).catch(() => {});
  }
}

async function closeForm(id: number): Promise<void> {
  if (drafts.has(id) || pending.has(id)) {
    await runInOrder(id, async () => { drafts.delete(id); });
  }
}

function expectsText(draft: Draft): boolean {
  return draft.kind === 'feedback' ? draft.step === 'comment'
    : draft.step === 'name' || draft.step === 'birthday' || draft.step === 'goal';
}

export const memberForms = {
  close: closeForm,
  async text(input: PrivateText): Promise<boolean> {
    const { chatId, fromId, chatType, text, messageId } = input;
    if (chatType !== 'private' || chatId !== fromId) return false;
    const command = /^\/(feedback|profil)(?:@\w+)?$/i.exec(text);
    const start = /^\/start(?:@\w+)?\s+(feedback|profil)$/i.exec(text);
    const entry = command ?? start;
    if (entry) {
      await runInOrder(chatId, () => safely(chatId, () => openForm(input, entry[1].toLowerCase() as Draft['kind'])));
      return true;
    }
    if (text.startsWith('/')) {
      await closeForm(chatId);
      return false;
    }
    if (!text || !drafts.has(chatId)) return false;
    let handled = true;
    await runInOrder(chatId, () => safely(chatId, async () => {
      const draft = liveDraft(chatId);
      if (!draft) {
        await sendFormText(chatId, 'Formularul a expirat. Redeschide-l cu /feedback sau /profil.');
        return;
      }
      if (!expectsText(draft)) { handled = false; return; }
      if (messageId !== undefined) {
        if (messageId <= (draft.lastMessageId ?? 0)) return;
        draft.lastMessageId = messageId;
      }
      await applyText(chatId, draft, text);
    }));
    return handled;
  },
  async callback(input: FormCallback): Promise<void> {
    const { id, chatId, chatType, fromId, data } = input;
    if (chatType !== 'private' || chatId !== fromId) {
      await answerCallbackQuery(id).catch(() => {});
      return;
    }
    await runInOrder(fromId, () => safely(fromId, async () => {
      const [, token, action] = data.split(':');
      const draft = liveDraft(fromId);
      if (!draft || draft.token !== token) {
        await answerCallbackQuery(id, 'Butonul a expirat sau a fost deja folosit.').catch(() => {});
        return;
      }
      await answerCallbackQuery(id).catch(() => {});
      if (action === 'cancel') {
        drafts.delete(fromId);
        await sendFormText(fromId, 'Formular închis.');
      } else if (action === 'save' && draft.step === 'preview') {
        await submit(fromId, draft);
      } else {
        let note: string | undefined;
        if (draft.kind === 'feedback') note = advanceFeedback(draft, action);
        else advanceProfile(draft, action);
        await showPrompt(fromId, draft, { edit: true, note });
      }
    }));
  },
};
