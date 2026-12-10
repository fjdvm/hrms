/** The certification the Prepared by Staff member ticks before the PDF opens, and the last note printed on it. */
export const CERTIFICATION = "By signing, the Prepared by Staff member certifies that they have reviewed and approved this report.";

/** The notes that print with the report. Each is written only when the Module it describes is in the report, so none describes a section that is not there. */
const NOTES: { modules: string[] | null; text: string }[] = [
  { modules: null, text: "All dates are Manila time. Counts are whole numbers and percentages are rounded to one decimal." },
  { modules: null, text: "\"This period\" is the Dashboard Range selected. \"Previous period\" is the period of the same length just before it. A comparison is left out when either period has no data, and a figure with no data reads \"No data\", never 0." },
  { modules: ["Job Postings"], text: "Job Postings are counted on the day they were first published. A posting records no closing date, so Closed and Filled are shown as of the report." },
  { modules: ["Applications", "Offers"], text: "Applications are counted on the day they were received, including HR-added, rejected and withdrawn ones. Offers are dated by their decision date, and hires by the day the Application was marked Hired." },
  { modules: ["Interviews"], text: "Interviews are counted on the day they start. An Interview that no longer takes place, because its Application left the Interview Stage with no result, is not counted." },
  { modules: ["Employee Information", "Employee Onboarding"], text: "Employee counts are by start date. Imported Employees are not hires. Items marked \"as of\" are a snapshot taken when the report was generated and do not change with the range." },
  { modules: ["Performance"], text: "Performance covers the company Evaluation periods that end inside the range. Each Evaluation is counted once, at its latest submitted version, and averages are over submitted Evaluations only." },
  { modules: ["Training"], text: "A Training is held once its date has passed and it was not cancelled. Completion is Completed out of the results due, with cancelled assignments left out." },
  { modules: ["Performance"], text: "Attendance is counted only up to the last imported date. A day with no import is \"no data\", never an absence. Counts follow the same rules as Export payroll inputs and the Performance score." },
  { modules: null, text: "The report holds counts only: no names, pay, ID numbers or contact details." },
];

export function notesFor(modules: readonly string[]): string[] {
  return NOTES.filter((note) => note.modules === null || note.modules.some((m) => modules.includes(m))).map((note) => note.text);
}
