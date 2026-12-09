/** The Modules that have a section in the HR Report, as the Portal's page hrefs, in the order the sections print. Pure, so the Dashboard and the dialog can use it. */
export const REPORT_MODULES = [
  { page: "/job-postings", module: "Job Postings" },
  { page: "/applicants", module: "Applications" },
  { page: "/interviews", module: "Interviews" },
  { page: "/offers", module: "Offers" },
  { page: "/employee-information", module: "Employee Information" },
  { page: "/employee-onboarding", module: "Employee Onboarding" },
  { page: "/performance", module: "Performance" },
  { page: "/training", module: "Training" },
  { page: "/attendance", module: "Attendance" },
] as const;

/** The Modules with an item on the Needs attention snapshot, which closes the report when any of them is held. */
export const ATTENTION_PAGES: readonly string[] = ["/applicants", "/interviews", "/offers", "/employee-information"];

/** The Module names whose sections a Staff member holding these pages gets, in print order. Needs attention is filed under Dashboard. */
export function reportModulesFor(pages: readonly string[]): string[] {
  const held: string[] = REPORT_MODULES.filter(({ page }) => pages.includes(page)).map(({ module }) => module);
  return pages.some((page) => ATTENTION_PAGES.includes(page)) ? [...held, "Dashboard"] : held;
}
