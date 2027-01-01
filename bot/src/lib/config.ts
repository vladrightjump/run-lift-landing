import { botFailure } from "./log.js";
import { createAdminClient } from "./supabase.js";

// Runtime bot configuration, stored as a single row (id=1) in Supabase and
// edited from the gym-app admin UI. Read fresh on every scheduler tick so
// changes take effect within a minute — no redeploy needed.
export interface BotConfig {
  enabled: boolean;
  pollDays: number[]; // 0=Sun … 6=Sat
  pollTime: string; // "HH:MM"
  summaryDays: number[];
  summaryTime: string; // "HH:MM"
  trainingTime: string; // "HH:MM" — shown in the poll
  location: string; // shown in the poll
  autoReminderEnabled: boolean; // auto group nudge 2h before training
  reminderThreshold: number; // skip the nudge if confirmations >= this
  // Editable poll text; null = today's text (see poll-text.ts DEFAULT_WORDING).
  pollTitle: string | null;
  pollYesLabel: string | null;
  pollNoLabel: string | null;
}

// Mirrors the original hard-coded schedule; used if the row/DB is unavailable.
export const DEFAULT_CONFIG: BotConfig = {
  enabled: true,
  pollDays: [1, 3],
  pollTime: "20:00",
  summaryDays: [2, 4],
  summaryTime: "06:00",
  trainingTime: "06:30",
  location: "Parcul Dumitru Râșcanu",
  autoReminderEnabled: true,
  reminderThreshold: 6,
  pollTitle: null,
  pollYesLabel: null,
  pollNoLabel: null,
};

export function normalizeTime(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(t.trim());
  if (!m) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function normalizeDays(v: unknown, fallback: number[]): number[] {
  if (!Array.isArray(v)) return fallback;
  const days = v
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return days;
}

export function textOrNull(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

export interface BotConfigRead {
  config: BotConfig;
  updatedAt: number | null;
}

// The settings of the latest read that worked since the bot started. Latest by
// when it began, so an older read that answers late does not bring back what was
// changed meanwhile.
let lastRead: { order: number; config: BotConfig } | null = null;
let readsBegun = 0;

// null: no read has worked yet, so the fixed-time jobs and the poll send
// nothing rather than go by DEFAULT_CONFIG.
export function lastReadConfig(): BotConfig | null {
  return lastRead?.config ?? null;
}

// A fresh read; when it fails, the last one that worked.
export async function getBotConfig(): Promise<BotConfig | null> {
  await readBotConfig();
  return lastReadConfig();
}

// When the read fails it answers with DEFAULT_CONFIG and `updatedAt: null`.
export async function readBotConfig(): Promise<BotConfigRead> {
  const started = performance.now();
  const order = ++readsBegun;
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("bot_config")
      .select(
        "updated_at, enabled, poll_days, poll_time, summary_days, summary_time, training_time, location, auto_reminder_enabled, reminder_threshold, poll_title, poll_yes_label, poll_no_label",
      )
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) throw error ?? new Error("Missing bot_config row");
    const updatedAt = Date.parse(data.updated_at);
    const config: BotConfig = {
      enabled: data.enabled ?? true,
      pollDays: normalizeDays(data.poll_days, DEFAULT_CONFIG.pollDays),
      pollTime: normalizeTime(data.poll_time) ?? DEFAULT_CONFIG.pollTime,
      summaryDays: normalizeDays(data.summary_days, DEFAULT_CONFIG.summaryDays),
      summaryTime: normalizeTime(data.summary_time) ?? DEFAULT_CONFIG.summaryTime,
      trainingTime: normalizeTime(data.training_time) ?? DEFAULT_CONFIG.trainingTime,
      location:
        typeof data.location === "string" && data.location.trim()
          ? data.location
          : DEFAULT_CONFIG.location,
      autoReminderEnabled: data.auto_reminder_enabled ?? true,
      reminderThreshold:
        Number.isInteger(data.reminder_threshold) && data.reminder_threshold >= 0
          ? data.reminder_threshold
          : DEFAULT_CONFIG.reminderThreshold,
      pollTitle: textOrNull(data.poll_title),
      pollYesLabel: textOrNull(data.poll_yes_label),
      pollNoLabel: textOrNull(data.poll_no_label),
    };
    if (!lastRead || order > lastRead.order) lastRead = { order, config };
    return { config, updatedAt: Number.isFinite(updatedAt) ? updatedAt : null };
  } catch (error) {
    botFailure("scheduler.read_config", "supabase", started, error);
    return { config: DEFAULT_CONFIG, updatedAt: null };
  }
}
