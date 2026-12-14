import type { ApplicantSnapshot } from "@/lib/applications";

const skillList = (skills: ApplicantSnapshot["skills"]) => (Array.isArray(skills) ? skills : String(skills ?? "").split(",")).map((skill) => skill.trim()).filter(Boolean);
const period = (from?: string | null, to?: string | null) => [from, to].filter(Boolean).join(" – ");

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-[6px] border-t border-zinc-200 pt-[12px]"><h3 className="text-[13px] font-medium text-zinc-800">{title}</h3>{children}</div>;
}

/** What the Applicant saved on their Careers profile when they applied: summary, skills, education and work history. Nothing shows for an Application HR entered by hand. */
export function CareersProfileDetails({ snapshot }: { snapshot: ApplicantSnapshot | null }) {
  if (!snapshot) return null;
  const skills = skillList(snapshot.skills);
  const education = snapshot.education ?? [];
  const work = snapshot.workHistory ?? [];
  return (
    <>
      {snapshot.summary?.trim() && <Section title="Summary"><p className="whitespace-pre-line break-words text-sm text-foreground">{snapshot.summary}</p></Section>}
      {skills.length > 0 && <Section title="Skills"><p className="break-words text-sm text-foreground">{skills.join(", ")}</p></Section>}
      {education.length > 0 && (
        <Section title="Education">
          <ul className="flex flex-col gap-[6px]">
            {education.map((item, index) => (
              <li key={index} className="text-sm text-foreground">
                <span className="font-medium">{item.school}</span> · {item.qualification}{item.fieldOfStudy ? `, ${item.fieldOfStudy}` : ""}
                {period(item.startedOn, item.completedOn) && <span className="block text-xs text-zinc-500">{period(item.startedOn, item.completedOn)}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {work.length > 0 && (
        <Section title="Work history">
          <ul className="flex flex-col gap-[6px]">
            {work.map((item, index) => (
              <li key={index} className="text-sm text-foreground">
                <span className="font-medium">{item.title}</span> · {item.employer}
                {period(item.startedOn, item.endedOn) && <span className="block text-xs text-zinc-500">{period(item.startedOn, item.endedOn)}</span>}
                {item.description && <span className="block whitespace-pre-line text-xs text-zinc-600">{item.description}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
