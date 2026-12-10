import type { Database } from "./database";
import { CIVIL_STATUSES, EMPLOYMENT_TYPES, SEXES } from "./employee-fields";
import { isBarangay } from "./barangays";
import { personNameProblem } from "./validators/person-name";

const LISTS: Record<string, readonly string[]> = { employmentType: EMPLOYMENT_TYPES, sex: SEXES, civilStatus: CIVIL_STATUSES };
const STORED = { employmentType: "employment_type", sex: "sex", civilStatus: "civil_status", addressBarangay: "address_barangay", addressProvince: "address_province", addressCity: "address_city" } as const;

/** A name is words of letters, apostrophes, hyphens and periods; each word is judged as a name part is. */
export const fullNameProblem = (value: string) => value.length > 300 || value.split(/\s+/).some((word) => personNameProblem(word) !== null);

/**
 * The Employee profile's dropdown rules, for a request that did not come through the form. A value outside the list is refused unless it is the one
 * already saved (an Imported Employee or an older record), so editing another field never forces a change. Barangay must belong to the city.
 */
export async function dropdownProblem(db: Database, id: number, section: string, input: Record<string, unknown>): Promise<boolean> {
  if (section === "personal" && typeof input.name === "string" && fullNameProblem(input.name.trim())) return true;
  const keys = Object.keys(input).filter((key) => key in LISTS || key === "addressBarangay");
  if (!keys.length) return false;
  const { rows } = await db.query<Record<string, string | null>>(`SELECT ${Object.values(STORED).join(", ")} FROM public.hrms_employees WHERE id = $1`, [id]);
  const stored = rows[0];
  if (!stored) return false;
  for (const key of keys) {
    const value = input[key];
    if (value === null || typeof value !== "string") continue;
    const saved = stored[STORED[key as keyof typeof STORED]];
    if (value.trim() === saved) continue;
    if (key === "addressBarangay") {
      const province = typeof input.addressProvince === "string" ? input.addressProvince.trim() : stored.address_province ?? "";
      const city = typeof input.addressCity === "string" ? input.addressCity.trim() : stored.address_city ?? "";
      if (!isBarangay(province, city, value.trim())) return true;
    } else if (!LISTS[key].includes(value.trim())) return true;
  }
  return false;
}
