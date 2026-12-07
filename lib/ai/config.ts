import type { AiFeature } from "./messages";

type StaffAiFeature = Exclude<AiFeature, "resume-prefill">;

/**
 * AI settings, all environment variables, read on the server only. The key is never in a NEXT_PUBLIC_ variable and never in
 * anything sent to the browser.
 *
 *   OPENAI_API_KEY               the provider key (secret)
 *   OPENAI_MODEL                 default gpt-4.1-mini
 *   AI_JOB_DRAFTER_ENABLED       default on; false, 0, off or no switches the Job description drafter off
 *   AI_SUGGESTIONS_ENABLED       default on; the same for Development suggestions
 *   AI_DAILY_LIMIT_JOB_DRAFT     drafts per Staff member per Manila day, default 20
 *   AI_DAILY_LIMIT_SUGGESTIONS   suggestion runs per Staff member per Manila day, default 60
 *   AI_RESUME_PREFILL_ENABLED    default on; the same for Careers résumé prefill (Applicants)
 *   AI_DAILY_LIMIT_RESUME_PREFILL  prefills per Applicant per Manila day, default 3
 *   AI_DAILY_BUDGET_RESUME_PREFILL prefill's own share of the daily budget (all Applicants), default 50
 *   AI_DAILY_BUDGET              company-wide calls per Manila day across all features; unset means no cap (200 in production)
 */
export const DEFAULT_MODEL = "gpt-4.1-mini";
export const DEFAULT_LIMITS: Record<AiFeature, number> = { "job-draft": 20, suggestions: 60, "resume-prefill": 3 };
/** A feature's own daily calls, on top of the shared budget. Only features listed here have one. */
export const DEFAULT_FEATURE_BUDGETS: Partial<Record<AiFeature, number>> = { "resume-prefill": 50 };

export type AiConfig = {
  apiKey: string | null;
  model: string;
  /** A feature missing here counts as on (the Staff features are always listed). */
  enabled: Record<StaffAiFeature, boolean> & Partial<Record<AiFeature, boolean>>;
  /** A feature missing here uses its default allowance. */
  limits: Record<StaffAiFeature, number> & Partial<Record<AiFeature, number>>;
  /** Company-wide calls per Manila day, or null for no cap. */
  budget: number | null;
  /** Per-feature sub-caps of the shared budget (all subjects). */
  featureBudgets?: Partial<Record<AiFeature, number>>;
};

type Env = Record<string, string | undefined>;

const positiveInteger = (value: string | undefined): number | null => {
  const text = value?.trim();
  if (!text || !/^[0-9]+$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
};
const isOn = (value: string | undefined) => !["false", "0", "off", "no"].includes(value?.trim().toLowerCase() ?? "");

export function readAiConfig(env: Env = process.env): AiConfig {
  return {
    apiKey: env.OPENAI_API_KEY?.trim() || null,
    model: env.OPENAI_MODEL?.trim() || DEFAULT_MODEL,
    enabled: { "job-draft": isOn(env.AI_JOB_DRAFTER_ENABLED), suggestions: isOn(env.AI_SUGGESTIONS_ENABLED), "resume-prefill": isOn(env.AI_RESUME_PREFILL_ENABLED) },
    limits: {
      "job-draft": positiveInteger(env.AI_DAILY_LIMIT_JOB_DRAFT) ?? DEFAULT_LIMITS["job-draft"],
      suggestions: positiveInteger(env.AI_DAILY_LIMIT_SUGGESTIONS) ?? DEFAULT_LIMITS.suggestions,
      "resume-prefill": positiveInteger(env.AI_DAILY_LIMIT_RESUME_PREFILL) ?? DEFAULT_LIMITS["resume-prefill"],
    },
    budget: positiveInteger(env.AI_DAILY_BUDGET),
    featureBudgets: { "resume-prefill": positiveInteger(env.AI_DAILY_BUDGET_RESUME_PREFILL) ?? DEFAULT_FEATURE_BUDGETS["resume-prefill"] },
  };
}

export const isEnabled = (config: AiConfig, feature: AiFeature): boolean => config.enabled[feature] ?? true;
export const limitFor = (config: AiConfig, feature: AiFeature): number => config.limits[feature] ?? DEFAULT_LIMITS[feature];
