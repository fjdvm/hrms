// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BirthdayCheckNote } from "@/components/hiring/birthday-check-note";
import { RehireNotice } from "@/components/employees/rehire-links";

afterEach(cleanup);
const old = { id: 1, employeeNumber: "BR-EMP-0001", position: "Cashier", startDate: "2024-01-06" };
const fresh = { id: 9, employeeNumber: "BR-EMP-0009", position: "Cashier", startDate: "2026-12-01" };

it("says a matching birthday strengthens the flag, and a different one is information only, without showing any date", () => {
  render(<BirthdayCheckNote check="match" />);
  expect(screen.getByRole("status").textContent).toMatch(/matches the former employee/);
  cleanup();
  render(<BirthdayCheckNote check="differs" />);
  expect(screen.getByRole("status").textContent).toMatch(/differs.*information only and does not stop the offer/);
  expect(document.body.textContent).not.toMatch(/\d{4}/);
});

it("links a rehired record to the previous one, and the old record to the newer ones", () => {
  render(<RehireNotice links={{ previous: old, rehired: [] }} />);
  expect(screen.getByRole("link", { name: /BR-EMP-0001/ }).getAttribute("href")).toBe("/employee-information/1");
  expect(screen.getByText(/Previous employee record/)).toBeTruthy();
  cleanup();
  render(<RehireNotice links={{ previous: null, rehired: [fresh] }} />);
  expect(screen.getByRole("link", { name: /BR-EMP-0009/ }).getAttribute("href")).toBe("/employee-information/9");
  expect(screen.getByText(/Hired again as/)).toBeTruthy();
});

it("renders nothing for a person who was never rehired", () => {
  const { container } = render(<RehireNotice links={{ previous: null, rehired: [] }} />);
  expect(container.textContent).toBe("");
});
