// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JobPostingForm } from "@/components/job-postings/job-posting-form";
import type { JobTemplate } from "@/lib/job-postings";

const ROLES = ["Cashier", "General Manager", "Head Cook"];
const drafter = vi.hoisted(() => ({ draftJobDescription: vi.fn(), jobDraftStatus: vi.fn() }));
vi.mock("@/app/(hrms)/job-postings/draft-actions", () => drafter);

let action: ReturnType<typeof vi.fn>;
let addRole: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  (Element.prototype as unknown as { hasPointerCapture: () => boolean }).hasPointerCapture = () => false;
  (Element.prototype as unknown as { releasePointerCapture: () => void }).releasePointerCapture = () => {};
  action = vi.fn(async () => ({}));
  addRole = vi.fn(async (name: string) => ({ ok: true as const, role: name.trim() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const renderForm = (props: Record<string, unknown> = {}) =>
  render(<JobPostingForm action={action as never} isNew templates={[]} roles={ROLES} addRole={addRole as never} {...props} />);
const titleValue = () => (document.querySelector('input[name="title"]') as HTMLInputElement).value;
const trigger = () => screen.getByRole("combobox", { name: "Job title" });

async function open() {
  await userEvent.click(trigger());
  return screen.findAllByRole("option");
}

describe("Job title role dropdown", () => {
  it("lists the roles with Add a new role… last, and sends the chosen role as the title", async () => {
    renderForm();
    const options = await open();
    expect(options.map((option) => option.textContent?.trim())).toEqual([...ROLES, "Add a new role…"]);
    await userEvent.click(screen.getByRole("option", { name: "Head Cook" }));
    expect(titleValue()).toBe("Head Cook");
    expect(trigger().textContent).toContain("Head Cook");
  });

  it("starts empty on a new posting, with no free text field", () => {
    renderForm();
    expect(titleValue()).toBe("");
    expect(screen.queryByRole("textbox", { name: /job title/i })).toBeNull();
  });

  it("preselects the title of a posting even when it is not in the list", async () => {
    renderForm({ posting: { id: "p1", title: "Night Watchman" } });
    expect(titleValue()).toBe("Night Watchman");
    expect(trigger().textContent).toContain("Night Watchman");
    const options = await open();
    expect(options.map((option) => option.textContent)).toContain("Night Watchman");
  });

  it("matches the posting's title to the list ignoring case and extra spaces", async () => {
    renderForm({ posting: { id: "p1", title: "head  cook" } });
    await open();
    expect(screen.getAllByRole("option").filter((option) => /head cook/i.test(option.textContent ?? ""))).toHaveLength(1);
  });

  it("adds a valid new role, selects it and sends it", async () => {
    renderForm();
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Add a new role…" }));
    await userEvent.type(screen.getByRole("textbox", { name: "New role" }), "Production Supervisor");
    await userEvent.click(screen.getByRole("button", { name: "Add role" }));
    await waitFor(() => expect(titleValue()).toBe("Production Supervisor"));
    expect(addRole).toHaveBeenCalledWith("Production Supervisor");
    expect(screen.queryByRole("textbox", { name: "New role" })).toBeNull();
    expect(trigger().textContent).toContain("Production Supervisor");
  });

  it("shows the refusal for an invalid or excluded role and keeps the title as it was", async () => {
    addRole.mockResolvedValue({ ok: false, error: "That role can't be used for a Job Posting." });
    renderForm({ posting: { id: "p1", title: "Cashier" } });
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Add a new role…" }));
    await userEvent.type(screen.getByRole("textbox", { name: "New role" }), "CEO{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("That role can't be used for a Job Posting.");
    expect(titleValue()).toBe("Cashier");
  });

  it("cancels adding without changing the title", async () => {
    renderForm({ posting: { id: "p1", title: "Cashier" } });
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Add a new role…" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "New role" })).toBeNull();
    expect(titleValue()).toBe("Cashier");
  });

  it("picking a Template still fills the form and sets the title", async () => {
    const template = { id: "t1", name: "Cook", title: "Head Cook", department: "Kitchen", employmentType: "Full-time", location: "Cainta", description: "Run the line.", requirements: "", responsibilities: [], benefits: [], requiredDocuments: [], screeningCriteria: [], salaryFrom: null, salaryTo: null, workSchedule: null, openings: null, updatedAt: new Date() } as JobTemplate;
    renderForm({ templates: [template] });
    await userEvent.click(screen.getByRole("button", { name: /Templates \(1\)/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Head Cook/ }));
    expect(titleValue()).toBe("Head Cook");
    expect((document.getElementById("department") as HTMLInputElement).value).toBe("Kitchen");
  });

  it("sends the chosen role to the Job description drafter", async () => {
    drafter.jobDraftStatus.mockResolvedValue({ enabled: true, draftsLeft: 17, limit: 20 });
    drafter.draftJobDescription.mockResolvedValue({ ok: false, kind: "ai", draftsLeft: 16, failure: { reason: "unavailable" } });
    renderForm({ canDraftWithAi: true });
    expect((screen.getByRole("button", { name: "Draft with AI" }) as HTMLButtonElement).disabled).toBe(true);
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Head Cook" }));
    await userEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("17 of 20 drafts left today");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "What should this posting say?" }), "Free meals");
    await userEvent.click(within(dialog).getByRole("button", { name: "Generate draft" }));
    await waitFor(() => expect(drafter.draftJobDescription).toHaveBeenCalledWith(expect.objectContaining({ title: "Head Cook" })));
  });

  it("without a role list it stays a plain text field", () => {
    renderForm({ roles: undefined, addRole: undefined });
    expect(screen.getByRole("textbox", { name: /job title/i })).toBeTruthy();
  });
});

describe("Location by role", () => {
  const location = () => document.querySelector('[name="location"]') as HTMLElement;

  it("is a POS branch dropdown for a POS role, and a dropdown of every open workplace with Custom for any other role", async () => {
    renderForm({ workplaces: ["Antipolo Store Branch", "Cainta Bazaar"], sites: ["Main Kitchen", "Antipolo Store Branch", "Cainta Bazaar"] });
    const labels = () => [...(location() as HTMLSelectElement).options].map((option) => option.textContent);
    expect(location().tagName).toBe("SELECT");
    expect(labels()).toEqual(["Choose a location", "Main Kitchen", "Antipolo Store Branch", "Cainta Bazaar", "Custom…"]);
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Cashier" }));
    expect(labels()).toEqual(["Select a POS branch", "Antipolo Store Branch", "Cainta Bazaar"]);
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Head Cook" }));
    expect(labels()).toEqual(["Choose a location", "Main Kitchen", "Antipolo Store Branch", "Cainta Bazaar", "Custom…"]);
    await userEvent.selectOptions(location() as HTMLSelectElement, "Custom…");
    await userEvent.type(document.querySelector('input[name="location"]') as HTMLInputElement, "Commissary, Cainta");
    expect((document.querySelector('input[name="location"]') as HTMLInputElement).value).toBe("Commissary, Cainta");
    await open();
    await userEvent.click(screen.getByRole("option", { name: "General Manager" }));
    expect(location().tagName).toBe("SELECT");
  });

});
