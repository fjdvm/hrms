import { HrReportError } from "@/lib/hr-report/service";
import { hrReportForRequest } from "@/lib/portal/hr-report";

const NO_STORE = { "Cache-Control": "private, no-store" };
const STATUS = { denied: 403, invalid: 401, unavailable: 503, validation: 400 } as const;

/**
 * The HR Report as an Excel or CSV download (`?format=xlsx|csv`, CSV when none) for the Dashboard Range in the query. The PDF is made in the browser from the
 * report's data (see the dialog). The role and every Module are checked with the Portal on each call; nothing is stored.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const file = await (await hrReportForRequest()).download(
      { range: params.get("range"), from: params.get("from"), to: params.get("to") }, params.get("format") ?? "csv");
    return new Response(file.body as BodyInit, {
      headers: { "Content-Type": file.type, "Content-Disposition": `attachment; filename="${file.name}"`, ...NO_STORE },
    });
  } catch (error) {
    if (!(error instanceof HrReportError)) throw error;
    return Response.json({ error: error.reason }, { status: STATUS[error.reason], headers: NO_STORE });
  }
}
