/** The suggestion shapes returned to Careers. Every value here has passed `validate.ts`. */
export type WorkSuggestion = { employer: string; jobTitle: string; started: string; ended: string | null; description: string | null };
export type EducationSuggestion = { school: string; qualification: string; fieldOfStudy: string | null; started: string | null; completed: string | null };
export type Suggestions = { workHistory: WorkSuggestion[]; education: EducationSuggestion[]; skills: string[]; certifications: string[] };
export const EMPTY_SUGGESTIONS: Suggestions = { workHistory: [], education: [], skills: [], certifications: [] };
export const hasSuggestions = (s: Suggestions) => s.workHistory.length + s.education.length + s.skills.length + s.certifications.length > 0;
