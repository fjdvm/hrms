import { database, type Database } from "./database";
import { syncAccessCutoff } from "./access-cutoff-sync";
import { readPendingCutOff, type PendingCutOff } from "./access-cutoff-read";
import { portalAccessCutOff, type AccessCutOffPortal } from "./portal/access-cutoff";
import { accessFor } from "./portal/access";

export class AccessCutOffError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found") { super(`Access cut-off: ${reason}`); }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;

/**
 * The unconfirmed access cut-off of one Employee and the Retry now button behind it. The Staff member must hold Employee Information,
 * checked with the Portal on every call. Retry now resends the same request at once; it never reads anything back from the Portal.
 */
export function employeeAccessCutoffFor(sessionHandle: string | undefined, db: Database = database, portal: AccessCutOffPortal = portalAccessCutOff, now: () => Date = () => new Date()) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new AccessCutOffError(access.decision);
  }
  return {
    async pending(employeeId: number): Promise<PendingCutOff | null> {
      await authorise();
      if (!validId(employeeId)) throw new AccessCutOffError("validation");
      return readPendingCutOff(db, employeeId);
    },
    /** Sends the Employee's unconfirmed request now. Returns whether the Portal confirmed it. */
    async retryNow(employeeId: number): Promise<boolean> {
      await authorise();
      if (!validId(employeeId)) throw new AccessCutOffError("validation");
      if (!(await readPendingCutOff(db, employeeId))) return true;
      const result = await syncAccessCutoff(db, employeeId, portal, now());
      return result.confirmed + result.noAccount > 0;
    },
  };
}
