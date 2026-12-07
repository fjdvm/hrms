import { database, type Database } from "./database";
import { coeLinkExpiry, coeLinkUrl, hashCoeToken, newCoeToken } from "./coe-link";
import { gatewayCoeFiles, type CoeFiles } from "./coe-files";
import { readCoeFacts } from "./coe-facts";
import { renderCoePdf } from "./coe-pdf";
import { readCoes, type CoeSummary } from "./coe-read";
import { buildSnapshot, coeEmail, coeProblem, type CoeContent } from "./coe-terms";
import { issueCoe, resendCoe } from "./coe-write";
import { manilaDate } from "./employee-activation";
import { canSeeEmployeeSensitiveFields } from "./employees";
import { accessFor } from "./portal/access";

/** Why a certificate call was refused. `validation` carries the message for the dialog (`problem`). */
export class CoeError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found", public readonly problem?: string) {
    super(`Certificate of employment: ${reason}`);
  }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;
const unavailable = (): never => { throw new CoeError("unavailable"); };
const appOrigin = () => process.env.HRMS_APP_URL ?? "http://localhost:3001";

/** What the Issue dialog shows. The monthly pay is present only for Staff who may view pay. */
export type CoeDialog = { name: string; position: string; status: string; startDate: string; endDate: string | null; hasLetter: boolean; email: string | null; monthlyPay?: number };

/**
 * Issuing, resending and reading certificates of employment. The Staff member must hold Employee Information, checked with the Portal on every call;
 * including compensation also needs the permission to view pay. The PDF is generated here from a snapshot, stored in file-storage, and only a
 * secure link that expires after 7 days is emailed, to the personal email on record. `now` and `origin` are injectable for tests.
 */
export function employeeCoeFor(sessionHandle: string | undefined, db: Database = database, files: CoeFiles = gatewayCoeFiles(),
  now: () => Date = () => new Date(), origin: () => string = appOrigin) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new CoeError(access.decision);
    return access.staff;
  }
  const link = (name: string, email: string) => {
    const token = newCoeToken();
    const url = coeLinkUrl(token, origin());
    return { tokenHash: hashCoeToken(token), expiresAt: coeLinkExpiry(now()),
      email: JSON.stringify({ to: email, app: "careers", ...coeEmail({ name, url }) }) };
  };
  return {
    /** The facts the Issue dialog summarises, read fresh. */
    async dialog(employeeId: number): Promise<CoeDialog> {
      const staff = await authorise();
      if (!validId(employeeId)) throw new CoeError("validation");
      const facts = await readCoeFacts(db, employeeId);
      if (!facts) throw new CoeError("not-found");
      return { name: facts.name ?? "", position: facts.position, status: facts.status, startDate: facts.startDate, endDate: facts.endDate, hasLetter: facts.hasLetter,
        email: facts.email, ...(canSeeEmployeeSensitiveFields(staff.role) ? { monthlyPay: facts.monthlyPay } : {}) };
    },
    /** Issues a new certificate (also "issue again": every call makes its own record). Throws a CoeError for every refusal; nothing changes on a refusal. */
    async issue(employeeId: number, content: CoeContent): Promise<number> {
      const staff = await authorise();
      if (!validId(employeeId)) throw new CoeError("validation");
      const facts = await readCoeFacts(db, employeeId);
      const problem = coeProblem(facts, content, canSeeEmployeeSensitiveFields(staff.role));
      if (problem || !facts) throw new CoeError(facts ? "validation" : "not-found", problem ?? undefined);
      const snapshot = buildSnapshot(facts, content, manilaDate(now()));
      const pdf = renderCoePdf(snapshot);
      const requested = await files.requestUpload({ filename: "certificate-of-employment.pdf", contentType: "application/pdf", size: pdf.length }).catch(unavailable);
      await files.put(requested.uploadUrl, pdf, "application/pdf").catch(unavailable);
      await files.confirm(requested.fileId).catch(unavailable);
      const id = await issueCoe(db, staff, employeeId, snapshot, requested.fileId, link(facts.name as string, facts.email as string));
      if (id === null) throw new CoeError("validation", "A certificate can be issued once the Employee has started.");
      return id;
    },
    /** Creates a new 7-day link for the same certificate and emails it. */
    async resend(employeeId: number, coeId: number): Promise<void> {
      const staff = await authorise();
      if (!validId(employeeId) || !validId(coeId)) throw new CoeError("validation");
      const facts = await readCoeFacts(db, employeeId);
      if (!facts) throw new CoeError("not-found");
      if (!facts.email || !facts.name) throw new CoeError("validation", "This Employee has no personal email on record.");
      if (!(await resendCoe(db, staff, employeeId, coeId, link(facts.name, facts.email)))) throw new CoeError("not-found");
    },
    /** The Employee's certificates, newest first. Pay appears only for Staff who may view pay. */
    async list(employeeId: number): Promise<CoeSummary[]> {
      const staff = await authorise();
      if (!validId(employeeId)) throw new CoeError("validation");
      return readCoes(db, employeeId, canSeeEmployeeSensitiveFields(staff.role));
    },
  };
}
