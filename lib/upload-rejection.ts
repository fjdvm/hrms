/**
 * Why file-storage refused a Staff upload (fjdvm/brenraphaels-file-storage#37), in words written for Staff. The code, the scanner's
 * signature name and the file name never reach the screen or the logs: only these messages do.
 */
const rejectionMessages: Record<string, string> = {
  "type-mismatch": "That file isn't the kind of file its name says it is. Choose a PDF, picture or other file of the right type, or save it again and retry.",
  malware: "That file was blocked because it may be unsafe. Choose a different file.",
  "unsafe-pdf": "That PDF was blocked because it contains something that isn't allowed (a script, a launch action or an attached file). Save it again as a plain PDF, or choose a different file.",
  "encrypted-pdf": "That PDF is locked with a password. Remove the password, save it again, and upload the new copy.",
  "unsafe-office-file": "That document was blocked because it isn't a valid Word or Excel file, or it contains a macro. Save it again without macros, or choose a different file.",
  "not-text": "That file doesn't look like a readable text file. Choose a different file.",
  "unreadable-image": "That picture couldn't be read. Save it again as a JPG or PNG, or choose a different one.",
  "image-too-large": "That picture is too large. Choose a smaller picture, or save it again at a lower resolution.",
};

/** The reasons file-storage gives, for tests and docs. */
export const rejectionReasons = Object.keys(rejectionMessages);

export const scannerBusyMessage = "We're still checking files for safety. Please try again in a moment; your file is still chosen.";
export const uploadRejectedFallback = "That file couldn't be accepted. Choose a different file.";

/** A refusal whose message is safe to show as it is. `retryable` means the same file can simply be sent again. */
export class UploadRefused extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "UploadRefused";
    this.retryable = retryable;
  }
}

/** The refusal for a file-storage answer: 422 with a reason, or 503 `scanner-unavailable`. Anything else is not a refusal. */
export function refusalFor(status: number, reason: unknown): UploadRefused | null {
  if (status === 503 && reason === "scanner-unavailable") return new UploadRefused(scannerBusyMessage, true);
  if (status !== 422) return null;
  return new UploadRefused(typeof reason === "string" && reason in rejectionMessages ? rejectionMessages[reason]! : uploadRejectedFallback, false);
}

/** The Staff-facing sentence for a caught error when it is a refusal; undefined for anything else (nothing else is ever shown as it is). */
export function refusalMessage(error: unknown): string | undefined {
  return error instanceof UploadRefused ? error.message : undefined;
}
