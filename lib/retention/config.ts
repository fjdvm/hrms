/** The five retention periods, in whole years, and the report-only switch (#629). Each can be overridden by an environment variable. */
export const RETENTION_DATA_TYPES = ["applications", "careers_accounts", "employees", "portal_users", "audit_events"] as const;
export type RetentionDataType = (typeof RETENTION_DATA_TYPES)[number];

/** Rejected or withdrawn Applications 1 year, Careers accounts 2, separated Employees 5 after the last working day, deleted Portal Users 1, Audit Events 2. */
export const RETENTION_DEFAULT_YEARS: Record<RetentionDataType, number> = {
  applications: 1, careers_accounts: 2, employees: 5, portal_users: 1, audit_events: 2,
};

export type RetentionConfig = { years: Record<RetentionDataType, number>; reportOnly: boolean };

/** A year count from the environment: a whole number from 1 to 50, otherwise the default. */
const yearsFrom = (value: string | undefined, fallback: number) => {
  const years = value && /^\d{1,2}$/.test(value.trim()) ? Number(value) : NaN;
  return years >= 1 && years <= 50 ? years : fallback;
};

/** Report-only is on only when `RETENTION_REPORT_ONLY=true`; it is off by default, so production changes data. */
export function retentionConfig(env: Record<string, string | undefined> = process.env): RetentionConfig {
  const years = Object.fromEntries(RETENTION_DATA_TYPES.map((type) => [type, yearsFrom(env[`RETENTION_${type.toUpperCase()}_YEARS`], RETENTION_DEFAULT_YEARS[type])])) as Record<RetentionDataType, number>;
  return { years, reportOnly: env.RETENTION_REPORT_ONLY === "true" };
}

/** Records whose anchor date (rejection, last working day, deletion...) is on or before this instant are due. */
export function retentionCutoff(config: RetentionConfig, type: RetentionDataType, now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - config.years[type]);
  return cutoff;
}
