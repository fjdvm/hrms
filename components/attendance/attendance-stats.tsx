import { periodLabel } from "@/lib/attendance-format";
import type { AttendanceOverview } from "@/lib/attendance-page";

const CARD = "flex flex-1 flex-col gap-[4px] rounded-xl border border-[#e6e1ee] bg-white px-[20px] py-[16px] min-w-[200px]";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={CARD}>
      <p className="text-[13px] font-medium text-[#71717a]">{label}</p>
      <p className="text-[26px] font-bold leading-[normal] text-[#18181b]">{value}</p>
    </div>
  );
}

/** The three figures above the tabs, all read from existing records: the last import's period, who has a Biometric ID, and who still needs one. */
export function AttendanceStats({ overview }: { overview: Pick<AttendanceOverview, "latestPeriod" | "withBiometricId" | "working"> }) {
  const { latestPeriod, withBiometricId, working } = overview;
  return (
    <div className="flex flex-wrap gap-[16px]">
      <Stat label="Latest period imported" value={latestPeriod ? periodLabel(latestPeriod.from, latestPeriod.to) : "—"} />
      <Stat label="People with a Biometric ID" value={`${withBiometricId} of ${working}`} />
      <Stat label="Needs attention" value={String(Math.max(working - withBiometricId, 0))} />
    </div>
  );
}
