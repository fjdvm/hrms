import { composeAddress, isPlace } from "@/lib/employee-fields";
import { fieldLabel, viewDocuments, type DocumentFilter, type DocumentSort, type EmployeeDocument } from "@/lib/employee-view";
import { expect, it } from "vitest";
import { describeActivity, formatChangeValue, hiredTerms } from "@/lib/employee-view";
import { sectionPayload, validateSection } from "@/lib/employee-edit-form";

it("describes edits, automatic status changes and reveals, keeping redacted values as they are", () => {
  expect(describeActivity({ kind: "edit", field: "position", oldValue: "Cashier", newValue: "Supervisor" })).toBe("Position changed from Cashier to Supervisor");
  expect(describeActivity({ kind: "status", field: "status", oldValue: "Onboarding", newValue: "Probationary" })).toBe("Status changed from Onboarding to Probationary");
  expect(describeActivity({ kind: "edit", field: "tin", oldValue: "[redacted]", newValue: "[redacted]" })).toBe("TIN changed from [redacted] to [redacted]");
  expect(describeActivity({ kind: "reveal", field: "sss", oldValue: null, newValue: null })).toBe("Viewed SSS number");
  expect(formatChangeValue("monthlyPay", 15500)).toBe("₱15,500");
  expect(formatChangeValue("department", null)).toBe("—");
});

it("lists a Hired entry's terms and leaves out pay when it is hidden", () => {
  expect(hiredTerms({ position: "Cashier", branch: "Cainta", monthlyPay: 19000 })).toEqual(["Position: Cashier", "Branch: Cainta", "Monthly pay: ₱19,000"]);
  expect(hiredTerms({ position: "Cashier" })).toEqual(["Position: Cashier"]);
});

it("validates a section inline with the server's rules", () => {
  expect(validateSection("personal", { firstName: "", lastName: "", email: "x", mobile: "123", birthday: "2999-01-01" }, "2026-11-13")).toEqual({
    firstName: "First name is required.", lastName: "Last name is required.", email: "Enter a valid email address.", mobile: "Use 09XXXXXXXXX or +639XXXXXXXXX.", birthday: "Birthday can't be in the future." });
  expect(validateSection("contract", { monthlyPay: "0" }, "2026-11-13")).toHaveProperty("monthlyPay");
  expect(validateSection("emergencyContact", {}, "2026-11-13")).toEqual({ firstName: "First name is required.", lastName: "Last name is required." });
});

it("sends only changed fields, and every ID field when replacing government IDs", () => {
  expect(sectionPayload("employment", { position: "Lead", branch: "Cainta" }, { position: "Cashier", branch: "Cainta" })).toEqual({ position: "Lead" });
  expect(sectionPayload("contract", { monthlyPay: "16000" }, { monthlyPay: "15500" })).toEqual({ monthlyPay: 16000 });
  expect(sectionPayload("governmentIds", { sss: "1", tin: "" }, {})).toEqual({ sss: "1", philhealth: null, pagibigMid: null, tin: null });
});

it("composes a structured address, leaving out empty parts and a repeated Brgy.", () => {
  expect(composeAddress({ street: "12 Rizal St.", barangay: "Brgy. San Isidro", city: "Cainta", province: "Rizal", zip: "1900" })).toBe("12 Rizal St., Brgy. San Isidro, Cainta, Rizal 1900");
  expect(composeAddress({ street: null, barangay: null, city: "Cainta", province: "Rizal", zip: null })).toBe("Cainta, Rizal");
  expect(composeAddress({ street: null, barangay: null, city: null, province: null, zip: null })).toBeNull();
  expect(isPlace("Rizal", "Cainta")).toBe(true);
  expect(isPlace("Abra", "Cainta")).toBe(false);
});

it("filters and sorts documents: expiring soon within 30 days or past, missing values last, ties in checklist order", () => {
  const doc = (type: string, label: string, over: Partial<EmployeeDocument>) => ({ type, label, hint: "", fileName: null, uploadedAt: null, validUntil: null, viewUrl: null, status: "Submitted", ...over }) as EmployeeDocument;
  const docs = [
    doc("a", "Zeta", { uploadedAt: "2026-10-01 00:00:00+00", validUntil: "2027-06-01" }),
    doc("b", "alpha", { uploadedAt: "2026-11-01 00:00:00+00", validUntil: "2026-12-20" }),
    doc("c", "Beta", { status: "Not provided yet" }),
    doc("d", "Gamma", { uploadedAt: "2026-11-01 00:00:00+00", validUntil: "2026-11-01" }),
  ];
  const types = (f: DocumentFilter, s: DocumentSort) => viewDocuments(docs, f, s, "2026-12-03").map(d => d.type);
  expect(types("All", "default")).toEqual(["a", "b", "c", "d"]);
  expect(types("Submitted", "default")).toEqual(["a", "b", "d"]);
  expect(types("Missing", "default")).toEqual(["c"]);
  expect(types("Expiring soon", "default")).toEqual(["b", "d"]);
  expect(types("All", "name")).toEqual(["b", "c", "d", "a"]);
  expect(types("All", "uploaded")).toEqual(["b", "d", "a", "c"]);
  expect(types("All", "validUntil")).toEqual(["d", "b", "a", "c"]);
  expect(fieldLabel("document:nbi")).toBe("NBI clearance");
  expect(describeActivity({ kind: "reveal", field: "document:resume", oldValue: null, newValue: null })).toBe("Viewed Resume");
});
