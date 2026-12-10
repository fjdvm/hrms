import { syncAccessCutoff } from "./access-cutoff-sync";
import { resolveEmployeeWorkplace } from "./workplaces/resolve";
import { ensureHrmsSite } from "./workplaces/ensure-site";
import { isCashier, isPosRole } from "./pos-roles";
import { portalAccessCutOff, type AccessCutOffPortal } from "./portal/access-cutoff";
import { readReplacedFiles } from "./document-replacement-read";
import { documentZip } from "./employee-document-zip";
import { employmentOf } from "./employee-employment";
import { biometricIdProblem } from "./validators/biometric-id";
import { cleanText } from "./validators/text";
import { dropdownProblem } from "./employee-section-rules";
import { CONTACT_COLUMNS, CONTACT_NAME_KEYS, READ_CONTACT_SQL, contactEditAllowed, type EmergencyContact } from "./employee-contact";
import { isClockTime } from "./validators/time";
import { isWorkingDays } from "./validators/weekdays";
import { encryptEmployeeId, decryptEmployeeId } from "./employee-encryption";
import { formatId, idDigits, idProblem } from "./government-ids";
import { database, type Database } from "./database";
import { accessFor } from "./portal/access";
import { DOCUMENT_COUNT, PRE_EMPLOYMENT_DOCUMENTS } from "./offer-documents";
import { AccountRequestError, validateAccountRequest } from "./account-requests";
import { sendBulk, validateBulk } from "./account-request-bulk";
import { markNoAccountBulk, validateNoAccountIds } from "./no-account-bulk";
import { accountRequestStatusFor, PORTAL_STATUSES, type PortalStatus } from "./account-request-status";
import { cancelAccountRequest, fetchAccountRequestOptions, remindAccountRequest, sendAccountRequest } from "./portal/account-requests";
import { gatewayDocumentFiles, type DocumentFiles } from "./document-files";
import { EDITABLE_EMPLOYEE_STATUSES, EMPLOYEE_STATUSES, RELATIONSHIPS, composeAddress, isPlace, type EmployeeStatus } from "./employee-fields";

export const EMPTY_EMPLOYEE_SECTION = "Not provided yet";
// The one place that names the Portal roles allowed to see unmasked IDs and pay, and to act in Onboarding.
const MANAGER_ROLES = ["Admin", "Super Admin", "HRMS Manager"] as const;
export const SENSITIVE_EMPLOYEE_ROLES = MANAGER_ROLES;
export const ONBOARDING_ACTING_ROLES = MANAGER_ROLES;
export const canActInOnboarding = (role: string) => ONBOARDING_ACTING_ROLES.some(r => r === role);
export type AccountState = "Not requested" | "Requested" | "Account created" | "No account needed";
export type OnboardingAction = "request" | "no-account-needed" | "undo-no-account-needed" | "remind" | "cancel";
export type OnboardingFilters = { state?: AccountState; search?: string; position?: string };
export type OnboardingRow = {
  id: number; employeeNumber: string; name: string; initials: string; position: string; branch: string; startDate: string;
  workEmail: string; accountState: AccountState; requestReference: string | null; requestStatus: string | null;
  /** The start date has passed (Manila) and there is still no account or "No account needed". */
  overdue: boolean; /** Set when the account exists but the start date has not arrived: the date they start (leave Onboarding). */
  becomesActiveOn: string | null; actions: OnboardingAction[];
  /** When the active request was sent (ISO), and when and by whom the Portal account was created; null until known. */
  requestedAt: string | null; accountCreatedAt: string | null; accountCreatedBy: string | null;
  /** A Not requested person's most recent request was declined: its reference and when (ISO). The row links to its history. */
  declined: { reference: string; at: string | null } | null;
};
export type RequestStepKey = "requested" | "seen" | "account_created" | "login_sent" | "declined";
export type AccountRequestStep = { key: RequestStepKey; label: string; done: boolean; at: string | null; actor: string | null };
export type AccountRequestStatus = {
  reference: string; status: string; employee: { name: string; employeeNumber: string }; workEmail: string; role: string;
  neededFrom: string; requestedBy: string; requestedAt: string; startDate: string;
  modules: { system: string; names: string[] }[]; steps: AccountRequestStep[];
  /** The start date has passed (Manila) and the account has not been created. */
  overdue: boolean;
  /** Whole days since the admin saw the request; null until seen. */
  daysSinceSeen: number | null;
  /** Set for a Declined request: the administrator's reason and optional message, who declined and when. */
  decline: { reason: string | null; message: string | null; by: string; at: string } | null;
  /** When the admin was last reminded (ISO), or null; the next reminder is allowed 24 hours later. */
  lastReminderAt: string | null;
};
const toIso = (value: string | Date | null) => (value === null ? null : new Date(value).toISOString());
const DOMAIN = "brenraphaels.ph";
const emailPart = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** firstname.lastname@brenraphaels.ph; a single name gives just that name. */
export function defaultWorkEmail(fullName: string) {
  const words = fullName.split(/\s+/u).map(emailPart).filter(Boolean);
  const local = words.length > 1 ? `${words[0]}.${words[words.length - 1]}` : words[0] ?? "employee";
  return `${local}@${DOMAIN}`;
}
export const canSeeEmployeeSensitiveFields = (role: string) => SENSITIVE_EMPLOYEE_ROLES.some(r => r === role);
export { EMPLOYEE_STATUSES, type EmployeeStatus };
export type EmployeeListFilters = { status?: EmployeeStatus; branch?: string; search?: string };
export type EmployeeListRow = {
  id: number; employeeNumber: string; name: string; initials: string; email: string; position: string; department: string | null;
  branch: string; manager: string; startDate: string; documentsSubmitted: number; documentsTotal: number; documentsMissing: number;
  documentsLabel: string; status: EmployeeStatus;
  /** Created by import: shown as "Account not set up" until HR links a Portal account. */
  imported?: boolean;
};
const initialsOf = (name: string) => name.split(/\s+/u).filter(Boolean).slice(0, 2).map(w => Array.from(w)[0].toUpperCase()).join("");
const documentsLabel = (submitted: number, total: number) => submitted >= total ? `${total}/${total} complete` : `${submitted}/${total} · ${total - submitted} missing`;
// Spreadsheet apps run a cell that starts with these as a formula; prefix it so exported names and positions stay text.
const csvCell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** Why a shift was refused, when that is the reason a "validation" error was raised. */
export type ShiftProblem = "shift-incomplete" | "shift-order" | "shift-days";
/** A refusal HR can fix on the Biometric ID field: not digits, or the number belongs to another Employee. */
export type BiometricProblem = "biometric-invalid" | "biometric-taken";
export type WorkplaceProblem = "workplace-invalid" | "branch-locked";
export type FieldProblem = ShiftProblem | BiometricProblem | WorkplaceProblem;
export class EmployeeError extends Error {
  /** `problem` is a sentence already written for Staff (an upload file-storage refused); `detail` names a field problem. */
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found", public readonly detail?: FieldProblem, public readonly problem?: string) {
    super(`Employee: ${reason}${detail ? ` (${detail})` : ""}`);
  }
}
type EmployeeRow = {
  id: number; employeeNumber: string; name: string; email: string; birthday: string | null; sex: string | null;
  civilStatus: string | null; mobile: string | null; homeAddress: string | null;
  addressStreet: string | null; addressBarangay: string | null; addressCity: string | null; addressProvince: string | null; addressZip: string | null;
  position: string; department: string | null; branch: string; startDate: string; status: EmployeeStatus;
  probationEndDate: string | null; offerId: number | null; applicationId: number | null; employmentType: string; biometricId: string | null; importedAt: string | null;
  schedule: string; reportsTo: string; monthlyPay: number | null; signed: boolean; startDateChanges: number;
  shiftStart: string | null; shiftEnd: string | null; workingDays: number[] | null;
};
export type GovernmentIds = { sss: string | null; philhealth: string | null; pagibigMid: string | null; tin: string | null };
const ID_FIELDS = ["sss", "philhealth", "pagibigMid", "tin"] as const;
const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;
const maskId = (value: string) => value.length > 3 ? value.slice(0, 2) + value.slice(2, -1).replace(/[^ -]/gu, "•") + value.slice(-1) : "•".repeat(value.length);
type StoredDocument = { type: string; source: string; fileId: string | null; fileName: string | null; uploadedAt: string | null; validUntil: string | null };

const SECTION_FIELDS: Record<string, Record<string,string>> = {
  personal: { name: 'full_name',email: 'email',birthday: 'birthday',sex: 'sex',civilStatus: 'civil_status',mobile: 'mobile',
    addressStreet: 'address_street',addressBarangay: 'address_barangay',addressCity: 'address_city',addressProvince: 'address_province',addressZip: 'address_zip' },
  employment: { position: 'position',department: 'department',branch: 'branch',employmentType: 'employment_type',biometricId: 'biometric_id',startDate: 'start_date',probationEndDate: 'probation_end_date',reportsTo: 'reports_to',schedule: 'schedule',shiftStart: 'shift_start',shiftEnd: 'shift_end',workingDays: 'working_days',status: 'status' },
  emergencyContact: CONTACT_COLUMNS,
  contract: { monthlyPay: 'monthly_salary' },
};
export type EmployeeSection = 'personal' | 'employment' | 'emergencyContact' | 'contract';
export type EmployeeAudit = { id: string; actorId: string; actorName: string; kind: string; field: string; oldValue: unknown; newValue: unknown; occurredAt: string };
export type EmployeeHistory = Omit<EmployeeAudit,'actorId'> & { effectiveDate: string };
function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
/** The shift constraints, by name, and the specific problem each one reports when a write breaks it. */
const SHIFT_PROBLEMS: Record<string, ShiftProblem> = {
  hrms_employee_shift_complete: "shift-incomplete", hrms_employee_shift_order: "shift-order", hrms_employee_working_days: "shift-days",
};
async function requireEmployee(id: number, db: Database) {
  if (!validId(id)) throw new EmployeeError('validation');
  if (!(await db.query('SELECT id FROM public.hrms_employees WHERE id=$1',[id])).rows.length) throw new EmployeeError('not-found');
}

/** Session-scoped Employee Information boundary. Every operation validates the Module with the Portal. */
export function employeesFor(sessionHandle: string | undefined, db: Database = database,
  files: DocumentFiles = gatewayDocumentFiles(), now: () => Date = () => new Date(), cutoffPortal: AccessCutOffPortal = portalAccessCutOff) {
  async function authorise(module: "Employee Information" | "Employee Onboarding" = "Employee Information") {
    const access = await accessFor(sessionHandle).check(module);
    if (access.decision !== "allowed") throw new EmployeeError(access.decision);
    return access.staff;
  }
  async function employeeDocuments(id: number, offerId: number | null, applicationId: number | null) {
    const { rows: documents } = await db.query<StoredDocument>(`SELECT document_type AS type, source, file_id AS "fileId", file_name AS "fileName",
      COALESCE(uploaded_at, (SELECT od.submitted_at FROM public.hrms_offer_documents od
        WHERE od.offer_id = $2 AND od.document_type = hrms_employee_documents.document_type
          AND od.file_id = hrms_employee_documents.file_id AND hrms_employee_documents.source = 'upload'))::text AS "uploadedAt",
      valid_until::text AS "validUntil" FROM public.hrms_employee_documents WHERE employee_id = $1`, [id,offerId]);
    // At hire, Application-source links retain the applicant_documents id, while upload links retain the gateway file id.
    // Resolve only files belonging to this Application's Applicant, without requiring the Applications Module.
    if (documents.some(d => d.source === "application" && d.fileId)) {
      const { rows: applicationFiles } = await db.query<{ id: string; fileId: string | null; uploadedAt: string | null }>(`
        SELECT d.id::text, d.file_id AS "fileId", d.created_at::text AS "uploadedAt"
        FROM public.applicant_documents d JOIN public.applications a ON a.applicant_id = d.applicant_id
        WHERE a.id = $1 AND d.id::text = ANY($2::text[])`,
        [applicationId, documents.filter(d => d.source === "application").map(d => d.fileId)]);
      for (const document of documents.filter(d => d.source === "application")) {
        const file = applicationFiles.find(f => f.id === document.fileId);
        document.fileId = file?.fileId ?? null;
        document.uploadedAt ??= file?.uploadedAt ?? null;
      }
    }
    return documents;
  }
  async function readList({ status, branch, search }: EmployeeListFilters) {
    await authorise();
    if ((status !== undefined && !EMPLOYEE_STATUSES.includes(status)) ||
      (branch !== undefined && (typeof branch !== "string" || branch.length > 100)) ||
      (search !== undefined && (typeof search !== "string" || search.length > 100))) throw new EmployeeError("validation");
    const term = search?.trim().replace(/[\\%_]/g, "\\$&");
    // Counts and summary describe the Branch and search narrowing, so the tabs always add up to All.
    const { rows } = await db.query<Omit<EmployeeListRow, "initials" | "documentsTotal" | "documentsMissing" | "documentsLabel">>(`
      SELECT e.id, e.employee_number AS "employeeNumber", e.full_name AS name, e.email, e.position, e.department, e.branch,
        COALESCE(e.reports_to, '') AS manager, e.start_date::text AS "startDate", e.status, e.imported_at IS NOT NULL AS imported,
        (SELECT count(*)::int FROM public.hrms_employee_documents d WHERE d.employee_id = e.id
          AND (d.file_id IS NOT NULL OR (d.file_name IS NOT NULL AND d.uploaded_at IS NOT NULL))) AS "documentsSubmitted"
      FROM public.hrms_employees e
      WHERE ($1::text IS NULL OR e.branch = $1)
        AND ($2::text IS NULL OR e.full_name ILIKE '%' || $2 || '%' OR e.employee_number ILIKE '%' || $2 || '%')
      ORDER BY e.employee_number`, [branch || null, term || null]);
    const all = rows.map(r => ({ ...r, initials: initialsOf(r.name), documentsTotal: DOCUMENT_COUNT,
      documentsMissing: DOCUMENT_COUNT - r.documentsSubmitted, documentsLabel: documentsLabel(r.documentsSubmitted, DOCUMENT_COUNT) }));
    const { rows: branches } = await db.query<{ branch: string }>(`SELECT DISTINCT branch FROM public.hrms_employees ORDER BY branch`);
    return {
      rows: status ? all.filter(r => r.status === status) : all,
      counts: { all: all.length, ...Object.fromEntries(EMPLOYEE_STATUSES.map(s => [s, all.filter(r => r.status === s).length])) } as Record<"all" | EmployeeStatus, number>,
      summary: { employees: all.length, onboarding: all.filter(r => r.status === "Onboarding").length, missingDocuments: all.filter(r => r.documentsMissing > 0).length },
      branches: branches.map(b => b.branch),
    };
  }
  async function readOnboarding({ state, search, position }: OnboardingFilters) {
    const staff = await authorise("Employee Onboarding");
    const states: string[] = ["Not requested", "Requested", "Account created", "No account needed"];
    if ((state !== undefined && !states.includes(state)) || (search !== undefined && (typeof search !== "string" || search.length > 100))
      || (position !== undefined && (typeof position !== "string" || position.length > 100))) throw new EmployeeError("validation");
    const term = search?.trim().replace(/[\\%_]/g, "\\$&");
    const today = now().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    // The active request (not cancelled or declined) decides the state; otherwise the "No account needed" decision; otherwise none.
    const { rows } = await db.query<{ id: number; employeeNumber: string; name: string; position: string; branch: string; startDate: string;
      noAccountNeeded: boolean; requestStatus: string | null; requestReference: string | null; requestEmail: string | null;
      requestedAt: string | Date | null; accountCreatedAt: string | Date | null; accountCreatedBy: string | null; declinedAt: string | Date | null }>(`
      SELECT e.id, e.employee_number AS "employeeNumber", e.full_name AS name, e.position, e.branch, e.start_date::text AS "startDate",
        e.no_account_needed_at IS NOT NULL AS "noAccountNeeded", r.status AS "requestStatus", r.reference AS "requestReference", r.work_email AS "requestEmail",
        r.created_at AS "requestedAt", r.account_created_at AS "accountCreatedAt", r.account_created_by AS "accountCreatedBy", r.declined_at AS "declinedAt"
      FROM public.hrms_employees e
      LEFT JOIN LATERAL (SELECT status, reference, work_email, created_at, account_created_at, account_created_by,
          (SELECT v.occurred_at FROM public.hrms_account_request_events v WHERE v.request_id = q.id AND v.status = 'declined') AS declined_at
        FROM public.hrms_account_requests q WHERE q.employee_id = e.id
        ORDER BY (q.status IN ('requested','seen','account_created','login_sent')) DESC, q.id DESC LIMIT 1) r ON true
      WHERE e.status = 'Onboarding'
        AND ($1::text IS NULL OR e.full_name ILIKE '%' || $1 || '%' OR e.employee_number ILIKE '%' || $1 || '%')
        AND ($2::text IS NULL OR e.position = $2)
      ORDER BY e.start_date, e.employee_number`, [term || null, position || null]);
    // Every position among the people onboarding, so the filter lists them all whatever is chosen.
    const positions = (await db.query<{ position: string }>(`SELECT DISTINCT position FROM public.hrms_employees WHERE status = 'Onboarding' ORDER BY position`)).rows.map(r => r.position);
    const acting = canActInOnboarding(staff.role);
    const all = rows.map((r): OnboardingRow => {
      const active = r.requestStatus && ["requested", "seen", "account_created", "login_sent"].includes(r.requestStatus);
      const accountState: AccountState = active ? (r.requestStatus === "requested" || r.requestStatus === "seen" ? "Requested" : "Account created")
        : r.noAccountNeeded ? "No account needed" : "Not requested";
      const actions: OnboardingAction[] = !acting ? [] : accountState === "Not requested" ? ["request", "no-account-needed"]
        : accountState === "Requested" ? ["remind", "cancel"] : accountState === "No account needed" ? ["undo-no-account-needed"] : [];
      return { id: r.id, employeeNumber: r.employeeNumber, name: r.name, initials: initialsOf(r.name), position: r.position, branch: r.branch,
        startDate: r.startDate, workEmail: active ? r.requestEmail! : defaultWorkEmail(r.name), accountState,
        requestReference: r.requestReference, requestStatus: r.requestStatus,
        requestedAt: active ? toIso(r.requestedAt) : null, accountCreatedAt: active ? toIso(r.accountCreatedAt) : null, accountCreatedBy: active ? r.accountCreatedBy : null,
        declined: accountState === "Not requested" && r.requestStatus === "declined" ? { reference: r.requestReference!, at: toIso(r.declinedAt) } : null,
        overdue: r.startDate < today && (accountState === "Not requested" || accountState === "Requested"),
        becomesActiveOn: accountState === "Account created" && r.startDate > today ? r.startDate : null, actions };
    });
    const count = (s: AccountState) => all.filter(r => r.accountState === s).length;
    return {
      rows: state ? all.filter(r => r.accountState === state) : all,
      counts: { all: all.length, needsAccount: count("Not requested"), requested: count("Requested"),
        accountCreated: count("Account created"), noAccountNeeded: count("No account needed") },
      summary: { needsAccount: count("Not requested"), requested: count("Requested"), accountCreated: count("Account created") },
      canAct: acting, positions,
    };
  }
  /** The active request's details and progress for the status panel. Read-only, so any holder of the Module may read it. */
  async function readAccountRequestStatus(employeeId: number, reference?: string): Promise<AccountRequestStatus> {
    await authorise("Employee Onboarding");
    if (!validId(employeeId) || (reference !== undefined && (typeof reference !== "string" || !/^RQ-\d{4,9}$/.test(reference)))) throw new EmployeeError("validation");
    const { rows } = await db.query<{ id: number; reference: string; status: string; name: string; employeeNumber: string; startDate: string; workEmail: string;
      role: string; neededFrom: string; requestedBy: string; requestedAt: string | Date; lastReminderAt: string | Date | null; modules: { name: string; system: string }[] }>(`
      SELECT q.id, q.reference, q.status, e.full_name AS name, e.employee_number AS "employeeNumber", e.start_date::text AS "startDate", q.work_email AS "workEmail",
        q.portal_role AS role, q.access_needed_from::text AS "neededFrom", q.requester_name AS "requestedBy", q.created_at AS "requestedAt", q.last_reminder_at AS "lastReminderAt", q.requested_modules AS modules
      FROM public.hrms_account_requests q JOIN public.hrms_employees e ON e.id = q.employee_id
      WHERE q.employee_id = $1 AND (${reference === undefined ? "q.status IN ('requested','seen','account_created','login_sent')" : "q.reference = $2 AND q.status = 'declined'"})`,
      reference === undefined ? [employeeId] : [employeeId, reference]);
    const request = rows[0];
    if (!request) throw new EmployeeError("not-found");
    const { rows: events } = await db.query<{ status: string; actor: string; at: string | Date; reason: string | null; message: string | null }>(
      `SELECT status, actor_name AS actor, occurred_at AS at, reason, message FROM public.hrms_account_request_events WHERE request_id = $1`, [request.id]);
    const first = request.name.split(/\s+/u)[0];
    const labels: [RequestStepKey, string][] = [["requested", "Sent to admin portal"], ["seen", "Seen by admin"], ["account_created", "Account created"], ["login_sent", `Login details sent to ${first}`]];
    const declined = request.status === "declined";
    const declinedEvent = declined ? events.find(e => e.status === "declined") : undefined;
    if (declined) labels.splice(2, 2, ["declined", "Request declined"]);
    const steps = labels.map(([key, label]): AccountRequestStep => {
      const event = events.find(e => e.status === key);
      return { key, label, done: !!event, at: event ? toIso(event.at) : null, actor: event?.actor ?? null };
    });
    // A declined request never reaches the later steps; show only what happened.
    const shown = declined ? steps.filter(step => step.done) : steps;
    const manila = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    const today = manila(now());
    const seen = steps[1].at;
    const daysSinceSeen = seen ? Math.max(0, Math.round((Date.parse(today) - Date.parse(manila(new Date(seen)))) / 86_400_000)) : null;
    const grouped = new Map<string, string[]>();
    for (const item of request.modules) grouped.set(item.system, [...(grouped.get(item.system) ?? []), item.name]);
    return { reference: request.reference, status: request.status, employee: { name: request.name, employeeNumber: request.employeeNumber },
      workEmail: request.workEmail, role: request.role, neededFrom: request.neededFrom, requestedBy: request.requestedBy,
      requestedAt: toIso(request.requestedAt)!, startDate: request.startDate,
      modules: [...grouped].map(([system, names]) => ({ system, names })), steps: shown,
      overdue: !declined && request.startDate < today && !steps[2].done, daysSinceSeen, lastReminderAt: toIso(request.lastReminderAt),
      decline: declined ? { reason: declinedEvent?.reason ?? null, message: declinedEvent?.message ?? null, by: declinedEvent?.actor ?? "Portal administrator", at: toIso(declinedEvent?.at ?? request.requestedAt)! } : null };
  }
  /** Only Admin, Super Admin and HRMS Manager act in Onboarding; everyone else holding the Module reads. */
  async function authoriseActor() {
    let staff;
    try { staff = await authorise("Employee Onboarding"); }
    catch (error) { throw error instanceof EmployeeError ? new AccountRequestError(error.reason === "validation" || error.reason === "not-found" ? "unavailable" : error.reason) : error; }
    if (!canActInOnboarding(staff.role)) throw new AccountRequestError("denied");
    return staff;
  }
  /** Why a "No account needed" change did nothing: no such person, or the person is no longer in a state that allows it. */
  async function explainRefusal(employeeId: number): Promise<never> {
    const { rows } = await db.query<{ id: number }>(`SELECT id FROM public.hrms_employees WHERE id = $1`, [employeeId]);
    throw new AccountRequestError(rows[0] ? "conflict" : "not-found");
  }
  const REMIND_INTERVAL_MS = 24 * 60 * 60 * 1000;
  type OpenRequest = { id: number; status: string; lastReminderAt: Date | null };
  /** Remind and cancel apply to one request by its reference, only while it is Requested or Seen. */
  async function openRequest(reference: unknown): Promise<OpenRequest> {
    if (typeof reference !== "string" || !/^RQ-\d{4,9}$/.test(reference)) throw new AccountRequestError("validation");
    const { rows } = await db.query<OpenRequest>(`SELECT id, status, last_reminder_at AS "lastReminderAt" FROM public.hrms_account_requests WHERE reference = $1`, [reference]);
    if (!rows[0]) throw new AccountRequestError("not-found");
    if (!["requested", "seen"].includes(rows[0].status)) throw new AccountRequestError("conflict", {}, { status: rows[0].status });
    return rows[0];
  }
  /** The Portal said the request is no longer open: its answer wins, so HRMS takes the status it reports and tells the caller. */
  async function portalWins(reference: string, said: string): Promise<never> {
    const status = PORTAL_STATUSES.find((s): s is PortalStatus => s === said);
    if (status) await accountRequestStatusFor(db, now).receive({ reference, status, actor: "Portal", occurredAt: now().toISOString() }).catch(() => {});
    const { rows } = await db.query<{ status: string }>(`SELECT status FROM public.hrms_account_requests WHERE reference = $1`, [reference]);
    throw new AccountRequestError("conflict", {}, { status: rows[0]?.status ?? said });
  }
  return {
    /**
     * Nudges the Portal's administrators about an open request. Allowed only while Requested or Seen, once per 24 hours per request.
     * The allowance is claimed in the database before the Portal is called, so a double click sends one reminder, and it is given back
     * if the Portal could not be told.
     */
    async remindAccountRequest(reference: string) {
      const staff = await authoriseActor();
      const request = await openRequest(reference);
      const at = now();
      const earliest = new Date(at.getTime() - REMIND_INTERVAL_MS);
      const { rows: claimed } = await db.query<{ id: number }>(`UPDATE public.hrms_account_requests SET last_reminder_at = $2
        WHERE reference = $1 AND status IN ('requested','seen') AND (last_reminder_at IS NULL OR last_reminder_at <= $3) RETURNING id`, [reference, at.toISOString(), earliest.toISOString()]);
      if (!claimed[0]) {
        const { rows } = await db.query<{ status: string; lastReminderAt: Date | null }>(`SELECT status, last_reminder_at AS "lastReminderAt" FROM public.hrms_account_requests WHERE reference = $1`, [reference]);
        if (!["requested", "seen"].includes(rows[0].status)) throw new AccountRequestError("conflict", {}, { status: rows[0].status });
        throw new AccountRequestError("too-soon", {}, { retryAt: new Date(new Date(rows[0].lastReminderAt ?? request.lastReminderAt ?? at).getTime() + REMIND_INTERVAL_MS).toISOString() });
      }
      const sent = await remindAccountRequest(reference).catch((): { ok: false; reason: "unavailable" } => ({ ok: false, reason: "unavailable" }));
      if (!sent.ok) {
        await db.query(`UPDATE public.hrms_account_requests SET last_reminder_at = $2 WHERE reference = $1 AND last_reminder_at = $3`,
          [reference, request.lastReminderAt ? new Date(request.lastReminderAt).toISOString() : null, at.toISOString()]);
        if (sent.reason === "conflict") return portalWins(reference, sent.status);
        throw new AccountRequestError("unavailable");
      }
      await db.query(`INSERT INTO public.hrms_account_request_events (request_id,status,actor_name,occurred_at) VALUES ($1,'reminded',$2,$3)`, [request.id, staff.name, at.toISOString()]);
      return { reference, remindedAt: at.toISOString() };
    },
    /**
     * Withdraws an open request. Allowed only while Requested or Seen. The Portal is told first; if it is unreachable nothing changes and the
     * caller is told. If the Portal says the account already exists (a race with an admin), its answer wins: HRMS takes the status it reports
     * and the cancel is refused.
     */
    async cancelAccountRequest(reference: string) {
      const staff = await authoriseActor();
      await openRequest(reference);
      const sent = await cancelAccountRequest(reference).catch((): { ok: false; reason: "unavailable" } => ({ ok: false, reason: "unavailable" }));
      if (!sent.ok) {
        if (sent.reason === "conflict") return portalWins(reference, sent.status);
        throw new AccountRequestError("unavailable");
      }
      // The same rules as the Portal's own webhook: one cancelled event with the Staff member as actor; an account that appeared meanwhile wins.
      await accountRequestStatusFor(db, now).receive({ reference, status: "cancelled", actor: staff.name, occurredAt: now().toISOString() });
      const { rows } = await db.query<{ status: string }>(`SELECT status FROM public.hrms_account_requests WHERE reference = $1`, [reference]);
      if (rows[0]?.status !== "cancelled") throw new AccountRequestError("conflict", {}, { status: rows[0]?.status });
      return { reference, status: "cancelled" as const };
    },
    /** The Portal's Roles (with access-template Modules) and Modules per system, fetched on demand for the Request dialog. */
    async accountRequestOptions() {
      await authoriseActor();
      const options = await fetchAccountRequestOptions();
      if (!options) throw new AccountRequestError("unavailable");
      return options;
    },
    /**
     * Sends an Account request for an Onboarding Employee record. The row is created first, so the database settles a double click
     * or a concurrent request (one active request per Employee record and per work email); if the Portal then refuses or cannot be
     * reached, the row is removed again and the caller is told, so nothing is left claiming a request that was never sent.
     */
    async requestAccount(employeeId: number, rawInput: unknown) {
      const staff = await authoriseActor();
      if (!validId(employeeId)) throw new AccountRequestError("validation");
      const input = validateAccountRequest(rawInput);
      const { rows: found } = await db.query<{ name: string; email: string; mobile: string | null; position: string; branch: string; startDate: string; status: string }>(
        `SELECT full_name AS name, email, mobile, position, branch, start_date::text AS "startDate", status FROM public.hrms_employees WHERE id = $1`, [employeeId]);
      const employee = found[0];
      if (!employee) throw new AccountRequestError("not-found");
      if (employee.status !== "Onboarding") throw new AccountRequestError("conflict");
      const neededFrom = input.neededFrom ?? employee.startDate;
      // Refuse the common cases before a reference is drawn, so a refusal does not use up an RQ number. The unique indexes
      // still settle a race between two sends.
      const { rows: active } = await db.query<{ forEmployee: boolean; forEmail: boolean }>(`SELECT
        EXISTS (SELECT 1 FROM public.hrms_account_requests WHERE employee_id = $1 AND status IN ('requested','seen','account_created','login_sent')) AS "forEmployee",
        EXISTS (SELECT 1 FROM public.hrms_account_requests WHERE lower(work_email) = $2 AND status IN ('requested','seen','account_created','login_sent')) AS "forEmail"`,
        [employeeId, input.workEmail]);
      if (active[0].forEmployee) throw new AccountRequestError("conflict");
      if (active[0].forEmail) throw new AccountRequestError("email-taken", { workEmail: "That work email is already used by another request." });
      const options = await fetchAccountRequestOptions();
      if (!options) throw new AccountRequestError("unavailable");
      const role = options.roles.find(r => String(r.id) === String(input.roleId));
      if (!role) throw new AccountRequestError("validation", { roleId: "Choose a Role from the Portal's list." });
      const modules = options.systems.flatMap(system => system.modules.map(module => ({ ...module, system: system.name })));
      const chosen = input.moduleIds.map(id => modules.find(module => String(module.id) === String(id)));
      if (chosen.some(module => !module)) throw new AccountRequestError("validation", { moduleIds: "Choose Modules from the Portal's list." });
      let created: { id: number; reference: string };
      try {
        const { rows } = await db.query<{ id: number; reference: string }>(`INSERT INTO public.hrms_account_requests
          (employee_id,status,work_email,portal_role,requested_modules,access_needed_from,note,personal_email,requester_id,requester_name)
          VALUES ($1,'requested',$2,$3,$4::jsonb,$5,$6,$7,$8,$9) RETURNING id, reference`,
          [employeeId, input.workEmail, role.name, JSON.stringify(chosen.map(module => ({ id: module!.id, name: module!.name, system: module!.system }))),
            neededFrom, input.note, employee.email, staff.id ?? staff.username, staff.name]);
        created = rows[0];
      } catch (error) {
        const { code, constraint, message } = error as { code?: string; constraint?: string; message?: string };
        if (code === "23505" && `${constraint} ${message}`.includes("work_email")) throw new AccountRequestError("email-taken", { workEmail: "That work email is already used by another request." });
        if (code === "23505") throw new AccountRequestError("conflict");
        throw error;
      }
      const sent = await sendAccountRequest({
        reference: created.reference,
        employee: { name: employee.name, workEmail: input.workEmail, personalEmail: employee.email, mobile: employee.mobile,
          position: employee.position, branch: employee.branch, startDate: employee.startDate },
        roleId: role.id, moduleIds: chosen.map(module => module!.id), neededFrom, note: input.note, requestedBy: { name: staff.name },
      }).catch(() => ({ ok: false as const, reason: "unavailable" as const }));
      if (!sent.ok) {
        await db.query(`DELETE FROM public.hrms_account_requests WHERE id = $1`, [created.id]);
        throw sent.reason === "email-taken"
          ? new AccountRequestError("email-taken", { workEmail: "A Portal user already has that work email." })
          : new AccountRequestError("unavailable");
      }
      await db.query(`INSERT INTO public.hrms_account_request_events (request_id,status,actor_name) VALUES ($1,'requested',$2)`, [created.id, staff.name]);
      return { reference: created.reference, status: "requested" as const };
    },
    /** Sends many Account requests at once, one per hire, each refused or sent on its own. Same authority as one request. */
    async requestAccounts(rawInput: unknown) {
      const staff = await authoriseActor();
      return sendBulk({ db, staff, input: validateBulk(rawInput), requestOne: (id, input) => this.requestAccount(id, input) });
    },
    /** The status panel's read: request details, who sent it, and each progress step with time and actor. */
    accountRequestStatus: (employeeId: number, reference?: string) => readAccountRequestStatus(employeeId, reference),

    /**
     * Marks an Onboarding person "No account needed", logged with who and when by the Employee audit trigger. Only for someone with
     * no active request. It does not start them: that happens by itself on the start date (the daily job), never on a button.
     */
    async setNoAccountNeeded(employeeId: number) {
      const staff = await authoriseActor();
      if (!validId(employeeId)) throw new AccountRequestError("validation");
      const { rows } = await db.query<{ id: number }>(`WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id',$2,true), set_config('hrms.actor_name',$3,true))
        UPDATE public.hrms_employees e SET no_account_needed_at = $4::timestamptz, no_account_needed_by = $2 FROM actor
        WHERE e.id = $1 AND e.status = 'Onboarding' AND e.no_account_needed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.hrms_account_requests q WHERE q.employee_id = e.id AND q.status IN ('requested','seen','account_created','login_sent'))
        RETURNING e.id`, [employeeId, staff.id ?? staff.username, staff.name, now().toISOString()]);
      if (!rows[0]) await explainRefusal(employeeId);
    },
    /** Marks many Onboarding people "No account needed" at once, each through the single action. Same authority as one. */
    async setNoAccountNeededMany(rawIds: unknown) {
      const staff = await authoriseActor();
      return markNoAccountBulk({ db, staff, ids: validateNoAccountIds(rawIds), markOne: (id) => this.setNoAccountNeeded(id) });
    },
    /** Undoes "No account needed", logged the same way. Only until the person has started. */
    async undoNoAccountNeeded(employeeId: number) {
      const staff = await authoriseActor();
      if (!validId(employeeId)) throw new AccountRequestError("validation");
      const { rows } = await db.query<{ id: number }>(`WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id',$2,true), set_config('hrms.actor_name',$3,true))
        UPDATE public.hrms_employees e SET no_account_needed_at = NULL, no_account_needed_by = NULL FROM actor
        WHERE e.id = $1 AND e.status = 'Onboarding' AND e.no_account_needed_at IS NOT NULL RETURNING e.id`, [employeeId, staff.id ?? staff.username, staff.name]);
      if (!rows[0]) await explainRefusal(employeeId);
    },
    /** Onboarding: every Onboarding Employee record with its account state. Started records never appear. Read-only unless the role may act. */
    onboarding: (filters: OnboardingFilters = {}) => readOnboarding(filters),
    /** The Employee list: rows, tab counts, summary and Branch options. Never includes government IDs or pay. */
    list: (filters: EmployeeListFilters = {}) => readList(filters),
    /** Stream the Digital 201 folder after recording the download attempt. */
    async downloadDocuments(id: number, signal?: AbortSignal) {
      const staff = await authorise();
      await requireEmployee(id, db);
      const { rows } = await db.query<{ offerId: number; applicationId: number }>(
        'SELECT offer_id AS "offerId", application_id AS "applicationId" FROM public.hrms_employees WHERE id=$1', [id]);
      const documents = await employeeDocuments(id, rows[0].offerId, rows[0].applicationId);
      await db.query(`INSERT INTO public.hrms_employee_audit(employee_id,actor_id,actor_name,kind,field)
        VALUES($1,$2,$3,'download','documents')`, [id,staff.id ?? staff.username,staff.name]);
      return new Response(documentZip(documents, files, signal), { headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="employee-${id}-digital-201.zip"`,
        'Cache-Control': 'private, no-store',
      } });
    },
    /** Opens one Pre-employment Document: a redirect to a storage address made just now, after recording the view. */
    async viewDocument(id: number, type: string) {
      const staff = await authorise();
      if (!PRE_EMPLOYMENT_DOCUMENTS.some(d => d.type === type)) throw new EmployeeError("validation");
      await requireEmployee(id, db);
      const { rows } = await db.query<{ offerId: number; applicationId: number }>(
        'SELECT offer_id AS "offerId", application_id AS "applicationId" FROM public.hrms_employees WHERE id=$1', [id]);
      const document = (await employeeDocuments(id, rows[0].offerId, rows[0].applicationId)).find(d => d.type === type);
      if (!document?.fileId) throw new EmployeeError("not-found");
      let location: string;
      try { location = await files.viewUrl(document.fileId); } catch {
        console.error("Employee Document File unavailable", { id, type });
        throw new EmployeeError("unavailable");
      }
      await db.query(`INSERT INTO public.hrms_employee_audit(employee_id,actor_id,actor_name,kind,field)
        VALUES($1,$2,$3,'reveal',$4)`, [id,staff.id ?? staff.username,staff.name,`document:${type}`]);
      return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "private, no-store" } });
    },
    /** CSV of the current list. Columns are fixed and exclude government IDs and pay for every role. */
    async exportCsv(filters: EmployeeListFilters = {}): Promise<string> {
      const { rows } = await readList(filters);
      const records = [
        ["Employee ID", "Name", "Email", "Position", "Department", "Branch", "Manager", "Start date", "Documents", "Status"],
        ...rows.map(r => [r.employeeNumber, r.name, r.email, r.position, r.department ?? "", r.branch, r.manager, r.startDate, r.documentsLabel, r.status]),
      ];
      return records.map(record => record.map(csvCell).join(",")).join("\r\n") + "\r\n";
    },
    /** Internal write seam for Employee editors; encryption and edit auditing are inseparable. Replaces all four fields. */
    async replaceGovernmentIds(id: number, input: Partial<GovernmentIds>) {
      const staff = await authorise();
      if (!canSeeEmployeeSensitiveFields(staff.role)) throw new EmployeeError("denied");
      if (!validId(id) || !input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(f => !ID_FIELDS.includes(f as typeof ID_FIELDS[number])) ||
        ID_FIELDS.some(f => input[f] != null && (typeof input[f] !== "string" || !input[f]!.trim() || input[f]!.length > 100 || idProblem(f, input[f]!)))) throw new EmployeeError("validation");
      // Digits only are stored; the dashes are display.
      const values = ID_FIELDS.map(f => input[f] == null ? null : encryptEmployeeId(idDigits(input[f]!.trim()), id, f));
      const { rows } = await db.query<{ employee_id: number }>(`WITH actor AS MATERIALIZED (
        SELECT set_config('hrms.actor_id',$6,true),set_config('hrms.actor_name',$7,true)
      ) INSERT INTO public.hrms_employee_government_ids (employee_id,sss,philhealth,pagibig_mid,tin)
        SELECT e.id,$2,$3,$4,$5 FROM public.hrms_employees e CROSS JOIN actor WHERE e.id = $1
        ON CONFLICT (employee_id) DO UPDATE SET sss = EXCLUDED.sss, philhealth = EXCLUDED.philhealth,
          pagibig_mid = EXCLUDED.pagibig_mid, tin = EXCLUDED.tin RETURNING employee_id`,
        [id,...values,staff.id ?? staff.username,staff.name]);
      if (!rows[0]) throw new EmployeeError("not-found");
    },
    async editSection(id: number, section: EmployeeSection, input: Record<string, unknown>, effectiveDate?: string) {
      const staff = await authorise();
      if (!validId(id) || !Object.hasOwn(SECTION_FIELDS, section) || !input || typeof input !== 'object' || Array.isArray(input)) throw new EmployeeError('validation');
      if (section === 'contract' && !canSeeEmployeeSensitiveFields(staff.role)) throw new EmployeeError('denied');
      const fields = SECTION_FIELDS[section];
      const entries = Object.entries(input);
      if (!entries.length || entries.some(([key]) => !Object.hasOwn(fields,key))) throw new EmployeeError('validation');
      const today = now().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
      if (effectiveDate !== undefined && !validDate(effectiveDate)) throw new EmployeeError('validation');
      const shift = Object.fromEntries(entries.filter(([key]) => ['shiftStart','shiftEnd','workingDays'].includes(key)));
      for (const key of ['shiftStart','shiftEnd']) {
        const value = shift[key];
        if (value !== undefined && value !== null && (typeof value !== 'string' || !isClockTime(value))) throw new EmployeeError('validation');
      }
      // Overnight shifts are refused here for a bypassing request; the database refuses the one-sided cases against the stored shift.
      if (typeof shift.shiftStart === 'string' && typeof shift.shiftEnd === 'string' && shift.shiftEnd <= shift.shiftStart) throw new EmployeeError('validation','shift-order');
      if (shift.workingDays !== undefined && shift.workingDays !== null) {
        const days = shift.workingDays;
        if (!isWorkingDays(days)) throw new EmployeeError('validation','shift-days');
      }
      for (const [key,value] of entries) {
        if (['shiftStart','shiftEnd','workingDays'].includes(key)) continue;
        if (key === 'monthlyPay') {
          if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) throw new EmployeeError('validation');
        } else if (value !== null && (typeof value !== 'string' || !value.trim() || value.length > 1000)) throw new EmployeeError('validation');
        if (['name','email','position','branch','startDate','employmentType','schedule','reportsTo'].includes(key) && (typeof value !== 'string' || !value.trim())) throw new EmployeeError('validation');
        if (['birthday','startDate','probationEndDate'].includes(key) && value !== null && (!validDate(value) || (key === 'birthday' && (value as string) > today))) throw new EmployeeError('validation');
        if (key === 'mobile' && value !== null && !/^(09|\+639)\d{9}$/.test(String(value))) throw new EmployeeError('validation');
        if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) throw new EmployeeError('validation');
        if (key === 'biometricId' && value !== null && (typeof value !== 'string' || biometricIdProblem(value))) throw new EmployeeError('validation','biometric-invalid');
        if (key === 'status' && !EDITABLE_EMPLOYEE_STATUSES.includes(value as EmployeeStatus)) throw new EmployeeError('validation');
        if (key === 'relationship' && value !== null && !RELATIONSHIPS.includes(String(value).trim() as typeof RELATIONSHIPS[number])) throw new EmployeeError('validation');
        if (key === 'addressZip' && value !== null && !/^\d{4}$/.test(String(value).trim())) throw new EmployeeError('validation');
      }
      // Province and city travel together, and the city must belong to the province.
      if (section === 'personal' && ('addressProvince' in input || 'addressCity' in input)) {
        const province = input.addressProvince, city = input.addressCity;
        if (!('addressProvince' in input && 'addressCity' in input)) throw new EmployeeError('validation');
        if ((province === null) !== (city === null) || (typeof province === 'string' && !isPlace(province.trim(), String(city).trim()))) throw new EmployeeError('validation');
      }
      if (await dropdownProblem(db, id, section, input)) throw new EmployeeError('validation');
      if (section === 'emergencyContact') {
        const { rows: stored } = await db.query<EmergencyContact>(READ_CONTACT_SQL, [id]);
        if (!contactEditAllowed(input, stored[0] ?? null)) throw new EmployeeError('validation');
      }
      // The Branch is a Workplace: it is saved with the workplace's id and its canonical name, and a closed or unknown workplace is refused.
      const branchEntry = section === 'employment' ? entries.find(([key]) => key === 'branch') : undefined;
      // A Cashier's workplace is set by the POS (ADR 0012): HR cannot change it by hand while the Employee stays a Cashier.
      if (branchEntry) {
        const stored = (await db.query<{ position: string; branch: string }>(`SELECT position, branch FROM public.hrms_employees WHERE id = $1`,[id])).rows[0];
        const staysCashier = isCashier(typeof input.position === 'string' ? input.position : stored?.position);
        if (stored && isCashier(stored.position) && staysCashier && String(branchEntry[1]).trim() !== stored.branch) throw new EmployeeError('validation','branch-locked');
      }
      let workplace = branchEntry ? await resolveEmployeeWorkplace(db,id,String(branchEntry[1])) : undefined;
      // "Custom" for a role that is not a POS role: an unknown name is added as an HRMS site (a POS role's Branch must come from the POS list).
      if (branchEntry && !workplace) {
        const position = typeof input.position === 'string' ? input.position : (await db.query<{ position: string }>(`SELECT position FROM public.hrms_employees WHERE id = $1`,[id])).rows[0]?.position;
        if (!isPosRole(position)) {
          const site = await ensureHrmsSite(db,staff,branchEntry[1]);
          if ('id' in site) workplace = await resolveEmployeeWorkplace(db,id,site.name);
        }
      }
      if (branchEntry) {
        if (!workplace) throw new EmployeeError('validation','workplace-invalid');
        branchEntry[1] = workplace.name;
      }
      const values: unknown[] = [id,staff.id ?? staff.username,staff.name,effectiveDate ?? today];
      const columns = entries.map(([key,value]) => {
        values.push(typeof value === 'string' ? (section === 'emergencyContact' && (CONTACT_NAME_KEYS as readonly string[]).includes(key) ? cleanText(value) : value.trim()) : key === 'workingDays' && Array.isArray(value) ? [...new Set(value as number[])].sort((a,b) => a-b) : value);
        return { column: fields[key], parameter: `$${values.length}${key === 'workingDays' ? '::smallint[]' : ''}` };
      });
      if (workplace?.workplaceId != null) { values.push(workplace.workplaceId); columns.push({ column: 'workplace_id', parameter: '$' + values.length }); }
      const actor = `WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id',$2,true),set_config('hrms.actor_name',$3,true),set_config('hrms.effective_date',$4,true))`;
      const sql = section === 'emergencyContact'
        ? `${actor} INSERT INTO public.hrms_employee_emergency_contacts(employee_id,${columns.map(c => c.column).join(',')})
           SELECT e.id,${columns.map(c => c.parameter).join(',')} FROM public.hrms_employees e CROSS JOIN actor WHERE e.id=$1
           ON CONFLICT(employee_id) DO UPDATE SET ${columns.map(c => `${c.column}=EXCLUDED.${c.column}`).join(',')} RETURNING employee_id`
        // Onboarding is left only by activation, so a hand-set status applies only to someone who has started.
        : `${actor} UPDATE public.hrms_employees SET ${columns.map(c => `${c.column}=${c.parameter}`).join(',')} FROM actor WHERE id=$1
           ${'status' in input ? "AND status <> 'Onboarding'" : ''} RETURNING id`;
      try {
        if (!(await db.query(sql,values)).rows.length) {
          if ('status' in input) await requireEmployee(id, db);
          throw new EmployeeError('status' in input ? 'validation' : 'not-found');
        }
        // Terminated and AWOL cut access at once and a correction withdraws it. Queued by the status change itself; a Portal failure never blocks it.
        if ('status' in input) await syncAccessCutoff(db, id, cutoffPortal, now()).then(() => undefined, () => undefined);
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === '23505' && 'constraint' in error && error.constraint === 'hrms_employee_biometric_id_unique') throw new EmployeeError('validation','biometric-taken');
        if (error && typeof error === 'object' && 'code' in error && error.code === '23514') {
          throw new EmployeeError('validation', 'constraint' in error && typeof error.constraint === 'string' ? SHIFT_PROBLEMS[error.constraint] : undefined);
        }
        throw error;
      }
    },
    async activity(id: number) {
      await authorise();
      await requireEmployee(id, db);
      const { rows } = await db.query<EmployeeAudit>(`SELECT id::text,actor_id AS "actorId",actor_name AS "actorName",kind,field,
        CASE WHEN field IN ('sss','philhealth','pagibigMid','tin','monthlyPay','biometricId') THEN to_jsonb('[redacted]'::text) ELSE old_value END AS "oldValue",
        CASE WHEN field IN ('sss','philhealth','pagibigMid','tin','monthlyPay','biometricId') THEN to_jsonb('[redacted]'::text) ELSE new_value END AS "newValue",
        occurred_at::text AS "occurredAt" FROM public.hrms_employee_audit WHERE employee_id=$1 ORDER BY occurred_at DESC,id DESC`,[id]);
      return rows;
    },
    async history(id: number) {
      const staff = await authorise();
      await requireEmployee(id, db);
      const { rows } = await db.query<EmployeeHistory>(`SELECT id::text,actor_name AS "actorName",kind,field,old_value AS "oldValue",new_value AS "newValue",
        effective_date::text AS "effectiveDate",occurred_at::text AS "occurredAt" FROM public.hrms_employee_history WHERE employee_id=$1 ORDER BY occurred_at DESC,id DESC`,[id]);
      if (canSeeEmployeeSensitiveFields(staff.role) && rows.length) {
        await db.query(`INSERT INTO public.hrms_employee_audit(employee_id,actor_id,actor_name,kind,field)
          VALUES($1,$2,$3,'reveal','monthlyPay')`,[id,staff.id ?? staff.username,staff.name]);
      }
      return rows.map(row => canSeeEmployeeSensitiveFields(staff.role) ? row : { ...row,
        oldValue: row.field === 'monthlyPay' ? '[redacted]' : row.oldValue,
        newValue: row.field === 'monthlyPay' ? '[redacted]' : row.kind === 'Hired' ? Object.fromEntries(Object.entries(row.newValue as Record<string,unknown>).filter(([key]) => key !== 'monthlyPay')) : row.newValue });
    },
    /** The real government ID values, requested on click. Only roles that may see them; every field disclosed is logged. */
    async revealGovernmentIds(id: number, fields: readonly (keyof GovernmentIds)[] = ID_FIELDS) {
      const staff = await authorise();
      if (!canSeeEmployeeSensitiveFields(staff.role)) throw new EmployeeError("denied");
      if (!validId(id) || !fields.length || fields.some(f => !ID_FIELDS.includes(f))) throw new EmployeeError("validation");
      await requireEmployee(id, db);
      const { rows } = await db.query<GovernmentIds>(`SELECT sss,philhealth,pagibig_mid AS "pagibigMid",tin FROM public.hrms_employee_government_ids WHERE employee_id = $1`, [id]);
      const stored = rows[0];
      const revealed: Partial<GovernmentIds> = {};
      for (const field of fields) revealed[field] = stored?.[field] ? formatId(field, decryptEmployeeId(stored[field], id, field)) : null;
      const present = fields.filter(f => revealed[f]);
      if (present.length) await db.query(`INSERT INTO public.hrms_employee_audit (employee_id,actor_id,actor_name,kind,field)
        SELECT $1,$2,$3,'reveal',field FROM unnest($4::text[]) AS field`, [id,staff.id ?? staff.username,staff.name,present]);
      return revealed;
    },
    async read(id: number) {
      const staff = await authorise();
      if (!validId(id)) throw new EmployeeError("validation");
      const { rows } = await db.query<EmployeeRow>(`SELECT e.id, e.employee_number AS "employeeNumber", e.full_name AS name,
        e.email, e.birthday::text, e.sex, e.civil_status AS "civilStatus", e.mobile, e.home_address AS "homeAddress",
        e.address_street AS "addressStreet", e.address_barangay AS "addressBarangay", e.address_city AS "addressCity",
        e.address_province AS "addressProvince", e.address_zip AS "addressZip",
        e.position, e.department, e.branch, e.start_date::text AS "startDate", e.status,
        e.probation_end_date::text AS "probationEndDate", e.offer_id AS "offerId", e.application_id AS "applicationId",
        COALESCE(e.employment_type, '') AS "employmentType", e.biometric_id AS "biometricId", e.imported_at::text AS "importedAt", COALESCE(e.schedule, '') AS schedule, COALESCE(e.reports_to, '') AS "reportsTo",
        to_char(e.shift_start,'HH24:MI') AS "shiftStart", to_char(e.shift_end,'HH24:MI') AS "shiftEnd", e.working_days::int[] AS "workingDays", e.monthly_salary AS "monthlyPay",
        COALESCE(o.status = 'Accepted', false) AS signed,
        (SELECT count(*)::int FROM public.hrms_employee_start_date_changes c WHERE c.employee_id = e.id) AS "startDateChanges"
        FROM public.hrms_employees e LEFT JOIN public.hrms_offers o ON o.id = e.offer_id WHERE e.id = $1`, [id]);
      const e = rows[0];
      if (!e) throw new EmployeeError("not-found");
      const { rows: contacts } = await db.query<EmergencyContact>(READ_CONTACT_SQL, [id]);
      const documents = await employeeDocuments(id, e.offerId, e.applicationId);
      const { rows: storedIds } = await db.query<GovernmentIds>(`SELECT sss,philhealth,pagibig_mid AS "pagibigMid",tin
        FROM public.hrms_employee_government_ids WHERE employee_id = $1`, [id]);
      const ids = storedIds[0];
      const sensitive = canSeeEmployeeSensitiveFields(staff.role);
      // Masked for everyone on read; a permitted role asks for the real value with revealGovernmentIds, which is audited.
      const governmentIds: GovernmentIds | typeof EMPTY_EMPLOYEE_SECTION = ids && Object.values(ids).some(Boolean)
        ? Object.fromEntries(ID_FIELDS.map(field => {
          const value = ids[field] ? decryptEmployeeId(ids[field], id, field) : null;
          return [field, value ? maskId(formatId(field, value)) : null];
        })) as GovernmentIds : EMPTY_EMPLOYEE_SECTION;
      // Pay is disclosed on read, so its disclosure is logged here. Fail closed: no response if the audit write fails.
      if (sensitive) await db.query(`INSERT INTO public.hrms_employee_audit (employee_id,actor_id,actor_name,kind,field)
        VALUES ($1,$2,$3,'reveal','monthlyPay')`, [id,staff.id ?? staff.username,staff.name]);
      const today = now().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
      const address = { street: e.addressStreet, barangay: e.addressBarangay, city: e.addressCity, province: e.addressProvince, zip: e.addressZip };
      let age: number | null = null;
      if (e.birthday) age = Number(today.slice(0, 4)) - Number(e.birthday.slice(0, 4)) - (today.slice(5) < e.birthday.slice(5) ? 1 : 0);
      return {
        id: e.id, employeeNumber: e.employeeNumber,
        personal: { name: e.name, email: e.email, birthday: e.birthday, age, sex: e.sex, civilStatus: e.civilStatus, mobile: e.mobile,
          // The structured parts win once any is set; until then the free-text address from before stands.
          homeAddress: composeAddress(address) ?? e.homeAddress, address },
        employment: employmentOf(e),
        governmentIds,
        canEdit: { personal: true, employment: true, emergencyContact: true, governmentIds: sensitive, contract: sensitive, documents: true },
        documentHistory: e.offerId === null ? [] : await readReplacedFiles(db, e.offerId),
        emergencyContact: contacts[0] && Object.values(contacts[0]).some(Boolean) ? contacts[0] : EMPTY_EMPLOYEE_SECTION,
        documents: PRE_EMPLOYMENT_DOCUMENTS.map(document => {
          const stored = documents.find(d => d.type === document.type);
          return { ...document, fileName: stored?.fileName ?? null, uploadedAt: stored?.uploadedAt ?? null,
            // A link to HRMS, not to storage: the storage address is made fresh on each view (it expires within minutes).
            validUntil: stored?.validUntil ?? null, viewUrl: stored?.fileId ? `/api/employees/${id}/documents/${document.type}` : null,
            status: stored && (stored.fileId || (stored.fileName && stored.uploadedAt)) ? "Submitted" : EMPTY_EMPLOYEE_SECTION };
        }),
        contract: { offerLetterSigned: e.signed, contractType: e.employmentType,
          ...(canSeeEmployeeSensitiveFields(staff.role) ? { monthlyPay: e.monthlyPay } : {}) },
      };
    },
  };
}

export type EmployeeDetail = Awaited<ReturnType<ReturnType<typeof employeesFor>["read"]>>;
