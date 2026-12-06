import { isMissingBirthdaySchema } from './birthdays.js';
import { createAdminClient } from './supabase.js';

export const FEELINGS = ['Foarte bine', 'Bine', 'Așa și așa', 'Mai puțin bine'] as const;
export const TOPICS = {
  run: 'Alergare',
  strength: 'Forță',
  technique: 'Tehnică',
  beginners: 'Sesiuni pentru începători',
  social: 'Ieșiri de grup',
  other: 'Altceva',
} as const;
export type Topic = keyof typeof TOPICS;

export interface ProfileFields {
  display_name: string;
  training_goal: string | null;
  birth_date: string | null;
}

export interface FeedbackFields {
  feeling: number;
  topics: Topic[];
  comment: string | null;
}

export interface FeedbackReport {
  total: number;
  feelings: number[];
  topics: number[];
  comment_count: number;
  comments: string[];
}

export interface ProfilesReport {
  total: number;
  profiles: (Pick<ProfileFields, 'display_name' | 'training_goal'> & { telegram_user_id: number; matched: boolean })[];
}

export async function ensureFormsAvailable(): Promise<void> {
  const { error } = await createAdminClient().from('telegram_feedback')
    .select('id', { head: true }).limit(1);
  if (error) throw error;
}

export async function readMemberProfile(userId: number, telegramName: string): Promise<{
  fields: ProfileFields; supportsBirthDate: boolean; birthRevision: number;
}> {
  const db = createAdminClient();
  const onboarding = await db.rpc('telegram_read_onboarding_profile', { p_user_id: userId });
  const supportsBirthDate = !onboarding.error;
  if (onboarding.error && !isMissingBirthdaySchema(onboarding.error)) throw onboarding.error;
  if (supportsBirthDate && onboarding.data) {
    const { display_name, birth_date, training_goal, birth_revision } = onboarding.data as ProfileFields & {
      birth_revision: number;
    };
    return { fields: { display_name: display_name ?? telegramName, birth_date, training_goal },
      supportsBirthDate, birthRevision: birth_revision };
  }
  if (!supportsBirthDate) {
    const saved = await db.from('telegram_member_profiles').select('display_name, training_goal')
      .eq('telegram_user_id', userId).maybeSingle();
    if (saved.error) throw saved.error;
    if (saved.data) return { fields: { ...saved.data, birth_date: null }, supportsBirthDate, birthRevision: 0 };
  }
  const matched = await db.from('members').select('full_name').eq('telegram_user_id', userId).maybeSingle();
  if (matched.error) throw matched.error;
  return {
    fields: { display_name: matched.data?.full_name ?? telegramName, training_goal: null, birth_date: null },
    supportsBirthDate, birthRevision: 0,
  };
}

export async function saveFeedback(id: string, fields: FeedbackFields): Promise<void> {
  const { error } = await createAdminClient().from('telegram_feedback').upsert(
    { id, ...fields }, { onConflict: 'id', ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function saveMemberProfile(userId: number, fields: ProfileFields, birthday?: {
  initialDate: string | null; revision: number;
}): Promise<void> {
  const db = createAdminClient();
  const profile = { p_user_id: userId, p_name: fields.display_name, p_goal: fields.training_goal };
  if (birthday) {
    const { error } = await db.rpc('telegram_save_onboarding_profile', {
      ...profile, p_birth_date: fields.birth_date, p_change_birthday: birthday.initialDate !== fields.birth_date,
      p_expected_birthday_revision: birthday.revision,
    });
    if (error) throw error;
    return;
  }
  const saved = await db.rpc('telegram_save_training_profile', profile);
  if (!saved.error) return;
  if (!isMissingBirthdaySchema(saved.error)) throw saved.error;

  // The previous RPC still requires the birthday columns until the new migration.
  const prior = await db.from('telegram_member_profiles')
    .select('birth_day, birth_month, birthday_greeting')
    .eq('telegram_user_id', userId).maybeSingle();
  if (prior.error) throw prior.error;
  const legacy = await db.rpc('telegram_save_member_profile', {
    ...profile,
    p_day: prior.data?.birth_day ?? null,
    p_month: prior.data?.birth_month ?? null,
    p_greeting: prior.data?.birthday_greeting ?? false,
  });
  if (legacy.error) throw legacy.error;
}

export async function feedbackReport(page: number): Promise<FeedbackReport> {
  const { data, error } = await createAdminClient().rpc('telegram_feedback_report', { p_page: page });
  if (error) throw error;
  return data;
}

export async function profilesReport(page: number): Promise<ProfilesReport> {
  const { data, error } = await createAdminClient().rpc('telegram_profiles_report', { p_page: page });
  if (error) throw error;
  return data;
}
