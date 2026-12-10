/** An Employee's name is stored whole (`full_name`); the profile form shows it as First, Middle and Last name. */
export type NameParts = { firstName: string; middleName: string; lastName: string };

/** "Juan Dela Cruz": the first word is the first name, the last word the last name and what is between is the middle name (the rule ADR 0010 matches on). A one-word name has no last name. */
export function splitName(fullName: string): NameParts {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { firstName: words[0] ?? "", middleName: "", lastName: "" };
  return { firstName: words[0], middleName: words.slice(1, -1).join(" "), lastName: words[words.length - 1] };
}

export const composeName = ({ firstName, middleName, lastName }: NameParts): string =>
  [firstName, middleName, lastName].map((part) => part.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");
