import Link from "next/link";
import { History } from "lucide-react";
import { formatOfferDate } from "@/lib/offer-view";
import type { RehireLinks, RehireRecord } from "@/lib/employee-rehire-read";

const record = (r: RehireRecord) => (
  <Link key={r.id} href={`/employee-information/${r.id}`} className="font-medium underline underline-offset-2">{r.employeeNumber} · {r.position} · from {formatOfferDate(r.startDate)}</Link>
);

/** The link between a rehired person's records. The old record is only read here; the link lives on the newer one. */
export function RehireNotice({ links }: { links: RehireLinks }) {
  if (!links.previous && !links.rehired.length) return null;
  return (
    <section aria-label="Rehire" className="flex items-start gap-[10px] border border-[#ebebeb] bg-[#fafafa] px-[16px] py-[12px] text-[13px] text-zinc-700">
      <History aria-hidden className="mt-[2px] size-4 shrink-0 text-zinc-500" />
      <div className="flex min-w-0 flex-col gap-[4px]">
        {links.previous && <p>Rehired. Previous employee record: {record(links.previous)}</p>}
        {links.rehired.length > 0 && <p>Hired again as: {links.rehired.map((r, i) => <span key={r.id}>{i > 0 && ", "}{record(r)}</span>)}</p>}
      </div>
    </section>
  );
}
