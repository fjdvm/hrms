import { retentionJob } from "@/lib/retention-job";

/** Daily: ends retention holds past their end date and runs the retention routine. See `lib/retention-job.ts`. */
export async function GET(request: Request) {
  return retentionJob()(request);
}
