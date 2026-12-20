/** Valid-data rules for the Add applicant form and the interview-time Applicant details (QA, final defense). Pure, so the form checks them live and the server again. */
const NAME_PART = /^[\p{L}][\p{L} .'’-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ADDRESS_CHARS = /^[\p{L}\p{N} .,'’#()/&-]+$/u;

export const NAME_PART_MAX = 40;
export const ADDRESS_MIN = 10;
export const ADDRESS_MAX = 150;
export const EXPECTED_SALARY_MAX_DIGITS = 6;

/** A first, middle or last name: letters, spaces and . ' - only. Middle is optional. */
export function namePartError(value: string, label: string, optional = false): string {
  const text = value.trim();
  if (!text) return optional ? "" : `Enter the ${label.toLowerCase()}.`;
  if (!NAME_PART.test(text)) return `${label} can only use letters, spaces and . ' -`;
  if (text.length > NAME_PART_MAX) return `${label} is limited to ${NAME_PART_MAX} characters.`;
  return "";
}

export const joinName = (first: string, middle: string, last: string) => [first, middle, last].map((part) => part.trim()).filter(Boolean).join(" ");

export function emailError(value: string): string {
  const text = value.trim();
  if (!text) return "Enter an email address.";
  return EMAIL.test(text) && text.length <= 254 ? "" : "Enter a valid email address, like name@gmail.com.";
}

/** A Philippine mobile number: 09 + 9 digits, or +639 + 9 digits; spaces and dashes are ignored. */
export function mobileDigits(value: string): string {
  return value.replace(/[\s-]/g, "");
}
export function mobileError(value: string): string {
  const text = value.trim();
  if (!text) return "Enter a mobile number.";
  return /^(09|\+639)\d{9}$/.test(mobileDigits(text)) ? "" : "Use a Philippine mobile number: 09 and 9 more digits (or +639…).";
}

export function addressError(value: string): string {
  const text = value.trim();
  if (!text) return "Enter the address.";
  if (!ADDRESS_CHARS.test(text)) return "The address can only use letters, numbers, spaces and . , ' # ( ) / & -";
  if (text.length < ADDRESS_MIN) return `Enter at least ${ADDRESS_MIN} characters, like street, city, province.`;
  return text.length > ADDRESS_MAX ? `The address is limited to ${ADDRESS_MAX} characters.` : "";
}

/** The pay a Job Posting advertises, monthly in whole pesos; either end can be unset. */
export type SalaryRange = { from: number | null; to: number | null };

const pesos = (amount: number) => `₱${amount.toLocaleString("en-US")}`;

/** A whole monthly amount of up to six digits (commas allowed, as typed). With the job's pay range, it must also fit between Salary from and Salary to. */
export function expectedSalaryError(value: string, range?: SalaryRange): string {
  const text = value.trim().replace(/,/g, "");
  if (!text) return "Enter the expected salary.";
  if (!new RegExp(`^\\d{1,${EXPECTED_SALARY_MAX_DIGITS}}$`).test(text)) return `Enter a whole amount of up to ${EXPECTED_SALARY_MAX_DIGITS} digits.`;
  const amount = Number(text);
  if (range?.to != null && amount > range.to) return `The expected salary can't be above the job's Salary to of ${pesos(range.to)}.`;
  if (range?.from != null && amount < range.from) return `The expected salary can't be below the job's Salary from of ${pesos(range.from)}.`;
  return "";
}

/** Today as `YYYY-MM-DD` in the local calendar, the earliest a start date can be. */
export const todayInput = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export function availableFromError(value: string, now = new Date()): string {
  if (!value) return "Choose the date they can start.";
  return value < todayInput(now) ? "Choose today or a later date." : "";
}
