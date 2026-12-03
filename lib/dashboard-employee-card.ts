import type { CardSpec } from "./dashboard";

/** The Dashboard's Employee counts: every Employee record (Onboarding, Probationary and Regular), how many of those are Onboarding, and the count per Branch (they add up to `total`). */
export interface EmployeeCounts {
  total: number;
  onboarding: number;
  branches: { branch: string; count: number }[];
}

/** Total Employee: today's count of Employee records, not following the Dashboard Range. No records means "Nothing to show yet", never 0. */
export const TOTAL_EMPLOYEE_CARD: CardSpec = {
  label: "Total Employee",
  module: "Employee Information",
  audience: ["/employee-information"],
  row: "people",
  figure: ({ employeeCounts: d }) => (d && d.total > 0 ? String(d.total) : null),
  caption: ({ employeeCounts: d }) => (d && d.total > 0 ? `${d.onboarding} onboarding` : null),
};
