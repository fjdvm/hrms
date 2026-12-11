import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ onboarding: vi.fn(), fail: false }));
vi.mock("@/lib/portal/staff", () => ({ requireModule: async () => {} }));
vi.mock("@/lib/portal/employees", () => ({ employeesForRequest: async () => ({ onboarding: async (...args: unknown[]) => { if (state.fail) throw new (await import("@/lib/employees")).EmployeeError("unavailable"); return state.onboarding(...args); } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Page from "@/app/(hrms)/employee-onboarding/page";

const row = (over: Record<string, unknown>) => ({ id: 1, employeeNumber: "BR-EMP-0058", name: "Ellaine Torres", initials: "ET", position: "Branch Cashier", branch: "Cainta branch",
  startDate: "2026-11-10", workEmail: "ellaine.torres@brenraphaels.ph", accountState: "Not requested", requestReference: null, requestStatus: null, overdue: false,
  becomesActiveOn: null, actions: ["request", "no-account-needed"], requestedAt: null, accountCreatedAt: null, accountCreatedBy: null, declined: null, ...over });
const rows = [
  row({}),
  row({ id: 3, employeeNumber: "BR-EMP-0057", name: "Rafael Santiago", accountState: "Requested", requestReference: "RQ-0003", requestStatus: "requested", requestedAt: "2026-11-12T03:00:00Z", workEmail: "rafael.santiago@brenraphaels.ph", actions: ["remind", "cancel"] }),
  row({ id: 4, employeeNumber: "BR-EMP-0056", name: "Angelica Ramos", accountState: "Account created", requestReference: "RQ-0002", requestStatus: "account_created", accountCreatedAt: "2026-11-05T03:00:00Z", accountCreatedBy: "Admin", actions: [] }),
  row({ id: 5, employeeNumber: "BR-EMP-0055", name: "Paolo Garcia", accountState: "Account created", becomesActiveOn: "2026-12-01", actions: [] }),
];
const listing = (list: unknown[], canAct = true) => ({ rows: list, counts: { all: 4, needsAccount: 2, requested: 1, accountCreated: 1, noAccountNeeded: 0 },
  summary: { needsAccount: 2, requested: 1, accountCreated: 1 }, canAct, positions: ["Branch Cashier", "Production Staff"] });

async function html(params: Record<string, string> = {}) {
  const stream = await renderToReadableStream(await Page({ searchParams: Promise.resolve(params) } as never), { onError: () => {} });
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}
beforeEach(() => { state.onboarding.mockReset(); state.fail = false; });

it("shows the title, summary line, three cards, tabs with counts, search, table and footnote", async () => {
  state.onboarding.mockResolvedValue(listing(rows));
  const page = await html();
  expect(page).toContain("Onboarding");
  expect(page).toContain("4 new hires · 2 need a user account");
  expect(page).toContain("Needs account");
  expect(page).toContain("Requested, waiting for admin");
  for (const [tab, count] of [["All", 4], ["Needs account", 2], ["Requested", 1], ["Account created", 1], ["No account needed", 0]] as const)
    expect(page).toMatch(new RegExp(`>${tab}(<!-- -->)? <span[^>]*>${count}</span>`));
  expect(page).toContain("/employee-onboarding?status=needs-account");
  expect(page).toContain("Search new hires");
  expect(page).toContain("BR-EMP-0058");
  expect(page).toContain("10 Nov 2026");
  expect(page).toContain("ellaine.torres@brenraphaels.ph");
  expect(page).toContain('aria-label="Open Ellaine Torres"');
  expect(page).toContain("sends the new hire’s details to the admin portal");
  expect(page).not.toContain(">Action<"); // no Action column: clicking the row opens its request or actions
  expect(page).not.toContain("Actions for");
  expect(page).not.toContain("Set as Active");
  expect(state.onboarding).toHaveBeenCalledWith({ state: undefined, search: undefined });
});

it("describes each account state: not requested, requested with sent date, created with date and who, and starts on a date", async () => {
  state.onboarding.mockResolvedValue(listing(rows));
  const page = await html();
  expect(page).toContain("No account yet");
  expect(page).toContain("Sent 12 Nov · waiting for admin");
  expect(page).toContain('aria-label="Open Rafael Santiago"');
  expect(page).toContain('aria-label="Open Angelica Ramos"');
  expect(page).toContain("Created 5 Nov by Admin");
  expect(page).toContain("Starts on 1 Dec 2026");
  expect(page).toContain(`id="employee-3"`); // the notification link /employee-onboarding#employee-3 lands on the person's row

  // an account that exists, waiting only for the start date, has no button at all and its row opens nothing
  const paolo = page.slice(page.indexOf("Paolo Garcia"));
  expect(paolo.slice(0, paolo.indexOf("</tr>"))).not.toContain("<button");
  expect(page).not.toContain('aria-label="Open Paolo Garcia"');
});

it("is read-only for holders without an acting role: no action buttons", async () => {
  state.onboarding.mockResolvedValue(listing(rows.map((r) => ({ ...r, actions: [] })), false));
  const page = await html();
  expect(page).toContain("Ellaine Torres");
  expect(page).not.toContain("Request user account</button>");
  expect(page).not.toContain('aria-label="Open');
});

it("passes the tab and search from the URL and says when nothing matches", async () => {
  state.onboarding.mockResolvedValue(listing([]));
  const page = await html({ status: "requested", q: "zzz" });
  expect(state.onboarding).toHaveBeenCalledWith({ state: "Requested", search: "zzz" });
  expect(page).toContain("No new hires match these filters.");
  expect(page).toContain("Clear filters");
  await html({ status: "bogus" });
  expect(state.onboarding).toHaveBeenLastCalledWith({ state: undefined, search: undefined });
});

it("shows a friendly empty state when nobody is onboarding", async () => {
  state.onboarding.mockResolvedValue(listing([]));
  const page = await html();
  expect(page).toContain("No one is onboarding right now.");
  expect(page).not.toContain("Clear filters");
});

it("shows an alert, not a crash, when the new hires cannot load", async () => {
  state.fail = true;
  const page = await html();
  expect(page).toContain("The new hires could not be loaded");
  expect(page).toContain('role="alert"');
});

it("opens each row's actions from the row, including Undo once marked, with its tab count", async () => {
  state.onboarding.mockResolvedValue({ ...listing([row({}), row({ id: 6, employeeNumber: "BR-EMP-0054", name: "Mario Cruz", accountState: "No account needed", actions: ["undo-no-account-needed"] })]),
    counts: { all: 2, needsAccount: 1, requested: 0, accountCreated: 0, noAccountNeeded: 1 } });
  const page = await html();
  expect(page).toMatch(/>No account needed(<!-- -->)? <span[^>]*>1<\/span>/);
  expect(page).toContain("/employee-onboarding?status=no-account-needed");
  expect(page).toContain('aria-label="Open Ellaine Torres"');
  expect(page).toContain('aria-label="Open Mario Cruz"');
  expect(page).not.toContain(">No account needed</button>"); // the buttons live in the modal, not the row
  expect(page).toContain("No login required");
});

it("shows a declined request on a Not requested row with a link to it, and Request user account still available", async () => {
  state.onboarding.mockResolvedValue(listing([row({ declined: { reference: "RQ-0007", at: "2026-11-12T08:00:00Z" } })]));
  const page = await html();
  expect(page).toContain("Not requested");
  expect(page).toMatch(/Declined 12 Nov · no account yet/);
  expect(page).toContain("View declined request");
  expect(page).toContain('aria-label="Open Ellaine Torres"');
});

it("shows a checkbox only on hires who still need an account, with a header checkbox, to Staff who may act", async () => {
  state.onboarding.mockResolvedValue(listing(rows));
  const page = await html();
  expect(page).toContain('aria-label="Select all new hires that need an account"');
  expect(page).toContain('aria-label="Select Ellaine Torres"');
  for (const name of ["Rafael Santiago", "Angelica Ramos", "Paolo Garcia"]) expect(page).not.toContain(`aria-label="Select ${name}"`);
  expect(page).not.toContain("selected</span>"); // the bar only appears once someone is picked
});

it("shows no checkboxes, header checkbox or selection bar to Staff who cannot act", async () => {
  state.onboarding.mockResolvedValue(listing(rows.map((r) => ({ ...r, actions: [] })), false));
  const page = await html();
  expect(page).not.toContain('type="button" role="checkbox"');
  expect(page).not.toContain("Select all new hires");
  expect(page).not.toContain("Selected new hires");
});

it("passes the Position from the URL, lists every position and keeps it in the links", async () => {
  state.onboarding.mockResolvedValue(listing([row({})]));
  const page = await html({ position: "Branch Cashier", status: "needs-account" });
  expect(state.onboarding).toHaveBeenCalledWith({ state: "Not requested", search: undefined, position: "Branch Cashier" });
  expect(page).toContain("Position:");
  expect(page).toContain("Branch Cashier");
  expect(page).toContain("/employee-onboarding?position=Branch+Cashier");
  expect(page).toContain("status=needs-account&amp;position=Branch+Cashier");
  await html({ position: "   " });
  expect(state.onboarding).toHaveBeenLastCalledWith({ state: undefined, search: undefined, position: undefined });
});
