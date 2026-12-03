import { employeeActivationJob } from "@/lib/employee-activation";

/**
 * Daily job, early in the Manila day (see `vercel.json`): moves every Onboarding person whose account exists (or who needs none)
 * and whose start date has arrived to Probationary (or Regular), and makes Probationary people Regular once their probation
 * ends. Idempotent, so a repeated run changes nothing.
 */
export async function GET(request: Request) {
  return employeeActivationJob()(request);
}
