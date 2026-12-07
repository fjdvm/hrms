import type { ModuleName } from "@/lib/modules";

/** The sidebar areas a module step outlines. Each Module belongs to exactly one, so a step outlines every tab of its area the Staff member holds. */
export type TourGroup = "dashboard" | "hiring" | "employee" | "training" | "performance";

const GROUP_OF: Record<ModuleName, TourGroup> = {
  Dashboard: "dashboard",
  "Job Postings": "hiring",
  Applications: "hiring",
  Interviews: "hiring",
  Offers: "hiring",
  "Employee Information": "employee",
  "Employee Onboarding": "employee",
  Attendance: "employee",
  Training: "training",
  Performance: "performance",
};

export const tourGroupOf = (module: ModuleName): TourGroup => GROUP_OF[module];
