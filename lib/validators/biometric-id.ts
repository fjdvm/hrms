/** The most digits a Biometric ID may have; the column's CHECK in migration 0076 says the same. */
export const BIOMETRIC_ID_MAX = 12;

export const BIOMETRIC_ID_MESSAGE = `Biometric ID can only have digits, up to ${BIOMETRIC_ID_MAX}.`;
export const BIOMETRIC_ID_TAKEN_MESSAGE = "Already used by another Employee.";

/**
 * Why a typed Biometric ID is refused, or null when it is fine. Only digits belong to it: letters, spaces and symbols are refused with a
 * message, never stripped, so what HR typed is what is saved. An empty value is not a problem here; it clears the ID.
 */
export function biometricIdProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  return new RegExp(`^[0-9]{1,${BIOMETRIC_ID_MAX}}$`).test(text) ? null : BIOMETRIC_ID_MESSAGE;
}
