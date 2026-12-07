# Certificate of employment (ticket #676, spec #626)

HR with Employee Information issues a certificate from the Employee record (**Issue certificate**), choosing what to include.

| Choice | States |
| --- | --- |
| Without compensation | name, position, dates of employment |
| With compensation | the same plus the monthly pay. Needs the permission to view pay (`canSeeEmployeeSensitiveFields`), checked on the server |

The reason for leaving is never read into a certificate, an email or an Audit Event. A Resigned employee needs a resignation letter on record first. A certificate can be issued once the Employee has started (not while Onboarding).

## How it works

1. `lib/coe-facts.ts` reads the facts fresh. The period ends on the last working day of a resignation that stands, or on the Manila date Terminated or AWOL was set; an Employee still working has no end date.
2. `lib/coe-terms.ts` decides if it can be issued and builds the **snapshot** (kept on `hrms_coe`, so a later edit of the Employee never changes an issued certificate).
3. `lib/coe-pdf.ts` renders a one-page PDF (no dependency); `lib/coe-files.ts` stores it in file-storage as a Private, Permanent File.
4. `lib/coe-write.ts` saves the certificate, its first link, the Employee trail row, the Audit event and the email in one statement.
5. The email goes through the shared `hrms_offer_emails` outbox, **only to the personal email on the application**, and carries only the link `/coe/<token>`. Only the token's SHA-256 is stored.
6. `GET /coe/<token>` (public, the token is the credential; see `proxy.ts`) answers 404 for an unknown link, 410 once that link expired, and otherwise redirects to a short-lived address of the PDF.

**Resend** adds a new link (7 days) to the same certificate; links already sent keep their own expiry. **Issue again** is another issue: a new certificate with its own snapshot, file and link. Both are in the Employee trail and are Audit events (`certificate_of_employment.issued` / `.resent`, ids and a flag only).
