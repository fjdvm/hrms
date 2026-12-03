import type { DashboardSummary } from "./dashboard";

/** One slice of Branch Distribution: the Employees (Onboarding, Probationary and Regular) whose record names this Branch. */
export interface BranchSlice {
  branch: string;
  count: number;
}

export interface BranchDistributionData {
  /** "Main Branch has the most Employees" (the first Branch alphabetically on a tie). */
  headline: string;
  /** Largest first, ties by name; a Branch with no Employees is not here. They add up to Total Employee. */
  slices: BranchSlice[];
}

/** Branch Distribution from the shared Employee counts. Null when there is no Employee to show. */
export function branchDistribution(summary: DashboardSummary): BranchDistributionData | null {
  const slices = (summary.employeeCounts?.branches ?? [])
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count || a.branch.localeCompare(b.branch));
  return slices.length > 0 ? { headline: `${slices[0].branch} has the most Employees`, slices } : null;
}
