import { accessCutoffsJob } from "@/lib/access-cutoff-job";

/** Every 15 minutes: resends access cut-offs the Portal has not confirmed, with backoff. See `lib/access-cutoff-job.ts`. */
export async function GET(request: Request) {
  return accessCutoffsJob()(request);
}
