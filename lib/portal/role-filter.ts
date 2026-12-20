/** The Staff role that may interview Applicants and be named as an Offer's "Reports to" (QA, 12/21/2026): HRMS Manager only. */
export const HRMS_MANAGER_ROLE = "HRMS Manager";


/**
 * Keeps the members whose Portal role is `role`. A Portal that sends no role for anyone cannot be filtered, so the list is returned whole and the gap is
 * logged, never turned into an empty dropdown that stops Interviews being scheduled.
 */
export function onlyRole<T extends { role?: string }>(members: readonly T[], role: string = HRMS_MANAGER_ROLE): T[] {
  if (!members.some((member) => typeof member.role === "string")) {
    if (members.length > 0) console.warn("The Portal's staff directory carries no role, so the HRMS Manager filter could not be applied");
    return [...members];
  }
  const wanted = role.trim().toLowerCase();
  return members.filter((member) => member.role?.trim().toLowerCase() === wanted);
}
