import { expect, it } from "vitest";
import { formatId, formatIdAsTyped, idDigits, idProblem, ID_KINDS } from "@/lib/government-ids";
import { sectionPayload, validateSection } from "@/lib/employee-edit-form";

it("shows each number in its own format: SSS 2-7-1, PhilHealth 2-9-1, Pag-IBIG MID 4-4-4, TIN 3-3-3 or 3-3-3-3", () => {
  expect(formatId("sss", "3412345678")).toBe("34-1234567-8");
  expect(formatId("philhealth", "123456789012")).toBe("12-345678901-2");
  expect(formatId("pagibigMid", "123456789012")).toBe("1234-5678-9012");
  expect(formatId("tin", "123456789")).toBe("123-456-789");
  expect(formatId("tin", "123456789012")).toBe("123-456-789-012");
  expect(formatId("sss", "34-1234567-8")).toBe("34-1234567-8"); // already dashed stays the same
});

it("a number saved earlier that is not clean digits of the right length displays exactly as saved", () => {
  for (const [kind, value] of [["sss", "34 1234567 8"], ["sss", "SSS-1234"], ["philhealth", "12345"], ["tin", "1234567890"], ["sss", "１２３４５６７８９０"], ["tin", "n/a"]] as const) {
    expect(formatId(kind, value), `${kind} ${value}`).toBe(value === "34 1234567 8" ? "34-1234567-8" : value);
  }
});

it("dashes appear as the digits are typed, and a pasted number with dashes or spaces keeps its digits", () => {
  expect(formatIdAsTyped("sss", "")).toBe("");
  expect(formatIdAsTyped("sss", "3")).toBe("3");
  expect(formatIdAsTyped("sss", "34")).toBe("34");
  expect(formatIdAsTyped("sss", "341")).toBe("34-1");
  expect(formatIdAsTyped("sss", "34123456")).toBe("34-123456");
  expect(formatIdAsTyped("sss", "3412345678")).toBe("34-1234567-8");
  expect(formatIdAsTyped("pagibigMid", "12345")).toBe("1234-5");
  expect(formatIdAsTyped("tin", "123456789012")).toBe("123-456-789-012");
  expect(formatIdAsTyped("philhealth", "12-345678901-2")).toBe("12-345678901-2");
  expect(formatIdAsTyped("pagibigMid", "1234 5678 9012")).toBe("1234-5678-9012");
  expect(formatIdAsTyped("sss", "34-")).toBe("34"); // backspacing over an automatic dash
});

it("typing a letter or symbol leaves the entry as typed so it can be refused, never stripped", () => {
  expect(formatIdAsTyped("sss", "34a")).toBe("34a");
  expect(formatIdAsTyped("tin", "123.456")).toBe("123.456");
});

it("refuses letters and symbols with a clear message, and a wrong digit count with the count it needs", () => {
  expect(idProblem("sss", "34-1234567-8")).toBeNull();
  expect(idProblem("sss", "3412345678")).toBeNull();
  expect(idProblem("sss", "")).toBeNull();
  expect(idProblem("sss", "   ")).toBeNull();
  expect(idProblem("sss", "34-123456A-8")).toBe("SSS number can only have digits. Dashes are added for you.");
  expect(idProblem("tin", "123.456.789")).toMatch(/can only have digits/);
  expect(idProblem("sss", "１２３４５６７８９０")).toMatch(/can only have digits/);
  expect(idProblem("philhealth", "12345678901")).toBe("PhilHealth number must be 12 digits.");
  expect(idProblem("sss", "123456789")).toBe("SSS number must be 10 digits.");
  expect(idProblem("pagibigMid", "1234")).toBe("Pag-IBIG MID must be 12 digits.");
  expect(idProblem("tin", "12345678")).toBe("TIN must be 9 or 12 digits.");
  expect(idProblem("tin", "1234567890")).toBe("TIN must be 9 or 12 digits.");
  expect(idProblem("tin", "123456789")).toBeNull();
  expect(idProblem("tin", "123456789012")).toBeNull();
  expect(idProblem("tin", "1234567890123")).toBe("TIN must be 9 or 12 digits.");
  expect(idDigits("34-1234567-8")).toBe("3412345678");
  expect(ID_KINDS).toEqual(["sss", "philhealth", "pagibigMid", "tin"]);
});

it("the edit form refuses a bad number inline, leaves blanks alone and sends digits only", () => {
  const ok = { sss: "34-1234567-8", philhealth: "123456789012", pagibigMid: "1234-5678-9012", tin: "" };
  expect(validateSection("governmentIds", ok, "2026-12-07")).toEqual({});
  expect(validateSection("governmentIds", { ...ok, sss: "34-12345", tin: "12x" }, "2026-12-07")).toEqual({
    sss: "SSS number must be 10 digits.", tin: "TIN can only have digits. Dashes are added for you.",
  });
  expect(sectionPayload("governmentIds", ok, {})).toEqual({ sss: "3412345678", philhealth: "123456789012", pagibigMid: "123456789012", tin: null });
});
