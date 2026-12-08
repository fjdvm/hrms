# Employee import

HR imports existing staff from the template with **Import employees** on Employee Information (module: Employee Information, checked with the Portal on every step).

## Template columns (exact headings, any order, case ignored)

Employee number, First name, Middle name, Last name, Email, Phone, Branch, Position, Status (Probationary or Regular), Start date (YYYY-MM-DD), Probation end date, Biometric ID, Shift (days then times on the 24-hour clock, like `Mon-Fri 08:00-17:00`). Other headings are ignored; a different spelling of these needs column mapping (ticket #645).

## Template download

`GET /api/employees/import-template` (Employee Information checked on the server) builds the template on demand and sends it; nothing is stored. The Employees sheet has the exact headings and one fake example row (employee number `EXAMPLE-DELETE-ME`, rejected with "This is the example row"). The Notes sheet lists the statuses, the branches and positions HRMS allows at that moment, and the shifts Employees have now.

## Rejected rows download

The preview and the result offer Download rejected rows. `open` and `confirm` return every rejected row with its original cells (a row that could not be saved at confirm is included). The dialog POSTs those rows to `/api/employees/import-rejected`, which checks Employee Information on the server, validates the list (at most 2,000 rows, 500 characters a cell), and builds an Excel file with Row, Reason and the template headings, so it can be fixed and uploaded again. A cell starting with `=`, `+`, `-` or `@` is written as plain text. Nothing is stored and no Audit Event is recorded.

## Other headings: Map columns

A file whose headings are not the template's gets the shared Map columns step (the attendance step, with the employee column labels). `open` returns `{kind:"columns"}` with the headings, three example rows and a suggested mapping; Branch, Position, Status, names, email, employee number and start date are required, the rest may be left out, and a column left as Ignore is not read. Continue calls `preview` through the mapping; `confirm` sends it again and, when "Remember this mapping" is ticked, stores it in `hrms_employee_import_column_mappings` under the signature of the normalised headings (column positions only, no heading text, value or file name). A file with the same headings then goes straight to the preview with that mapping applied. A file that matches the template never shows the step, and the template always wins over a remembered mapping.

## Flow

1. `start`: upload address from file-storage (type and 25 MB checked); the browser PUTs the file straight to it.
2. `open`: file-storage's safety check, then the first table in the file is read and every row checked. Nothing is created.
3. `confirm`: the file is read and checked again, each ready row is created in its own statement, one summary Audit Event is queued, and the file is deleted.

## Row rules (one reason per row, the first one broken)

Existing employee number: "Already exists" (never overwritten). Branch must match a branch in use; Position must match the Job title list or a title in use; a rejection lists the allowed values. Future start date, probation end before the start, a Biometric ID HRMS already has, and an employee number or Biometric ID twice in the file (the first row stays) are rejected. Middle name, phone, probation end date, Biometric ID and shift may be empty.

## What is stored

`hrms_employees` row with `imported_at` set, no Offer or Application, and Offer terms empty (migration 0079 made them nullable). The change trigger writes the ordinary "Hired" history entry under the Staff member's name. Government numbers, bank details, addresses and emergency contacts are never read.

## Audit

`employees.imported` (Module Employee Information): `ready_count`, `created_count`, `rejected_count` only. No name, number, contact detail, Biometric ID or file name goes into an event or a log.
