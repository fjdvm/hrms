/**
 * The roles that may export the HR Report, from `HR_REPORT_ROLES` (comma-separated, for example "Admin, HRMS Manager"). Names are compared ignoring case and
 * extra spaces. The Portal renames roles, so the names live in one setting, not in code (ADR 0013). Unset or empty means nobody: the failure is closed.
 * Production sets it to "Admin, HRMS Manager".
 */
const normal = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function reportRoles(env: Record<string, string | undefined> = process.env): string[] {
  return (env.HR_REPORT_ROLES ?? "").split(",").map(normal).filter(Boolean);
}

export const mayExportReport = (role: string, env: Record<string, string | undefined> = process.env): boolean => reportRoles(env).includes(normal(role));
