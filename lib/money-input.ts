/** Peso amounts typed into a form: whole pesos, shown with thousands commas ("35,000") and sent as plain digits ("35000"). */
export const MAX_PESO_DIGITS = 6;
/** The largest amount six digits can hold. */
export const MAX_PESO_AMOUNT = 999_999;

/** The digits of what was typed, at most `max` of them, so letters, signs, commas and decimals never get in. */
export const pesoDigits = (typed: string, max = MAX_PESO_DIGITS) => typed.replace(/\D/g, "").slice(0, max);

/** "35000" shows as "35,000"; nothing shows as nothing. */
export const formatPesos = (digits: string) => (digits === "" ? "" : Number(digits).toLocaleString("en-US"));

export type PesoLimits = { min?: number; max: number; /** What the cap is called in the message, e.g. "the Salary to of this job". */ maxLabel?: string; minLabel?: string };

/** The reason an amount cannot be used, or "" when it is blank or fits. Blank is allowed here; a form that needs an amount checks that itself. */
export function pesoError(digits: string, { min = 1, max, maxLabel, minLabel }: PesoLimits): string {
  if (digits === "") return "";
  const value = Number(digits);
  if (value < min) return minLabel ? `Enter at least ₱${min.toLocaleString("en-US")} (${minLabel}).` : `Enter at least ₱${min.toLocaleString("en-US")}.`;
  if (value > max) return maxLabel ? `Enter no more than ₱${max.toLocaleString("en-US")} (${maxLabel}).` : `Enter no more than ₱${max.toLocaleString("en-US")}.`;
  return "";
}
