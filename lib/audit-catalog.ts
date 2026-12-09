// HRMS's copy of the leaving and returning Actions in the audit-logs catalog (`hrmsLeavingActions` in audit-logs `src/audit-events/catalog.ts`,
// added by fjdvm/brenraphaels-audit-logs#78). An Action is added there first, then here; `tests/audit-catalog.test.ts` checks every Action these
// modules send is in this list. Allowed event fields are counts, ids and flags only, never a reason, name, file name, remark or pay.
export const HRMS_LEAVING_ACTIONS = [
  "resignation.recorded", "resignation.edited", "resignation.cancelled",
  "access_cutoff.requested", "access_cutoff.withdrawn", "access_cutoff.confirmed",
  "certificate_of_employment.issued", "certificate_of_employment.resent",
  "previous_employee_flag.raised", "previous_employee_flag.confirmed", "previous_employee_flag.dismissed", "previous_employee_flag.linked_manually",
  "rehire_record.created",
] as const;
export type HrmsLeavingAction = (typeof HRMS_LEAVING_ACTIONS)[number];

/** Bulk Onboarding Actions (`hrmsBulkAccountActions`, added by fjdvm/brenraphaels-audit-logs#77). The event carries counts only, never a name, email, position or note. */
export const HRMS_BULK_ACCOUNT_ACTIONS = ["account_request.bulk_requested", "account_request.bulk_no_account_needed"] as const;

/** Metadata keys the audit-logs service rejects on these Actions (any key containing one of these words, at any depth). */
export const FORBIDDEN_LEAVING_METADATA = /reason|name|file|remark|note|comment|message|pay|salary|wage|email|phone|address/i;

/** Retention Actions (`hrmsRetentionActions`, added by fjdvm/brenraphaels-audit-logs#86). Metadata is ids, counts and flags only, never a reason, remark or name. */
export const HRMS_RETENTION_ACTIONS = ["retention_hold.placed", "retention_hold.lifted", "retention_hold.expired", "retention.run_completed"] as const;

/** Erasure Actions (`hrmsErasureActions`, added by fjdvm/brenraphaels-audit-logs#88). Ids, counts, the date received and fixed codes only, never a remark, name or file name. */
export const HRMS_ERASURE_ACTIONS = ["data_erasure.completed", "data_erasure.careers_account_removed"] as const;

/** Attendance Actions (`hrmsAttendanceActions`, added by fjdvm/brenraphaels-audit-logs#75). The Module is "Attendance Biometrics". Metadata is counts, a period and a format only: never a file name, person name, punch time, Biometric ID or pay. */
export const HRMS_ATTENDANCE_ACTIONS = ["attendance_file.imported", "biometric_id.linked", "payroll_inputs.exported"] as const;

/** The Employee import Action (`hrmsEmployeeImportActions`, added by fjdvm/brenraphaels-audit-logs#76). One event per import, Module "Employee Information". Metadata is `ready_count`, `created_count` and `rejected_count` only: never a name, number, contact detail, Biometric ID or file name. Each person created also has the ordinary Employee-creation entry. */
export const HRMS_EMPLOYEE_IMPORT_ACTIONS = ["employees.imported"] as const;

/** The HR Report Action (`hrmsHrReportActions`, added by fjdvm/brenraphaels-audit-logs). One event per export, Module "Dashboard". Metadata is `range_start`, `range_end`, `format`, `signed` and `section_count` only: never a name, count of people, signature or file name. */
export const HRMS_HR_REPORT_ACTIONS = ["hr_report.exported"] as const;

/** Workplace Actions (`hrmsWorkplaceActions`, added by fjdvm/brenraphaels-audit-logs#98). Ids, counts and a source code only, never a workplace name. */
export const HRMS_WORKPLACE_ACTIONS = ["workplaces.synced_from_pos", "workplace.created", "workplace.renamed", "workplace.closed", "workplace.reopened", "workplaces.linked_existing"] as const;
