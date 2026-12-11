import { EMPTY_SUGGESTIONS, type EducationSuggestion, type Suggestions, type WorkSuggestion } from "./suggestions";

/**
 * Checks the provider's reply like typed input: a value that fails is dropped, never cut down or repaired. Unknown fields (a name, an
 * email, anything the reply adds) are ignored because only the fixed fields are read. Returns null when the reply is not an object.
 */
const MAX = { employer: 120, title: 120, description: 1000, school: 120, qualification: 120, field: 120, item: 80, summary: 1000 };
const CONTROL = /[\u0000-\u001f\u007f<>]/; // control characters and angle brackets never belong to these fields
const MAX_ENTRIES = { workHistory: 20, education: 10, skills: 40, certifications: 20 };

function clean(value: unknown, max: number, multiline = false): string | null {
  if (typeof value !== "string") return null;
  const text = value.normalize("NFC").trim();
  if (!text || text.length > max) return null;
  if (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/.test(text) : CONTROL.test(text)) return null;
  return text;
}
/** YYYY-MM, or YYYY alone (kept as the year), within a sensible range. */
function date(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1950 && year <= new Date().getUTCFullYear() + 1 ? value.trim() : null;
}
const inOrder = (from: string | null, to: string | null) => !from || !to || from <= to;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

function work(raw: unknown): WorkSuggestion | null {
  const r = record(raw);
  if (!r) return null;
  const employer = clean(r.employer, MAX.employer);
  const jobTitle = clean(r.jobTitle, MAX.title);
  const started = date(r.started);
  if (!employer || !jobTitle || !started) return null;
  const ended = date(r.ended);
  if (ended && !inOrder(started, ended)) return null;
  return { employer, jobTitle, started, ended, description: clean(r.description, MAX.description, true) };
}
function education(raw: unknown): EducationSuggestion | null {
  const r = record(raw);
  if (!r) return null;
  const school = clean(r.school, MAX.school);
  const qualification = clean(r.qualification, MAX.qualification);
  if (!school || !qualification) return null;
  const started = date(r.started);
  const completed = date(r.completed);
  return { school, qualification, fieldOfStudy: clean(r.fieldOfStudy, MAX.field), started: inOrder(started, completed) ? started : null, completed };
}
function names(raw: unknown, limit: number): string[] {
  const out: string[] = [];
  for (const item of list(raw)) {
    const text = clean(item, MAX.item);
    if (text && !out.some((existing) => existing.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out.slice(0, limit);
}

export function validateSuggestions(output: unknown): Suggestions | null {
  const root = record(output);
  if (!root) return null;
  const pick = <T,>(items: unknown, limit: number, one: (raw: unknown) => T | null) => list(items).map(one).filter((entry): entry is T => entry !== null).slice(0, limit);
  return {
    ...EMPTY_SUGGESTIONS,
    summary: clean(root.summary, MAX.summary, true),
    workHistory: pick(root.workHistory, MAX_ENTRIES.workHistory, work),
    education: pick(root.education, MAX_ENTRIES.education, education),
    skills: names(root.skills, MAX_ENTRIES.skills),
    certifications: names(root.certifications, MAX_ENTRIES.certifications),
  };
}
