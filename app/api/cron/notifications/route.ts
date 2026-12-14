import { retryApplicationNotifications } from "@/lib/application-notifications";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { deliverStaffNotifications } from "@/lib/staff-notifications";

/** Every 15 minutes: sends the Careers notices, Offer emails and staff notifications still waiting (delivery retries, never data polling). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  await retryApplicationNotifications();
  await deliverStaffNotifications();
  await deliverOfferEmails();
  return Response.json({ ok: true });
}
