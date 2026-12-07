# When file-storage refuses an upload

Every Staff upload in HRMS (replacement Employee documents, resignation letters, start-date proofs, Training materials) goes through
one boundary, `gatewayMaterialFiles().confirm()` in `lib/training-material-files.ts`. file-storage checks the bytes when the upload is
confirmed (fjdvm/brenraphaels-file-storage#37) and can refuse the file. `lib/upload-rejection.ts` turns that answer into one sentence
written for Staff.

| file-storage answer | Reason | What Staff sees | Retry |
| --- | --- | --- | --- |
| 422 | `type-mismatch` | The file isn't the kind its name says | choose another file |
| 422 | `malware` | Blocked because it may be unsafe | choose another file |
| 422 | `unsafe-pdf` | The PDF holds a script, launch action or attachment | choose another file |
| 422 | `encrypted-pdf` | The PDF is password-locked | remove the password, upload the new copy |
| 422 | `unsafe-office-file` | Not a valid Word/Excel file, or it has a macro | choose another file |
| 422 | `not-text` | Not a readable text file | choose another file |
| 422 | `unreadable-image` | The picture couldn't be read | choose another file |
| 422 | `image-too-large` | The picture is too large | choose a smaller one |
| 422 | unknown or missing | A general "couldn't be accepted" message | choose another file |
| 503 | `scanner-unavailable` | "Still checking files for safety, try again in a moment; your file is still chosen" | send the same file again |

## What does not change

- **A refusal leaves the record as it was.** The confirm step runs before any record is written, so a refused letter, proof or
  replacement writes no row, no history, no audit trail entry and no Audit event. A 503 keeps the file Pending in file-storage, so
  confirming again works; a 422 deletes it there and the Pending row in HRMS stays unused.
- **The dialog keeps the chosen file** after a 503, and shows the message in the dialog's existing error line.
- **No raw text is shown or logged.** The reason code, the scanner's signature name, the file name and any other error text never reach
  the screen; only the sentences in `lib/upload-rejection.ts` do. Any other failure (a network error, a 500, a 503 without that reason)
  keeps its generic message.

## How it reaches the screen

`confirm()` throws an `UploadRefused` (`retryable` is true only for the 503). Each flow's `unavailable` handler copies its message into
the module's error as `problem` (`EmployeeError`, `ResignationError`, `StartDateError`, `TrainingError`), and each server action returns
`error.problem` before its generic text.

## Out of scope

- The Certificate of Employment is a PDF HRMS generates itself, so it is never uploaded or scanned.
- HRMS does not upload job-posting images through file-storage.
- Careers (Applicant uploads) is handled in the ecommerce repo.

There is no new or changed HTTP response in HRMS, so no OpenAPI change. Tests: `tests/upload-rejection.test.ts` (every reason, the 503,
and the fallbacks) and a refusal and retry case in each flow test.
