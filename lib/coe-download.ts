import { database, type Database } from "./database";
import { hashCoeToken, validCoeToken } from "./coe-link";
import { gatewayCoeFiles, type CoeFiles } from "./coe-files";

const page = (status: number, message: string) => new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

/**
 * Opens a certificate from its secure link, with no sign-in: the link is the credential. An unknown link is 404, an expired one is 410 (its own
 * expiry; a newer link for the same certificate does not extend it), and a good one redirects to a short-lived address of the stored PDF.
 */
export async function openCoe(token: string, db: Database = database, files: Pick<CoeFiles, "viewUrl"> = gatewayCoeFiles(), now: () => Date = () => new Date()): Promise<Response> {
  if (!validCoeToken(token)) return page(404, "This link is not valid.");
  const { rows } = await db.query<{ fileId: string; expired: boolean }>(`SELECT c.file_id AS "fileId", l.expires_at <= $2::timestamptz AS expired
    FROM public.hrms_coe_links l JOIN public.hrms_coe c ON c.id = l.coe_id WHERE l.token_hash = $1`, [hashCoeToken(token), now().toISOString()]);
  if (!rows[0]) return page(404, "This link is not valid.");
  if (rows[0].expired) return page(410, "This link has expired. Ask HR to send you a new one.");
  let location: string;
  try {
    location = await files.viewUrl(rows[0].fileId);
  } catch {
    return page(503, "The certificate could not be opened right now. Please try again in a moment.");
  }
  return new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "private, no-store" } });
}
