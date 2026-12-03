// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WorkSchedulePicker } from "@/components/hiring/work-schedule-picker";

afterEach(cleanup);

const submitted = (container: HTMLElement) =>
  Object.fromEntries(["workDays", "shiftStart", "shiftEnd"].map((name) => [name, (container.querySelector(`[name="${name}"]`) as HTMLInputElement).value]));

it("shows the three presets and no day chips until Custom is chosen", () => {
  render(<WorkSchedulePicker value={null} />);
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Mon–Fri", "Mon–Sat", "Custom"]);
  expect(screen.queryByRole("group", { name: "Working days" })).toBeNull();
  expect(screen.queryByText("Every day")).toBeNull();
});

it("fills the days from a preset and the two times, ready to submit", () => {
  const { container } = render(<WorkSchedulePicker value={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Mon–Sat" }));
  fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "06:00" } });
  fireEvent.change(screen.getByLabelText("End time"), { target: { value: "14:00" } });
  expect(submitted(container)).toEqual({ workDays: "1,2,3,4,5,6", shiftStart: "06:00", shiftEnd: "14:00" });
  expect(screen.getByRole("button", { name: "Mon–Sat" }).getAttribute("aria-pressed")).toBe("true");
});

it("shows the Mon–Sun chips under Custom and submits the days ticked", () => {
  const { container } = render(<WorkSchedulePicker value={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Custom" }));
  const days = screen.getByRole("group", { name: "Working days" });
  expect(days.textContent).toBe("MonTueWedThuFriSatSun");
  fireEvent.click(screen.getByRole("button", { name: "Wed" }));
  fireEvent.click(screen.getByRole("button", { name: "Mon" }));
  expect(submitted(container).workDays).toBe("1,3");
});

it("starts from a saved schedule, opening Custom for days that are no preset, and shows each error", () => {
  const { container } = render(<WorkSchedulePicker value={{ days: [1, 3], start: "09:00", end: "17:00" }} errors={{ shiftEnd: "The end time must be after the start time." }} />);
  expect(screen.getByRole("button", { name: "Custom" }).getAttribute("aria-pressed")).toBe("true");
  expect(submitted(container)).toEqual({ workDays: "1,3", shiftStart: "09:00", shiftEnd: "17:00" });
  expect(screen.getByRole("alert").textContent).toBe("The end time must be after the start time.");
});
