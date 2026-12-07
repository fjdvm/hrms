import { openCoe } from "@/lib/coe-download";

/** The secure link in a certificate email. Public by design (the token is the credential); see `proxy.ts`. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return openCoe((await params).token);
}
