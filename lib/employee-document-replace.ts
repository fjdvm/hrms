import { database, type Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { cleanFileName, replacementFileProblem, type ReplacementFile } from "./employee-document-terms";
import { EmployeeError } from "./employees";
import { DOCUMENT_TYPES, type DocumentType } from "./offer-documents";
import { accessFor } from "./portal/access";
import { gatewayMaterialFiles, type MaterialFiles } from "./training-material-files";
import { refusalMessage } from "./upload-rejection";

/** The file-storage operations this needs; the Training materials boundary already does exactly these (Private, Permanent Files). */
export type EmployeeDocumentFiles = Pick<MaterialFiles, "requestUpload" | "confirm">;

const validId = (id: unknown) => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;
const unavailable = (error?: unknown): never => { throw new EmployeeError("unavailable", undefined, refusalMessage(error)); };

/**
 * Replacing an Employee's document after hire. The Staff member must hold Employee Information, checked with the Portal on every call.
 * Step 1 asks file-storage for an upload address and records the file Pending. Step 2 confirms the bytes arrived and swaps the file in.
 */
export function employeeDocumentsFor(sessionHandle: string | undefined, db: Database = database, files: EmployeeDocumentFiles = gatewayMaterialFiles()) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new EmployeeError(access.decision);
    return access.staff;
  }
  async function employeeExists(id: number) {
    if (!validId(id)) throw new EmployeeError("validation");
    if (!(await db.query("SELECT 1 FROM public.hrms_employees WHERE id = $1", [id])).rows[0]) throw new EmployeeError("not-found");
  }
  return {
    /** Step 1. Nothing about the Employee changes yet; an upload that is never confirmed stays Pending and unused. */
    async requestReplacement(employeeId: number, type: DocumentType, file: ReplacementFile): Promise<{ fileId: string; uploadUrl: string }> {
      const staff = await authorise();
      if (!DOCUMENT_TYPES.includes(type) || replacementFileProblem(file)) throw new EmployeeError("validation");
      await employeeExists(employeeId);
      const requested = await files.requestUpload({ filename: cleanFileName(file.filename), contentType: file.contentType, size: file.size }).catch(unavailable);
      await db.query(`INSERT INTO public.hrms_employee_document_uploads (file_id, employee_id, document_type, file_name, content_type, size, uploaded_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`, [requested.fileId, employeeId, type, cleanFileName(file.filename), file.contentType, file.size, staff.username]);
      return requested;
    },
    /**
     * Step 2. In one statement: the file becomes current, the one it replaces goes to staff-only history, the Employee's audit trail gets an
     * "edit" entry (old and new file name, for Staff) and one Audit event is queued with ids only. Confirming again changes nothing.
     * Returns false for that repeat.
     */
    async confirmReplacement(employeeId: number, type: DocumentType, fileId: string): Promise<boolean> {
      const staff = await authorise();
      if (!validId(employeeId) || !DOCUMENT_TYPES.includes(type) || typeof fileId !== "string" || !fileId || fileId.length > 200) throw new EmployeeError("validation");
      const { rows: found } = await db.query<{ status: string }>(
        `SELECT status FROM public.hrms_employee_document_uploads WHERE file_id = $1 AND employee_id = $2 AND document_type = $3 AND uploaded_by = $4`,
        [fileId, employeeId, type, staff.username]);
      if (!found[0]) throw new EmployeeError("not-found");
      if (found[0].status === "Active") return false;
      await files.confirm(fileId).catch(unavailable);
      const actor = staff.id ?? staff.username;
      const values: unknown[] = [fileId, employeeId, type, actor, staff.name];
      // Ids and fixed vocabulary only: never the file name.
      const audit = auditStep({
        module: "Employee Information", action: "employee.document_replaced", staff,
        target: { type: "employee", id: String(employeeId), display_name: `Employee ${employeeId}` },
        description: `${staff.name} replaced an Employee document file.`,
      }, values.length + 1, "(SELECT employee_id FROM pending) src", `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'document_type', $3::text, 'had_previous', EXISTS (SELECT 1 FROM previous)))`);
      values.push(...audit.values);
      const { rows } = await db.query<{ done: boolean }>(`
        WITH pending AS (
          UPDATE public.hrms_employee_document_uploads SET status = 'Active'
          WHERE file_id = $1 AND employee_id = $2 AND document_type = $3 AND status = 'Pending' RETURNING employee_id, file_name
        ), previous AS (
          SELECT d.file_id, d.file_name, d.source FROM public.hrms_employee_documents d
          WHERE d.employee_id = $2 AND d.document_type = $3 AND d.file_id IS NOT NULL AND EXISTS (SELECT 1 FROM pending)
        ), archived AS (
          INSERT INTO public.hrms_document_file_history (offer_id, document_type, file_ref, file_name, source, replaced_by)
          SELECT e.offer_id, $3, p.file_id, p.file_name, p.source, 'staff' FROM previous p JOIN public.hrms_employees e ON e.id = $2 AND e.offer_id IS NOT NULL
        ), swapped AS (
          INSERT INTO public.hrms_employee_documents (employee_id, document_type, source, file_id, file_name, uploaded_at, valid_until)
          SELECT employee_id, $3, 'upload', $1, file_name, clock_timestamp(), NULL FROM pending
          ON CONFLICT (employee_id, document_type) DO UPDATE SET source = 'upload', file_id = EXCLUDED.file_id, file_name = EXCLUDED.file_name,
            uploaded_at = EXCLUDED.uploaded_at, valid_until = NULL
          RETURNING employee_id
        ), trail AS (
          INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, old_value, new_value)
          SELECT p.employee_id, $4, $5, 'edit', 'document:' || $3, (SELECT to_jsonb(file_name) FROM previous), to_jsonb(p.file_name) FROM pending p
        ), audited AS (${audit.sql})
        SELECT EXISTS (SELECT 1 FROM swapped) AS done`, values);
      if (!rows[0].done) return false;
      await deliverAuditEvents(db, audit.id);
      return true;
    },
  };
}
