# The HR Report is limited to named roles

Exporting the HR Report is the one place HRMS checks a role. Only a Staff member whose Portal role is named in the `HR_REPORT_ROLES` setting (production: "Admin, HRMS Manager") may export it. They must also hold the Dashboard and at least one Module that has a section, and the report holds only the sections of the Modules they hold.

This is an exception to [ADR 0004](0004-performance-access-is-per-module.md), which checks the Module grant alone. We make it here because the report gathers counts from every Module into one signed document that the company may share or file, and the owner wants that to rest with a few named roles, not with every Dashboard holder. Module grants still decide which sections appear, so the report never shows a Staff member a Module they cannot open.

We rejected a new Portal permission, which needs Portal work first and is a second kind of access beside the Module grant. We rejected hard-coding the role names, because the Portal renames roles (it renamed Super Admin to Admin, BL-115), so the names live in one setting.

## Consequences

- An unset or empty `HR_REPORT_ROLES` means nobody can export. The failure is closed.
- Names are compared ignoring case and extra spaces. A renamed Portal role is fixed by changing the setting, with no release.
- Every export is an Audit Event (`hr_report.exported`), checked again with the Portal on each request, so a removed Module or role stops the next export.
- If the client later wants export by Module grant alone, this decision is reopened.
