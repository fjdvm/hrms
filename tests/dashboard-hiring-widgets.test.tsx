// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { HiringPipelineBars, pipelineClosingLine } from "@/components/dashboard/hiring-pipeline-bars";
import { NeedsAttentionList } from "@/components/dashboard/needs-attention-list";
import type { HiringPipelineData, NeedsAttentionData } from "@/lib/dashboard";

afterEach(cleanup);

const pipeline: HiringPipelineData = {
  headline: "About 1 in 13 applicants gets hired. Most drop off at screening.",
  bars: [
    { stage: "Applied", count: 132, percent: 100 }, { stage: "Screening", count: 58, percent: 44 },
    { stage: "Interview", count: 27, percent: 20 }, { stage: "Offer", count: 11, percent: 8 }, { stage: "Hired", count: 10, percent: 8 },
  ],
};

it("Hiring pipeline: the count above, the stage and its share below, the headline and the closing line", () => {
  render(<HiringPipelineBars data={pipeline} />);
  expect(screen.getByText(pipeline.headline)).toBeTruthy();
  const stages = screen.getAllByRole("listitem");
  expect(stages.map((li) => li.textContent)).toEqual([
    "132Applied100% of applicants", "58Screening44% of applicants", "27Interview20% of applicants", "11Offer8% of applicants", "10Hired8% of applicants",
  ]);
  const heights = stages.map((li) => Number((li.querySelector("[role=presentation]") as HTMLElement).style.height.replace("px", "")));
  expect(heights[0]).toBeGreaterThan(heights[1]);
  expect(heights[1]).toBeGreaterThan(heights[2]);
  expect(screen.getByText("Screening keeps 44% of applicants. Of those interviewed, 41% get an offer.")).toBeTruthy();
});

it("Hiring pipeline: no closing line without applicants, and no offer rate without interviews", () => {
  const empty = pipeline.bars.map((b) => ({ ...b, count: 0, percent: 0 }));
  expect(pipelineClosingLine(empty)).toBeNull();
  const noInterviews = pipeline.bars.map((b) => (b.stage === "Interview" || b.stage === "Offer" || b.stage === "Hired" ? { ...b, count: 0 } : b));
  expect(pipelineClosingLine(noInterviews)).toBe("Screening keeps 44% of applicants.");
});

const attention: NeedsAttentionData = {
  headline: "5 things to do today",
  rows: [
    { id: "review", title: "Applicants to review", detail: "Oldest applied 6 days ago", count: 18, href: "/applicants", muted: false },
    { id: "schedule", title: "Interviews to schedule", detail: "Branch Cashier has 2 waiting", count: 8, href: "/interviews", muted: false },
    { id: "results", title: "Results to record", detail: "Interviewed, no result yet", count: 2, href: "/interviews?x=1", muted: false },
    { id: "offers", title: "Offers past reply date", detail: null, count: 0, href: "/offers", muted: true },
    { id: "documents", title: "Missing documents", detail: "2 new hires start 3 Nov", count: 5, href: "/employee-onboarding", muted: false },
  ],
};

it("Needs attention: the headline, each row's title, detail, count and link, in order", () => {
  render(<NeedsAttentionList data={attention} />);
  expect(screen.getByText("5 things to do today")).toBeTruthy();
  const links = screen.getAllByRole("link");
  expect(links.map((a) => a.getAttribute("href"))).toEqual(attention.rows.map((r) => r.href));
  expect(within(links[0]).getByText("Applicants to review")).toBeTruthy();
  expect(within(links[0]).getByText("Oldest applied 6 days ago")).toBeTruthy();
  expect(within(links[0]).getByText("18")).toBeTruthy();
  expect(within(links[3]).getByText("0").className).toContain("text-muted-foreground");
  expect(within(links[3]).queryByText("Oldest applied 6 days ago")).toBeNull();
});
