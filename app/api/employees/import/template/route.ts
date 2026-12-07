import { cookies } from "next/headers";
import { TEMPLATE_FILE_NAME } from "@/lib/employee-import/template";
import { XLSX_TYPE } from "@/lib/employee-import/workbook";
import { EmployeeImportError, employeeImportFor } from "@/lib/employee-import/service";
import { SESSION_COOKIE } from "@/lib/portal/config";

/** The import template, built from the Branches, positions and shifts HRMS holds now. Needs Employee Information. */
export async function GET() {
  try {
    const bytes = await employeeImportFor((await cookies()).get(SESSION_COOKIE)?.value).template();
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${TEMPLATE_FILE_NAME}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (!(error instanceof EmployeeImportError)) throw error;
    const code = { denied: 403, invalid: 401, unavailable: 503, validation: 400 }[error.reason];
    return Response.json({ error: error.reason }, { status: code, headers: { "Cache-Control": "private, no-store" } });
  }
}
