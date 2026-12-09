// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ScheduleInterview } from "@/components/hiring/schedule-interview";
import { EditTrainingDialog } from "@/components/training/edit-training-dialog";
import { TrainingForm } from "@/components/training/training-form";

const actions = vi.hoisted(() => ({ saveInterview: vi.fn(), saveTraining: vi.fn(), updateTraining: vi.fn(), requestMaterialUpload: vi.fn(), confirmMaterialUpload: vi.fn(), deleteTrainingMaterial: vi.fn() }));
vi.mock("@/app/(hrms)/applicants/[id]/actions", () => ({ saveInterview: actions.saveInterview, interviewerLoads: vi.fn().mockResolvedValue({}) }));
vi.mock("@/app/(hrms)/training/actions", () => actions);
vi.mock("@/app/(hrms)/training/date-actions", () => ({ nonWorkingDayFor: vi.fn().mockResolvedValue({ ok: true, day: null }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  (Element.prototype as unknown as { hasPointerCapture: () => boolean }).hasPointerCapture = () => false;
  (Element.prototype as unknown as { releasePointerCapture: () => void }).releasePointerCapture = () => {};
  actions.saveTraining.mockResolvedValue({});
  actions.updateTraining.mockResolvedValue({ result: { changed: true, rescheduled: false, notified: 0, needPrintedSchedule: 0 }, attempt: 1 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const pick = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const duration = () => screen.getByRole("combobox", { name: "Duration" });
const choose = async (name: string) => { await userEvent.click(duration()); await userEvent.click(await screen.findByRole("option", { name })); };
const endsText = () => screen.queryByText(/^Ends /)?.textContent;

const interviewers = [{ id: "s1", name: "Liza Bautista", colour: "#2563eb" }];
const booked = { id: 7, startsAt: new Date("2030-01-15T06:15:00Z"), endsAt: new Date("2030-01-15T06:45:00Z"), type: "Online" as const, interviewerName: "Liza Bautista", location: "", interviewerId: "s1", meetingLink: "https://meet.google.com/xqp-rtke-vbn", mapLink: null, province: null, city: null, address: null, privateNotes: null, score: null, result: null, resultEmailAt: null };
async function openInterview(interview?: typeof booked) {
  render(<ScheduleInterview applicationId={1} stage="Interview" interview={interview} applicantName="Ben Torres" applicantEmail="ben@example.com" jobTitle="Production Staff" location="Main kitchen" interviewers={interviewers} label="Schedule interview" today="2026-11-12" />);
  await userEvent.click(screen.getByRole("button", { name: /Schedule interview/ }));
}

describe("Schedule interview", () => {
  it("defaults to 1 h and shows the end once a start is picked, following start and duration changes", async () => {
    await openInterview();
    expect(duration().textContent).toBe("1 h");
    expect(endsText()).toBeUndefined();
    pick(screen.getByLabelText("Start time"), "14:00");
    expect(endsText()).toBe("Ends 3:00 PM");
    await choose("1.5 h");
    expect(endsText()).toBe("Ends 3:30 PM");
    pick(screen.getByLabelText("Start time"), "09:15");
    expect(endsText()).toBe("Ends 10:45 AM");
  });

  it("opens an existing interview with its duration matched", async () => {
    await openInterview(booked);
    expect(duration().textContent).toBe("30 min");
    expect(endsText()).toBe("Ends 2:45 PM");
    expect((screen.getByLabelText("Start time") as HTMLInputElement).value).toBe("14:15");
  });

  it("opens an unlisted duration as Custom end time with the end input filled", async () => {
    await openInterview({ ...booked, endsAt: new Date("2030-01-15T06:55:00Z") });
    expect(duration().textContent).toBe("Custom end time");
    expect((screen.getByLabelText("End time") as HTMLInputElement).value).toBe("14:55");
  });

  it("Custom end time reveals an end input, keeps it when the start moves, and refuses an end that is not after the start", async () => {
    await openInterview();
    pick(screen.getByLabelText("Start time"), "14:00");
    await choose("Custom end time");
    pick(screen.getByLabelText("End time"), "15:20");
    expect(endsText()).toBe("Ends 3:20 PM");
    pick(screen.getByLabelText("Start time"), "13:00");
    expect((screen.getByLabelText("End time") as HTMLInputElement).value).toBe("15:20");
    pick(screen.getByLabelText("End time"), "12:00");
    await userEvent.click(screen.getByRole("button", { name: "Schedule & send invite" }));
    expect((await screen.findAllByRole("alert")).map((alert) => alert.textContent)).toContain("End time must be after the start.");
    expect(actions.saveInterview).not.toHaveBeenCalled();
  });

  it("a listed duration that ends after 5 PM is refused with the existing message", async () => {
    await openInterview();
    pick(screen.getByLabelText("Start time"), "16:30");
    expect(endsText()).toBe("Ends 5:30 PM");
    await userEvent.click(screen.getByRole("button", { name: "Schedule & send invite" }));
    expect((await screen.findAllByRole("alert")).map((alert) => alert.textContent)).toContain("End time must be 5 PM or earlier.");
  });
});

describe("New training", () => {
  const fill = async () => {
    render(<TrainingForm today="2026-11-01" />);
    await userEvent.type(screen.getByLabelText(/^Title/), "Food safety");
    await userEvent.type(screen.getByLabelText(/^Trainer/), "HR");
    await userEvent.type(screen.getByLabelText(/^Description/), "Safe handling");
    pick(screen.getByLabelText(/^Date/), "2026-12-01");
    await userEvent.type(screen.getByLabelText(/^Venue/), "Main kitchen");
  };
  const endTime = () => (document.querySelector('input[name="endTime"]') as HTMLInputElement).value;

  it("defaults to 2 h, shows the end and submits it as the end time", async () => {
    await fill();
    expect(duration().textContent).toBe("2 h");
    pick(screen.getByLabelText(/^Start time/), "09:00");
    expect(endsText()).toBe("Ends 11:00 AM");
    expect(endTime()).toBe("11:00");
    await choose("45 min");
    expect(endsText()).toBe("Ends 9:45 AM");
    expect(endTime()).toBe("09:45");
    const save = screen.getByRole("button", { name: "Save training" }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
  });

  it("refuses an end past midnight with a clear message and does not let it save", async () => {
    await fill();
    pick(screen.getByLabelText(/^Start time/), "23:00");
    expect((await screen.findByRole("alert")).textContent).toBe("2 h from 11:00 PM would end after midnight. Choose an earlier start or a shorter duration.");
    expect(endTime()).toBe("");
    expect((screen.getByRole("button", { name: "Save training" }) as HTMLButtonElement).disabled).toBe(true);
    await choose("30 min");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(endTime()).toBe("23:30");
  });

  it("Custom end time takes a typed end", async () => {
    await fill();
    pick(screen.getByLabelText(/^Start time/), "09:00");
    await choose("Custom end time");
    pick(screen.getByLabelText("End time"), "12:20");
    expect(endTime()).toBe("12:20");
    expect(endsText()).toBe("Ends 12:20 PM");
  });
});

describe("Edit training", () => {
  const training = { title: "POS", trainer: "HR", description: "Count cash.", objectives: "", date: "2099-11-20", startTime: "14:00", endTime: "16:00", mode: "Online" as const, location: "https://meet.example.test/pos", rescheduledFrom: null };
  const open = async (overrides = {}) => {
    render(<EditTrainingDialog trainingId={7} training={{ ...training, ...overrides }} assigned={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByLabelText(/^Title/);
  };

  it("opens with the saved duration matched and moves the end with the start", async () => {
    await open();
    expect(duration().textContent).toBe("2 h");
    expect(endsText()).toBe("Ends 4:00 PM");
    pick(screen.getByLabelText(/^Start time/), "10:00");
    expect(endsText()).toBe("Ends 12:00 PM");
  });

  it("opens an unlisted duration as Custom end time", async () => {
    await open({ endTime: "16:20" });
    expect(duration().textContent).toBe("Custom end time");
    expect((screen.getByLabelText("End time") as HTMLInputElement).value).toBe("16:20");
  });

  it("submits the new end time", async () => {
    await open();
    await choose("1 h");
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(actions.updateTraining).toHaveBeenCalled());
    const data = actions.updateTraining.mock.calls[0][2] as FormData;
    expect([data.get("startTime"), data.get("endTime")]).toEqual(["14:00", "15:00"]);
  });
});
