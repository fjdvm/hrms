export const SITE_NAME_MAX = 100;
/** Letters (any language), digits, spaces and . , & ' - ( ) / # only: a workplace name is a place, not free text. */
const ALLOWED = /^[\p{L}\p{N} .,&'()/#-]+$/u;

/** The name as it is saved (spaces trimmed and collapsed), or the reason it is refused. */
export function cleanSiteName(raw: unknown): { name: string } | { problem: string } {
  if (typeof raw !== "string") return { problem: "Enter a name for the workplace." };
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { problem: "Enter a name for the workplace." };
  if (name.length > SITE_NAME_MAX) return { problem: `Use at most ${SITE_NAME_MAX} characters.` };
  if (!ALLOWED.test(name)) return { problem: "Use letters, numbers, spaces and . , & ' - ( ) / # only." };
  return { name };
}
