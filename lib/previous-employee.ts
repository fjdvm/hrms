import { database, type Database } from "./database";
import { readBirthdayCheck, type BirthdayCheck } from "./previous-employee-birthday";
import { readRehireLinks, type RehireLinks } from "./employee-rehire-read";
import { readDetails, readFlag, readFlagStates, searchFormerEmployees } from "./previous-employee-read";
import { cleanSearch, type FlagDetails, type FlagState, type FlagSummary, type FormerEmployee } from "./previous-employee-terms";
import { confirmFlag, dismissFlag, linkFormerEmployee } from "./previous-employee-write";
import { accessFor } from "./portal/access";

/** Why a previous employee call was refused. */
export class PreviousEmployeeError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found") {
    super(`Previous employee: ${reason}`);
  }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && id !== 0 && Math.abs(id as number) <= 2_147_483_647;

/**
 * The previous employee flag for the Staff member making a request. The badge, the banner, confirm, dismiss, search and link need the Applications Module;
 * the confirmed details (status, rehire eligibility, remark) also need Employee Information. Both are checked with the Portal on every call. The reason
 * for leaving is never selected anywhere in this boundary.
 */
export function previousEmployeeFor(sessionHandle: string | undefined, db: Database = database) {
  async function authorise(module: "Applications" | "Employee Information" = "Applications") {
    const access = await accessFor(sessionHandle).check(module);
    if (access.decision !== "allowed") throw new PreviousEmployeeError(access.decision);
    return access.staff;
  }
  return {
    /** The live flag for one Application (open or confirmed), or null. */
    async flag(applicationId: number): Promise<FlagSummary | null> {
      await authorise();
      if (!validId(applicationId)) throw new PreviousEmployeeError("validation");
      const flag = await readFlag(db, applicationId);
      if (!flag) return null;
      const canSeeDetails = await authorise("Employee Information").then(() => true, (error) => { if (error instanceof PreviousEmployeeError && error.reason === "denied") return false; throw error; });
      return { ...flag, canSeeDetails };
    },
    /** The badge state of each listed Application that has a live flag. */
    async states(applicationIds: number[]): Promise<Map<number, FlagState>> {
      await authorise();
      return readFlagStates(db, applicationIds.filter(validId));
    },
    async confirm(applicationId: number, flagId: number): Promise<void> {
      const staff = await authorise();
      if (!validId(applicationId) || !validId(flagId)) throw new PreviousEmployeeError("validation");
      if (!(await confirmFlag(db, staff, applicationId, flagId))) throw new PreviousEmployeeError("not-found");
    },
    async dismiss(applicationId: number, flagId: number): Promise<void> {
      const staff = await authorise();
      if (!validId(applicationId) || !validId(flagId)) throw new PreviousEmployeeError("validation");
      if (!(await dismissFlag(db, staff, applicationId, flagId))) throw new PreviousEmployeeError("not-found");
    },
    /** How the confirmed match's employment ended. Needs Employee Information as well; a flag that is not confirmed has none. */
    async details(applicationId: number): Promise<FlagDetails> {
      await authorise();
      await authorise("Employee Information");
      if (!validId(applicationId)) throw new PreviousEmployeeError("validation");
      const details = await readDetails(db, applicationId);
      if (!details) throw new PreviousEmployeeError("not-found");
      return details;
    },
    /** Whether the applicant's birthday agrees with the former employee's. Needs Employee Information too, because it speaks of that person's record. */
    async birthday(applicationId: number): Promise<BirthdayCheck | null> {
      await authorise();
      await authorise("Employee Information");
      if (!validId(applicationId)) throw new PreviousEmployeeError("validation");
      return readBirthdayCheck(db, applicationId);
    },
    /** The rehire links of one Employee record, visible to Staff holding Employee Information. */
    async rehire(employeeId: number): Promise<RehireLinks> {
      await authorise("Employee Information");
      if (!validId(employeeId) || employeeId < 0) throw new PreviousEmployeeError("validation");
      return readRehireLinks(db, employeeId);
    },
    /** Past employees by name or Employee ID. A search that is too short or too long returns nothing. */
    async search(text: string): Promise<FormerEmployee[]> {
      await authorise();
      const clean = cleanSearch(text);
      return clean ? searchFormerEmployees(db, clean) : [];
    },
    async link(applicationId: number, employeeId: number): Promise<void> {
      const staff = await authorise();
      if (!validId(applicationId) || !validId(employeeId) || employeeId < 0) throw new PreviousEmployeeError("validation");
      if ((await linkFormerEmployee(db, staff, applicationId, employeeId)) === null) throw new PreviousEmployeeError("not-found");
    },
  };
}
