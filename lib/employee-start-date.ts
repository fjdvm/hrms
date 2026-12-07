import { database, type Database } from "./database";
import { cleanFileName, replacementFileProblem, type ReplacementFile } from "./employee-document-terms";
import { accessFor } from "./portal/access";
import { changeStartDate } from "./start-date-change-write";
import { readStartDateHistory } from "./start-date-change-read";
import { startDateChangeProblem, type StartDateChangeInput, type StartDateHistoryEntry } from "./start-date-change";
import { gatewayMaterialFiles, type MaterialFiles } from "./training-material-files";
import { refusalMessage } from "./upload-rejection";

/** The file-storage operations this needs; the Training materials boundary already does exactly these (Private, Permanent Files). */
export type StartDateFiles = Pick<MaterialFiles, "requestUpload" | "confirm" | "viewUrl">;

/**
 * Why a start date call was refused. `validation` carries the message for the dialog; `locked` is an Employee who is no longer
 * Onboarding; `stale` is a start date that changed since the dialog opened; `proof` is a file that is not this Staff member's pending upload.
 */
export class StartDateError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found" | "locked" | "stale" | "proof", public readonly problem?: string) {
    super(`Start date: ${reason}`);
  }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;
const unavailable = (error?: unknown): never => { throw new StartDateError("unavailable", refusalMessage(error)); };
type EmployeeFacts = { status: string; startDate: string; applicantName: string | null; applicantEmail: string | null; role: string | null };

/**
 * Changing an Onboarding Employee's start date and reading its history. The Staff member must hold Employee Information, checked with the
 * Portal on every call. A proof file is uploaded in two steps, then used by the change itself.
 */
export function employeeStartDateFor(sessionHandle: string | undefined, db: Database = database, files: StartDateFiles = gatewayMaterialFiles(),
  now: () => Date = () => new Date()) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new StartDateError(access.decision);
    return access.staff;
  }
  async function facts(employeeId: number): Promise<EmployeeFacts> {
    if (!validId(employeeId)) throw new StartDateError("validation");
    const { rows } = await db.query<EmployeeFacts>(`SELECT e.status, e.start_date::text AS "startDate", a.applicant_name AS "applicantName",
        a.applicant_email AS "applicantEmail", a.job_posting_title AS role
      FROM public.hrms_employees e LEFT JOIN public.hrms_all_applications a ON a.id = e.application_id WHERE e.id = $1`, [employeeId]);
    if (!rows[0]) throw new StartDateError("not-found");
    return rows[0];
  }
  return {
    /** Step 1 of attaching a proof: asks file-storage for an upload address and records the file Pending. Refused once Onboarding is over. */
    async requestProof(employeeId: number, file: ReplacementFile): Promise<{ fileId: string; uploadUrl: string }> {
      const staff = await authorise();
      const problem = replacementFileProblem(file);
      if (problem) throw new StartDateError("validation", problem);
      if ((await facts(employeeId)).status !== "Onboarding") throw new StartDateError("locked");
      const requested = await files.requestUpload({ filename: cleanFileName(file.filename), contentType: file.contentType, size: file.size }).catch(unavailable);
      await db.query(`INSERT INTO public.hrms_start_date_proofs (file_id, employee_id, file_name, content_type, size, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)`,
        [requested.fileId, employeeId, cleanFileName(file.filename), file.contentType, file.size, staff.username]);
      return requested;
    },
    /** Changes the start date. Throws a StartDateError for every refusal and returns nothing on success; nothing changes on a refusal. */
    async change(employeeId: number, input: StartDateChangeInput): Promise<void> {
      const staff = await authorise();
      const current = await facts(employeeId);
      const problem = startDateChangeProblem(input, current, now().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }));
      if (current.status !== "Onboarding") throw new StartDateError("locked");
      if (problem) throw new StartDateError("validation", problem);
      if (input.proofFileId !== undefined) {
        if (typeof input.proofFileId !== "string" || !input.proofFileId || input.proofFileId.length > 200) throw new StartDateError("validation");
        const { rows } = await db.query<{ status: string }>(`SELECT status FROM public.hrms_start_date_proofs WHERE file_id = $1 AND employee_id = $2 AND uploaded_by = $3`,
          [input.proofFileId, employeeId, staff.username]);
        if (rows[0]?.status !== "Pending") throw new StartDateError("proof");
        await files.confirm(input.proofFileId).catch(unavailable);
      }
      const changed = await changeStartDate(db, staff, input, { employeeId, ...current });
      if (changed) return;
      // Nothing changed: say why, from the Employee as it is now.
      const after = await facts(employeeId);
      throw new StartDateError(after.status !== "Onboarding" ? "locked" : after.startDate !== current.startDate ? "stale" : "proof");
    },
    /** The Start date history, newest first, with the original date from the accepted Offer last. */
    async history(employeeId: number): Promise<StartDateHistoryEntry[]> {
      await authorise();
      await facts(employeeId);
      return readStartDateHistory(db, employeeId);
    },
    /** Opens one change's proof file: redirects to a storage link made for this request, and records the view in the Employee's audit trail. */
    async viewProof(employeeId: number, changeId: number): Promise<Response> {
      const staff = await authorise();
      if (!validId(employeeId) || !validId(changeId)) throw new StartDateError("validation");
      const { rows } = await db.query<{ fileId: string | null }>(`SELECT proof_file_id AS "fileId" FROM public.hrms_employee_start_date_changes WHERE id = $1 AND employee_id = $2`, [changeId, employeeId]);
      if (!rows[0]?.fileId) throw new StartDateError("not-found");
      const location = await files.viewUrl(rows[0].fileId).catch(unavailable);
      await db.query(`INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field) VALUES ($1, $2, $3, 'reveal', 'startDateProof')`,
        [employeeId, staff.id ?? staff.username, staff.name]);
      return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "private, no-store" } });
    },
  };
}
