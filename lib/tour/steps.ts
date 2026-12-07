/** The tour's steps are data: a new feature adds an entry here and bumps TOUR_VERSION. Texts are plain, two short sentences, with no names or figures. */
export const TOUR_VERSION = 1;

/** The real element a step outlines, found by its `data-tour` attribute. */
export type TourTarget = "sidebar" | "bell" | "profile";
export type TourPlacement = "right" | "below" | "above";

export type TourStep = {
  id: string;
  /** The tour version that added this step. */
  since: number;
  target: TourTarget;
  placement: TourPlacement;
  title: string;
  text: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  { id: "welcome", since: 1, target: "sidebar", placement: "right", title: "Welcome to HRMS", text: "This sidebar lists the areas you can open. Pick one to get started." },
  { id: "notifications", since: 1, target: "bell", placement: "below", title: "Notifications", text: "The bell shows what needs your attention. A dot means something is new." },
  { id: "closing", since: 1, target: "profile", placement: "above", title: "Your profile card", text: "Your name and role are shown here. You can log out from this card." },
];
