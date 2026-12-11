import type { ModuleName } from "@/lib/modules";
import type { TourGroup } from "./groups";

/** The tour's steps are data: a new feature adds an entry here and bumps TOUR_VERSION. Texts are plain, two short sentences, with no names or figures. */
export const TOUR_VERSION = 1;

/** The real element a step outlines, found by its `data-tour` attribute. */
/** A sidebar area (outlined by every tab of it the Staff member holds), or the sidebar, bell or profile card as a whole. */
export type TourTarget = "sidebar" | "bell" | "profile" | TourGroup;
export type TourPlacement = "right" | "below" | "above";

export type TourStep = {
  id: string;
  /** The tour version that added this step. */
  since: number;
  /** The Modules this step needs, any of them. Absent means every Staff member gets it. */
  modules?: readonly ModuleName[];
  target: TourTarget;
  placement: TourPlacement;
  title: string;
  text: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  { id: "welcome", since: 1, target: "sidebar", placement: "right", title: "Welcome to HRMS", text: "This sidebar lists the areas you can open. Pick one to get started." },
  { id: "dashboard", since: 1, modules: ["Dashboard"], target: "dashboard", placement: "right", title: "Dashboard", text: "The Dashboard gathers the headline figures and lists for the areas you can see. Start here to spot what needs attention." },
  { id: "hiring", since: 1, modules: ["Job Postings", "Applications", "Interviews", "Offers"], target: "hiring", placement: "right", title: "Hiring", text: "Job Postings, Applications, Interviews and Offers take a vacancy from posting to offer. You see only the tabs you can open." },
  { id: "employee", since: 1, modules: ["Employee Information", "Employee Onboarding"], target: "employee", placement: "right", title: "Employees", text: "Employee Information keeps each person's record, Employee Onboarding takes a new hire from offer to first day. You see only the tabs you can open." },
  { id: "training", since: 1, modules: ["Training"], target: "training", placement: "right", title: "Training", text: "Trainings are scheduled sessions for your team, with a calendar and a history. Open one to see its date, place and results." },
  { id: "performance", since: 1, modules: ["Performance"], target: "performance", placement: "right", title: "Performance", text: "Performance is where Employees are evaluated each period. Anyone who holds it can rate, submit and reopen an evaluation, and import the biometric scanner's attendance report from its Attendance page." },
  { id: "notifications", since: 1, target: "bell", placement: "below", title: "Notifications", text: "The bell shows what needs your attention. A dot means something is new." },
  { id: "closing", since: 1, target: "profile", placement: "above", title: "Your profile card", text: "Your name and role are shown here. You can log out from this card." },
];
