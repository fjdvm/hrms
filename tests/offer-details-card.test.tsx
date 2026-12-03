// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OfferDetailsCard } from "@/components/hiring/offer-details";
import type { OfferDetail } from "@/lib/offers";

const offer = (over: Partial<OfferDetail> = {}) => ({
  monthlySalary: 30000, startDate: "2026-11-15", employmentType: "Full-time", schedule: "Mon-Fri", probation: "6 months",
  reportsTo: "Ana Cruz", replyBy: "2026-10-29", repliedAt: null, sentAt: new Date("2026-10-22T02:00:00Z"), ...over,
}) as unknown as OfferDetail;

const labels = () => [...document.querySelectorAll("dt")].map((dt) => dt.textContent);
const value = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe("Offer details card", () => {
  afterEach(cleanup);

  it("lays every field out in one three-column grid", () => {
    render(<OfferDetailsCard offer={offer()} overdue={false} />);
    expect(document.querySelector("dl")?.className).toContain("grid-cols-3");
    expect(document.querySelectorAll("dl > div")).toHaveLength(9);
  });

  it("puts Reply received between Reply by and Offer sent, reading Not yet before a reply", () => {
    render(<OfferDetailsCard offer={offer()} overdue={false} />);
    expect(labels().slice(-3)).toEqual(["Reply by", "Reply received", "Offer sent"]);
    expect(value("Reply received")).toBe("Not yet");
  });

  it("shows when the reply came in", () => {
    render(<OfferDetailsCard offer={offer({ repliedAt: new Date("2026-10-25T03:30:00Z") })} overdue={false} />);
    expect(value("Reply received")).toBe("25 Oct · 11:30 AM");
  });

  it("keeps the overdue hint on Reply by", () => {
    render(<OfferDetailsCard offer={offer()} overdue />);
    expect(value("Reply by")).toContain("· overdue");
  });

  it("omits the reply row when there is no reply-by date", () => {
    render(<OfferDetailsCard offer={offer({ replyBy: null })} overdue={false} />);
    expect(labels()).toHaveLength(6);
  });
});
