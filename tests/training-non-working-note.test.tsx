// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditTrainingDialog } from "@/components/training/edit-training-dialog";
import { TrainingForm } from "@/components/training/training-form";
import type { TrainingDate } from "@/lib/company-calendar";

const actions = vi.hoisted(() => ({
  saveTraining: vi.fn(), updateTraining: vi.fn(), requestMaterialUpload: vi.fn(), confirmMaterialUpload: vi.fn(), deleteTrainingMaterial: vi.fn(),
}));
const lookup = vi.hoisted(() => ({ nonWorkingDayFor: vi.fn() }));
vi.mock("@/app/(hrms)/training/actions", () => actions);
vi.mock("@/app/(hrms)/training/date-actions", () => lookup);

const BONIFACIO: TrainingDate = { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" };
const EDSA: TrainingDate = { date: "2026-02-25", name: "EDSA Revolution Anniversary", type: "Holiday", kind: "Special working" };
const IMMACULATE: TrainingDate = { date: "2026-12-08", name: "Immaculate Conception", type: "Holiday", kind: "Special non-working" };
const INVENTORY: TrainingDate = { date: "2026-12-24", name: "Year-end inventory", type: "Closure", kind: null };
const CALENDAR: Record<string, TrainingDate> = Object.fromEntries([BONIFACIO, EDSA, IMMACULATE, INVENTORY].map((day) => [day.date, day]));
const NOTE = "30 Nov 2026 is Bonifacio Day (Regular holiday) on the Company calendar. You can still save this training.";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  lookup.nonWorkingDayFor.mockImplementation(async (date: string) => ({ ok: true, day: CALENDAR[date] ?? null }));
  actions.saveTraining.mockResolvedValue({});
  actions.updateTraining.mockResolvedValue({ result: { changed: true, rescheduled: false, notified: 0, needPrintedSchedule: 0 }, attempt: 1 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

/** A date input takes a value, not typed keys, in jsdom. */
const pick = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const note = () => screen.queryByRole("note");

describe("the New training form", () => {
  const form = () => render(<TrainingForm today="2026-11-01" />);
  const date = () => screen.getByLabelText(/^Date/);

  it("shows the amber note under the date row when the date is a holiday, and drops it when the date changes", async () => {
    form();
    expect(note()).toBeNull();

    pick(date(), "2026-11-30");
    expect((await screen.findByRole("note")).textContent).toBe(NOTE);
    pick(date(), "2026-12-01");
    await waitFor(() => expect(note()).toBeNull());
    pick(date(), "2026-12-08");
    expect((await screen.findByRole("note")).textContent).toBe("8 Dec 2026 is Immaculate Conception (Special non-working holiday) on the Company calendar. You can still save this training.");
  });

  it("names a Closure, and shows no note on a normal day or on a Special working day", async () => {
    form();
    pick(date(), "2026-12-24");
    expect((await screen.findByRole("note")).textContent).toContain("24 Dec 2026 is Year-end inventory (Closure) on the Company calendar.");

    pick(date(), "2026-02-25");
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenLastCalledWith("2026-02-25"));
    await waitFor(() => expect(note()).toBeNull());
    pick(date(), "2026-12-02");
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenLastCalledWith("2026-12-02"));
    expect(note()).toBeNull();
  });

  it("puts the note in the Schedule card between the date and time row and the Mode choice, and renders nothing when there is none", async () => {
    form();
    expect(document.querySelector('[role="note"]')).toBeNull();
    pick(date(), "2026-11-30");
    const shown = await screen.findByRole("note");

    const row = date().closest("div.sm\\:flex-row") as HTMLElement;
    expect(row.nextElementSibling).toBe(shown);
    expect(shown.nextElementSibling?.tagName).toBe("FIELDSET");
    expect(shown.className).toContain("bg-[#fdf1d8]");
    expect(shown.className).toContain("text-[#8a5a00]");
  });

  it("never blocks the save: with the note showing the form still saves, with the date it was given", async () => {
    form();
    await userEvent.type(screen.getByLabelText(/^Title/), "Food safety refresher");
    await userEvent.type(screen.getByLabelText(/^Trainer/), "QA Manager");
    await userEvent.type(screen.getByLabelText(/^Description/), "Safe handling");
    pick(date(), "2026-11-30");
    pick(screen.getByLabelText(/^Start time/), "09:00");
    pick(screen.getByLabelText(/^End time/), "11:00");
    await userEvent.type(screen.getByLabelText(/^Venue/), "Main kitchen");
    await screen.findByRole("note");

    const save = screen.getByRole("button", { name: "Save training" }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    await userEvent.click(save);

    await waitFor(() => expect(actions.saveTraining).toHaveBeenCalledTimes(1));
    const data = actions.saveTraining.mock.calls[0][1] as FormData;
    expect(data.get("date")).toBe("2026-11-30");
    expect(data.get("title")).toBe("Food safety refresher");
  });

  it("shows no note when the lookup fails, when the date is cleared, and keeps the form usable", async () => {
    lookup.nonWorkingDayFor.mockResolvedValue({ ok: false });
    form();
    pick(date(), "2026-11-30");
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenCalledWith("2026-11-30"));
    expect(note()).toBeNull();

    lookup.nonWorkingDayFor.mockRejectedValue(new Error("network"));
    pick(date(), "2026-12-08");
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenCalledWith("2026-12-08"));
    expect(note()).toBeNull();
    lookup.nonWorkingDayFor.mockClear();
    pick(date(), "");
    expect(lookup.nonWorkingDayFor).not.toHaveBeenCalled();
  });

  it("shows only the answer for the date now in the field, even when an earlier answer arrives later", async () => {
    let answerFirst!: (value: unknown) => void;
    lookup.nonWorkingDayFor.mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }));
    form();
    pick(date(), "2026-11-30"); // slow: Bonifacio Day
    pick(date(), "2026-12-02"); // fast: a normal day
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenCalledTimes(2));

    await act(async () => { answerFirst({ ok: true, day: BONIFACIO }); });

    expect(note()).toBeNull();
  });

  it("asks only when the date changes: no request for an empty form, none while other fields change", async () => {
    form();
    await userEvent.type(screen.getByLabelText(/^Title/), "Food safety");
    expect(lookup.nonWorkingDayFor).not.toHaveBeenCalled();
    pick(date(), "2026-11-30");
    await screen.findByRole("note");
    await userEvent.type(screen.getByLabelText(/^Trainer/), "QA Manager");
    expect(lookup.nonWorkingDayFor).toHaveBeenCalledTimes(1);
  });
});

describe("the Edit training dialog", () => {
  const base = { title: "POS and cash handling", trainer: "HR", description: "Count cash.", objectives: "", date: "2026-12-02", startTime: "14:00", endTime: "16:00", mode: "Online" as const, location: "https://meet.example.test/pos", rescheduledFrom: null };
  const edit = async (training = base, lockedResults = 0) => {
    render(<EditTrainingDialog trainingId={7} training={training} assigned={[]} lockedResults={lockedResults} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByLabelText(/^Title/);
  };
  const date = () => screen.getByLabelText(/^Date/);

  it("asks nothing while the dialog is closed", () => {
    render(<EditTrainingDialog trainingId={7} training={{ ...base, date: "2026-11-30" }} assigned={[]} />);
    expect(lookup.nonWorkingDayFor).not.toHaveBeenCalled();
  });

  it("shows the note when the date is a holiday as it opens and as the date changes, and none on a normal day", async () => {
    await edit({ ...base, date: "2026-11-30" });
    expect((await screen.findByRole("note")).textContent).toBe(NOTE);

    pick(date(), "2026-12-02");
    await waitFor(() => expect(note()).toBeNull());
    pick(date(), "2026-12-24");
    expect((await screen.findByRole("note")).textContent).toContain("Year-end inventory (Closure)");
    pick(date(), "2026-02-25");
    await waitFor(() => expect(lookup.nonWorkingDayFor).toHaveBeenLastCalledWith("2026-02-25"));
    await waitFor(() => expect(note()).toBeNull());
  });

  it("puts the note under the date row, before the Mode choice", async () => {
    await edit({ ...base, date: "2026-11-30" });
    const shown = await screen.findByRole("note");

    expect(date().closest("div.sm\\:flex-row")?.nextElementSibling).toBe(shown);
    expect(shown.nextElementSibling?.tagName).toBe("FIELDSET");
  });

  it("still saves with the note showing", async () => {
    await edit();
    pick(date(), "2026-11-30");
    await screen.findByRole("note");

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(actions.updateTraining).toHaveBeenCalledTimes(1));
    expect((actions.updateTraining.mock.calls[0][2] as FormData).get("date")).toBe("2026-11-30");
  });

  it("looks nothing up and shows no note when the date is locked by recorded results", async () => {
    await edit({ ...base, date: "2026-11-30" }, 2);

    expect(lookup.nonWorkingDayFor).not.toHaveBeenCalled();
    expect(screen.queryByText(/Company calendar/)).toBeNull();
  });
});
