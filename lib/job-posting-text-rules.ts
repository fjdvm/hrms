/** Valid-data rules for the free-text parts of a Job Posting (QA, final defense): short, plain text only. */
const ALLOWED = /^[\p{L}\p{N} .,'’()/&+%-]+$/u;

export const SCREENING_MAX_LINES = 10;
export const SCREENING_MAX_WORDS = 15;
export const SCREENING_MAX_CHARS = 100;
export const TEMPLATE_NAME_MAX_CHARS = 60;
export const DOCUMENT_NAME_MAX_CHARS = 60;

const words = (value: string) => value.split(/\s+/).filter(Boolean).length;

/** One short, plain-text line (a criterion, a template name or a document name), or the reason it is refused. Blank is fine. */
export function plainLineError(value: string, label: string, maxChars: number, maxWords?: number): string {
  const text = value.trim();
  if (!text) return "";
  if (!ALLOWED.test(text)) return `${label} can only use letters, numbers, spaces and . , ' ( ) / & + % -`;
  if (text.length > maxChars) return `${label} is limited to ${maxChars} characters.`;
  if (maxWords && words(text) > maxWords) return `${label} is limited to ${maxWords} words.`;
  return "";
}

/** The Screening criteria, one per line: at most 10 lines of 15 words each, plain text only. */
export function screeningCriteriaError(criteria: string[]): string {
  if (criteria.length > SCREENING_MAX_LINES) return `Add at most ${SCREENING_MAX_LINES} screening criteria.`;
  for (const line of criteria) {
    const problem = plainLineError(line, "A criterion", SCREENING_MAX_CHARS, SCREENING_MAX_WORDS);
    if (problem) return problem;
  }
  return "";
}

export const templateNameError = (name: string) => plainLineError(name, "The template name", TEMPLATE_NAME_MAX_CHARS, 10);
export const documentNameError = (name: string) => plainLineError(name, "A document name", DOCUMENT_NAME_MAX_CHARS, 8);
