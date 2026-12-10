import { PayrollExportError } from "@/lib/payroll-export/service";
import { payrollExportForRequest } from "@/lib/portal/payroll-export";

const STATUS = { denied: 403, invalid: 401, unavailable: 503, validation: 400 } as const;

/** Builds the file on demand and sends it as a download; nothing is stored. The Performance Module is checked on the server. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const period = /^\d{1,9}$/.test(params.get("period") ?? "") ? Number(params.get("period")) : undefined;
  try {
    const file = await (await payrollExportForRequest()).download(period, params.get("format"));
    return new Response(file.body as BodyInit, {
      headers: { "Content-Type": file.type, "Content-Disposition": `attachment; filename="${file.name}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (!(error instanceof PayrollExportError)) throw error;
    return Response.json({ error: error.reason }, { status: STATUS[error.reason], headers: { "Cache-Control": "private, no-store" } });
  }
}
