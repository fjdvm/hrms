/**
 * The four government numbers HRMS keeps, shared by the screens and the server: what each accepts, how it is shown and how it is stored.
 * Entry is digits only; the dashes are added for you and never stored. A number saved before this rule is shown exactly as it was saved.
 */
export type IdKind = "sss" | "philhealth" | "pagibigMid" | "tin";

type IdSpec = { label: string; lengths: readonly number[]; groups: readonly number[]; example: string };
const SPECS: Record<IdKind, IdSpec> = {
  sss: { label: "SSS number", lengths: [10], groups: [2, 7, 1], example: "34-1234567-8" },
  philhealth: { label: "PhilHealth number", lengths: [12], groups: [2, 9, 1], example: "12-345678901-2" },
  pagibigMid: { label: "Pag-IBIG MID", lengths: [12], groups: [4, 4, 4], example: "1234-5678-9012" },
  tin: { label: "TIN", lengths: [9, 12], groups: [3, 3, 3, 3], example: "123-456-789" },
};
export const ID_KINDS = Object.keys(SPECS) as IdKind[];
export const isIdKind = (name: string): name is IdKind => Object.hasOwn(SPECS, name);
export const idLabel = (kind: IdKind) => SPECS[kind].label;
export const idExample = (kind: IdKind) => SPECS[kind].example;

const compact = (value: string) => value.replace(/[\s-]/g, "");

/** The digits of a number, without dashes or spaces: what is stored. */
export const idDigits = (value: string) => compact(value);

function group(digits: string, groups: readonly number[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const size of groups) {
    if (at >= digits.length) break;
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  if (at < digits.length) parts[parts.length - 1] += digits.slice(at); // more digits than the format holds: the entry check refuses them
  return parts.join("-");
}

/** While typing: the digits so far with dashes in place. Anything that is not digits is left as typed, so the message can point at it. */
export function formatIdAsTyped(kind: IdKind, input: string): string {
  const digits = compact(input);
  return /^\d*$/.test(digits) ? group(digits, SPECS[kind].groups) : input;
}

/** For display: a stored number with the right count of digits is shown dashed; anything else (a number saved earlier) is shown as saved. */
export function formatId(kind: IdKind, value: string): string {
  const digits = compact(value);
  return /^\d+$/.test(digits) && SPECS[kind].lengths.includes(digits.length) ? group(digits, SPECS[kind].groups) : value;
}

const lengthText = (lengths: readonly number[]) => lengths.join(" or ");

/** Why an entry is refused, in words for the person typing, or null when it is blank (the numbers are optional) or good. */
export function idProblem(kind: IdKind, value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const spec = SPECS[kind];
  if (/[^\d\s-]/.test(text)) return `${spec.label} can only have digits. Dashes are added for you.`;
  return spec.lengths.includes(compact(text).length) ? null : `${spec.label} must be ${lengthText(spec.lengths)} digits.`;
}
