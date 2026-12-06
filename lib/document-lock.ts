/**
 * Whether an Applicant may no longer replace a document. The ticket says "before the document has been marked Verified", but HRMS has no
 * Verified state, so nothing is locked yet (owner's decision: build no new state). When a Verified ticket lands, this is the one place to change.
 */
export const isDocumentLocked = (_offerId: number, _type: string): boolean => false;
