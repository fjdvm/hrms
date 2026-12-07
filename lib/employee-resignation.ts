import { syncAccessCutoff } from "./access-cutoff-sync";
import { portalAccessCutOff, type AccessCutOffPortal } from "./portal/access-cutoff";
import { database, type Database } from "./database";
import { cleanFileName, replacementFileProblem, type ReplacementFile } from "./employee-document-terms";
import { manilaDate } from "./employee-activation";
import { canSeeEmployeeSensitiveFields } from "./employees";
import { accessFor } from "./portal/access";
import { cancelResignation } from "./resignation-cancel-write";
import { readResignations } from "./resignation-read";
import { cancelProblem, lastDayProblem, recordProblem, RESIGNING_STATUSES, type CancelResignationInput, type ChangeLastDayInput, type RecordResignationInput, type ResignationSummary } from "./resignation-terms";
import { changeLastWorkingDay, recordResignation } from "./resignation-write";
import { gatewayMaterialFiles, type MaterialFiles } from "./training-material-files";
import { refusalMessage } from "./upload-rejection";

/** The file-storage operations this needs; the Training materials boundary already does exactly these (Private, Permanent Files). */
export type ResignationFiles = Pick<MaterialFiles, "requestUpload" | "confirm" | "viewUrl">;
export type ResignationFileKind = "letter" | "proof";

/**
 * Why a resignation call was refused. `validation` carries the message for the dialog (`problem`); `locked` is an Employee who is not Probationary or
 * Regular; `exists` already has an active resignation; `none` has no active resignation; `stale` is a date that changed since the dialog opened;
 * `proof` is a file that is not this Staff member's pending upload.
 */
export class ResignationError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found" | "locked" | "exists" | "none" | "stale" | "proof", public readonly problem?: string) {
    super(`Resignation: ${reason}`);
  }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;
const unavailable = (error?: unknown): never => { throw new ResignationError("unavailable", refusalMessage(error)); };
type EmployeeFacts = { status: string; name: string | null; email: string | null };
type ActiveResignation = { status: string; receivedOn: string; lastWorkingDay: string };

/**
 * Recording, changing and cancelling a resignation, and reading them. The Staff member must hold Employee Information, checked with the Portal on every
 * call. The reason for leaving and the rehire answer are returned only to roles with the HR-sensitive permission (`canSeeEmployeeSensitiveFields`).
 * The letter and the cancellation proof are uploaded in two steps, then used by the write itself. `now` is injectable so tests control the Manila date.
 */
export function employeeResignationFor(sessionHandle: string | undefined, db: Database = database, files: ResignationFiles = gatewayMaterialFiles(),
  now: () => Date = () => new Date(), portal: AccessCutOffPortal = portalAccessCutOff) {
  // The cut-off is queued in the same statement as the change; this sends it right after the commit. A Portal failure never undoes or blocks the change: the cron retries it.
  const sync = (employeeId: number) => syncAccessCutoff(db, employeeId, portal, now()).then(() => undefined, () => undefined);
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new ResignationError(access.decision);
    return access.staff;
  }
  async function facts(employeeId: number): Promise<EmployeeFacts> {
    if (!validId(employeeId)) throw new ResignationError("validation");
    const { rows } = await db.query<EmployeeFacts>(`SELECT e.status, COALESCE(a.applicant_name, e.full_name) AS name, a.applicant_email AS email
      FROM public.hrms_employees e LEFT JOIN public.hrms_all_applications a ON a.id = e.application_id WHERE e.id = $1`, [employeeId]);
    if (!rows[0]) throw new ResignationError("not-found");
    return rows[0];
  }
  async function active(employeeId: number): Promise<ActiveResignation | undefined> {
    const { rows } = await db.query<ActiveResignation>(`SELECT status, received_on::text AS "receivedOn", last_working_day::text AS "lastWorkingDay"
      FROM public.hrms_resignations WHERE employee_id = $1 AND status = 'Active'`, [employeeId]);
    return rows[0];
  }
  async function pendingFile(fileId: unknown, employeeId: number, staffUsername: string, purpose: ResignationFileKind) {
    if (typeof fileId !== "string" || !fileId || fileId.length > 200) throw new ResignationError("validation");
    const { rows } = await db.query<{ status: string }>(`SELECT status FROM public.hrms_resignation_files WHERE file_id = $1 AND employee_id = $2 AND uploaded_by = $3 AND purpose = $4`,
      [fileId, employeeId, staffUsername, purpose]);
    if (rows[0]?.status !== "Pending") throw new ResignationError("proof");
    await files.confirm(fileId).catch(unavailable);
  }
  const today = () => manilaDate(now());
  return {
    /** Step 1 of attaching the letter or the proof: asks file-storage for an upload address and records the file Pending. */
    async requestFile(employeeId: number, purpose: ResignationFileKind, file: ReplacementFile): Promise<{ fileId: string; uploadUrl: string }> {
      const staff = await authorise();
      if (purpose !== "letter" && purpose !== "proof") throw new ResignationError("validation");
      const problem = replacementFileProblem(file);
      if (problem) throw new ResignationError("validation", problem);
      const current = await facts(employeeId);
      if (purpose === "letter" ? !(RESIGNING_STATUSES as readonly string[]).includes(current.status) : !(await active(employeeId))) throw new ResignationError(purpose === "letter" ? "locked" : "none");
      const requested = await files.requestUpload({ filename: cleanFileName(file.filename), contentType: file.contentType, size: file.size }).catch(unavailable);
      await db.query(`INSERT INTO public.hrms_resignation_files (file_id, employee_id, purpose, file_name, content_type, size, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [requested.fileId, employeeId, purpose, cleanFileName(file.filename), file.contentType, file.size, staff.username]);
      return requested;
    },
    /** Records the resignation. Throws a ResignationError for every refusal and returns nothing on success; nothing changes on a refusal. */
    async record(employeeId: number, input: RecordResignationInput): Promise<void> {
      const staff = await authorise();
      const current = await facts(employeeId);
      if (!(RESIGNING_STATUSES as readonly string[]).includes(current.status)) throw new ResignationError("locked");
      if (await active(employeeId)) throw new ResignationError("exists");
      const problem = recordProblem(input, current, today());
      if (problem) throw new ResignationError("validation", problem);
      await pendingFile(input.letterFileId, employeeId, staff.username, "letter");
      let recorded: string | null;
      try {
        recorded = await recordResignation(db, staff, input, { employeeId, name: current.name, email: current.email });
      } catch (error) {
        if ((error as { code?: string }).code === "23505") throw new ResignationError("exists");
        throw error;
      }
      if (recorded) return sync(employeeId);
      throw new ResignationError((await active(employeeId)) ? "exists" : "locked");
    },
    /** Moves the last working day while it has not arrived. */
    async changeLastDay(employeeId: number, input: ChangeLastDayInput): Promise<void> {
      const staff = await authorise();
      await facts(employeeId);
      const current = await active(employeeId);
      if (!current) throw new ResignationError("none");
      const problem = lastDayProblem(input, current, today());
      if (problem) throw new ResignationError("validation", problem);
      if (await changeLastWorkingDay(db, staff, employeeId, current.lastWorkingDay, input.lastWorkingDay, today())) return sync(employeeId);
      const after = await active(employeeId);
      throw new ResignationError(!after ? "none" : after.lastWorkingDay !== current.lastWorkingDay ? "stale" : "validation");
    },
    /** Cancels the active resignation, up to 10 days before the last working day (Manila date). */
    async cancel(employeeId: number, input: CancelResignationInput): Promise<void> {
      const staff = await authorise();
      const current = await facts(employeeId);
      const resignation = await active(employeeId);
      if (!resignation) throw new ResignationError("none");
      const problem = cancelProblem(input, resignation, today());
      if (problem) throw new ResignationError("validation", problem);
      if (input.proofFileId !== undefined) await pendingFile(input.proofFileId, employeeId, staff.username, "proof");
      const cancelled = await cancelResignation(db, staff, input, { employeeId, name: current.name, email: current.email, expectedLastWorkingDay: resignation.lastWorkingDay }, today());
      if (cancelled) return sync(employeeId);
      const after = await active(employeeId);
      throw new ResignationError(!after ? "none" : after.lastWorkingDay !== resignation.lastWorkingDay ? "stale" : "proof");
    },
    /** The Employee's resignations, newest first. The reason and rehire answer are present only for the HR-sensitive permission. */
    async list(employeeId: number): Promise<ResignationSummary[]> {
      const staff = await authorise();
      await facts(employeeId);
      return readResignations(db, employeeId, canSeeEmployeeSensitiveFields(staff.role));
    },
    /** Opens the letter (HR-sensitive permission only: it states the reason) or a cancellation proof; the view is recorded in the Employee's audit trail. */
    async viewFile(employeeId: number, resignationId: number, kind: ResignationFileKind): Promise<Response> {
      const staff = await authorise();
      if (!validId(employeeId) || !validId(resignationId) || (kind !== "letter" && kind !== "proof")) throw new ResignationError("validation");
      if (kind === "letter" && !canSeeEmployeeSensitiveFields(staff.role)) throw new ResignationError("denied");
      const { rows } = await db.query<{ fileId: string | null }>(`SELECT ${kind === "letter" ? "letter_file_id" : "cancel_proof_file_id"} AS "fileId"
        FROM public.hrms_resignations WHERE id = $1 AND employee_id = $2`, [resignationId, employeeId]);
      if (!rows[0]?.fileId) throw new ResignationError("not-found");
      const location = await files.viewUrl(rows[0].fileId).catch(unavailable);
      await db.query(`INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field) VALUES ($1, $2, $3, 'reveal', $4)`,
        [employeeId, staff.id ?? staff.username, staff.name, kind === "letter" ? "resignationLetter" : "resignationProof"]);
      return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "private, no-store" } });
    },
  };
}
