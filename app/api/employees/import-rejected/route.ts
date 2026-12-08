import { EmployeeImportError } from "@/lib/employee-import/service";
import { employeeImportForRequest } from "@/lib/portal/employee-import";

const STATUS = { denied: 403, invalid: 401, unavailable: 503, validation: 400 } as const;

/** Builds the rejected-rows file on demand from the rows the dialog holds and sends it as a download; nothing is stored. Employee Information is checked on the server. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { rows?: unknown } | null;
    const file = await (await employeeImportForRequest()).rejectedFile(body?.rows);
    return new Response(file.body as BodyInit, {
      headers: { "Content-Type": file.type, "Content-Disposition": `attachment; filename="${file.name}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (!(error instanceof EmployeeImportError)) throw error;
    return Response.json({ error: error.reason }, { status: STATUS[error.reason], headers: { "Cache-Control": "private, no-store" } });
  }
}
