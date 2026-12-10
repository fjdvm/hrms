import { accessFor } from "./portal/access";
import { listStaffNames } from "./portal/client";
import { barangaysOf } from "./barangays";

/** The lists the Employee profile's dropdowns ask for when the edit dialog opens. Each needs the Employee Information Module. */
export function employeeChoicesFor(sessionHandle: string | undefined, staffNames: () => Promise<string[] | null> = listStaffNames) {
  const allowed = async () => (await accessFor(sessionHandle).check("Employee Information")).decision === "allowed";
  return {
    /** The Staff the Portal lists, for "Reports to". Null when the Portal could not answer. */
    async staff(): Promise<string[] | null> { return (await allowed()) ? staffNames() : null; },
    /** One city's barangays, for the cascading Barangay dropdown. */
    async barangays(province: string, city: string): Promise<string[]> { return (await allowed()) ? barangaysOf(province, city) : []; },
  };
}
