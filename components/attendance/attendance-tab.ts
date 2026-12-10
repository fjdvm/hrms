/** Which Attendance table is shown. Kept out of the client-only tables file so the server page can read it. */
export type AttendanceTab = "imports" | "without";

export const tabFromParam = (value: string | undefined): AttendanceTab => (value === "without" ? "without" : "imports");
