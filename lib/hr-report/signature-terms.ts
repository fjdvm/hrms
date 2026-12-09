/** What a signature image may be, shared by the signing pad and the server: a drawn pad is sent as a PNG, a photo as PNG, JPG or WEBP, up to 2 MB. Pure, so the browser can import it. */
export const SIGNATURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const SIGNATURE_MAX_BYTES = 2 * 1024 * 1024;
export const SIGNATURE_REFUSED = "The signature must be a PNG, JPG or WEBP picture of up to 2 MB.";
