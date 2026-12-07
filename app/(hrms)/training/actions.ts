"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { deliverTrainingNotices } from "@/lib/training-notices";
import { redirect } from "next/navigation";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { trainingsForRequest } from "@/lib/portal/trainings";
import { TrainingError } from "@/lib/trainings";
import { TERM_FIELDS, type PrintableTraining, type ScheduleSheet, materialProblem, readFeedback, readResultMarks, type TrainingFeedback, type MarkResultsResult, type ResultMark, readCancelReason, readTrainingForm, manilaToday, type AssignableEmployee, type AssignRequest, type AssignResult, type CancelResult, type ReminderResult, type UpdateResult, type MaterialRequest, type TrainingFormErrors, type TrainingMaterial } from "@/lib/training-terms";

export type SaveTrainingState = { error?: string; fieldErrors?: TrainingFormErrors; values?: Record<string, string>; attempt?: number };

const MESSAGES: Record<TrainingError["reason"], string> = {
  validation: "Check the training's details and try again.",
  "not-found": "That training no longer exists.",
  conflict: "This training was cancelled, so no one can be assigned to it.",
  unavailable: "HRMS could not reach the Portal or database. Please try again in a moment.",
  locked: "Date, time and venue can’t change after results are recorded. Create a new training instead.",
  early: "Results can be marked from the day of the training.",
  invalid: "",
  denied: "",
};

/** Saves a new Training. Invalid input comes back as messages beside the fields; nothing is stripped silently. */
export async function saveTraining(previous: SaveTrainingState, data: FormData): Promise<SaveTrainingState> {
  const values = Object.fromEntries(TERM_FIELDS.map((name) => [name, (data.get(name) as string | null) ?? ""]));
  const attempt = (previous.attempt ?? 0) + 1;
  const { terms, errors } = readTrainingForm(values);
  if (!terms) return { fieldErrors: errors, values, attempt };
  try {
    await (await trainingsForRequest()).create(terms, data.getAll("material").filter((id): id is string => typeof id === "string"));
  } catch (error) {
    if (!(error instanceof TrainingError)) throw error;
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return { error: error.problem ?? MESSAGES[error.reason], values, attempt };
  }
  revalidatePath("/training");
  redirect("/training");
}

function problem(error: unknown): string {
  if (!(error instanceof TrainingError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  if (error.problem) return error.problem;
  return error.reason === "validation" ? "That file can't be attached." : MESSAGES[error.reason];
}

/** Step 1 of an upload: file-storage's signed address. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function requestMaterialUpload(file: MaterialRequest, trainingId?: number): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  const invalid = materialProblem(file);
  if (invalid) return { error: invalid };
  try {
    return await (await trainingsForRequest()).requestMaterial({ filename: file.filename, contentType: file.contentType, size: file.size }, trainingId);
  } catch (error) {
    return { error: problem(error) };
  }
}

/** Step 2: the bytes arrived, so the material becomes Active. */
export async function confirmMaterialUpload(fileId: string, trainingId?: number): Promise<{ error?: string; material?: TrainingMaterial }> {
  try {
    const material = await (await trainingsForRequest()).confirmMaterial(fileId);
    if (trainingId !== undefined) revalidatePath(`/training/${trainingId}`);
    revalidatePath("/training");
    return { material };
  } catch (error) {
    return { error: problem(error) };
  }
}

/** Deletes a material for good; the caller has already shown the confirm dialog. */
export async function deleteTrainingMaterial(fileId: string, trainingId?: number): Promise<{ error?: string }> {
  try {
    await (await trainingsForRequest()).deleteMaterial(fileId);
  } catch (error) {
    return { error: problem(error) };
  }
  if (trainingId !== undefined) revalidatePath(`/training/${trainingId}`);
  revalidatePath("/training");
  return {};
}

export type AssignState = { error?: string; result?: AssignResult };

/** Everyone the Assign dialog may offer, loaded when the dialog opens. */
export async function loadAssignable(trainingId: number): Promise<{ error?: string; people?: AssignableEmployee[] }> {
  try {
    return { people: await (await trainingsForRequest()).assignable(trainingId) };
  } catch (error) {
    return { error: problem(error) };
  }
}

/** Assigns the chosen Employees, or a whole department's. */
export async function assignEmployees(trainingId: number, request: AssignRequest): Promise<AssignState> {
  try {
    const result = await (await trainingsForRequest()).assign(trainingId, request);
    // The Assignment emails go out straight away; anything that fails is retried by the scheduled job.
    after(() => deliverTrainingNotices());
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/log`);
    revalidatePath("/training");
    return { result };
  } catch (error) {
    return { error: problem(error) };
  }
}

/** Removes an Employee; the caller has already shown the confirm dialog. */
export async function removeAssignedEmployee(trainingId: number, employeeId: number): Promise<{ error?: string }> {
  try {
    await (await trainingsForRequest()).unassign(trainingId, employeeId);
  } catch (error) {
    return { error: problem(error) };
  }
  revalidatePath(`/training/${trainingId}`);
  revalidatePath("/training");
  return {};
}

/** Retry on a Not reached Employee: queues the notice again, with its full set of retries. */
export async function retryTrainingNotice(trainingId: number, noticeId: number): Promise<{ error?: string }> {
  try {
    await (await trainingsForRequest()).retryNotice(trainingId, noticeId);
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "That notice is already on its way." };
    return { error: problem(error) };
  }
  after(() => deliverTrainingNotices());
  revalidatePath(`/training/${trainingId}`);
  revalidatePath(`/training/${trainingId}/log`);
  return {};
}

export type EditTrainingState = { error?: string; fieldErrors?: TrainingFormErrors; values?: Record<string, string>; result?: UpdateResult; attempt?: number };

/** Saves an edit. Invalid input comes back as messages beside the fields; a reschedule emails the assigned Employees when Notify is on. */
export async function updateTraining(trainingId: number, previous: EditTrainingState, data: FormData): Promise<EditTrainingState> {
  const values = Object.fromEntries(TERM_FIELDS.map((name) => [name, (data.get(name) as string | null) ?? ""]));
  const attempt = (previous.attempt ?? 0) + 1;
  const notify = data.get("notify") !== "0";
  try {
    const trainings = await trainingsForRequest();
    const current = await trainings.read(trainingId);
    const { terms, errors } = readTrainingForm(values, manilaToday(), { currentDate: current.date });
    if (!terms) return { fieldErrors: errors, values, attempt };
    const result = await trainings.update(trainingId, terms, { notify });
    if (result.notified > 0) after(() => deliverTrainingNotices());
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/log`);
    revalidatePath("/training");
    revalidatePath("/training/calendar");
    return { result, values, attempt };
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "This training was cancelled, so it can't be edited.", values, attempt };
    return { error: problem(error), values, attempt };
  }
}

export type CancelState = { error?: string; reasonError?: string; result?: CancelResult };

/** Cancels the Training with its reason; the caller has already shown the confirm dialog. Invalid input comes back beside the field. */
export async function cancelTraining(trainingId: number, reason: string, notify: boolean): Promise<CancelState> {
  const checked = readCancelReason(reason);
  if (checked.reason === null) return { reasonError: checked.error };
  try {
    const result = await (await trainingsForRequest()).cancel(trainingId, { reason: checked.reason, notify: Boolean(notify) });
    // The Cancelled emails go out straight away; anything that fails is retried by the scheduled job.
    after(() => deliverTrainingNotices());
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/log`);
    revalidatePath("/training");
    revalidatePath("/training/calendar");
    return { result };
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "This training was already cancelled or has results recorded, so it can't be cancelled." };
    if (error instanceof TrainingError && error.reason === "validation") return { reasonError: "Check the reason and try again." };
    return { error: problem(error) };
  }
}

export type ResultsState = { error?: string; result?: MarkResultsResult };

/** Saves results marked from the paper sign-in sheet: one or many Employees, each Completed (with a date), Did not attend or back to Assigned. */
export async function saveResults(trainingId: number, marks: ResultMark[]): Promise<ResultsState> {
  try {
    const trainings = await trainingsForRequest();
    const training = await trainings.read(trainingId);
    const checked = readResultMarks(marks, { trainingDate: training.date, today: manilaToday() });
    if (!checked.marks) return { error: checked.error };
    const result = await trainings.markResults(trainingId, { marks: checked.marks });
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/results`);
    revalidatePath("/training");
    return { result };
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "This training was cancelled, so results can't be marked." };
    if (error instanceof TrainingError && error.reason === "validation") return { error: "Check the employees and completion dates, then try again." };
    return { error: problem(error) };
  }
}

export type FeedbackState = { error?: string; ratingError?: string; commentsError?: string; feedback?: TrainingFeedback };

/** Saves feedback typed from the paper feedback form for one Completed employee. Invalid input comes back beside the field. */
export async function saveFeedback(trainingId: number, employeeId: number, rating: number, comments: string): Promise<FeedbackState> {
  const checked = readFeedback({ rating, comments });
  if (!checked.feedback) return { ratingError: checked.ratingError, commentsError: checked.commentsError };
  try {
    const feedback = await (await trainingsForRequest()).recordFeedback(trainingId, employeeId, checked.feedback);
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/results`);
    return { feedback };
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "Feedback can be recorded once the employee is marked Completed." };
    if (error instanceof TrainingError && error.reason === "not-found") return { error: "That employee is no longer assigned to this training." };
    if (error instanceof TrainingError && error.reason === "validation") return { error: "Check the rating and comments, then try again." };
    return { error: problem(error) };
  }
}

/** The Trainings the Print or export dialog offers, loaded when it opens. */
export async function loadPrintable(): Promise<{ error?: string; trainings?: PrintableTraining[] }> {
  try {
    return { trainings: await (await trainingsForRequest()).printable() };
  } catch (error) {
    return { error: problem(error) };
  }
}

/** The preview: the sheet for the chosen Trainings. Changes nothing. */
export async function loadSchedule(trainingIds: number[], includeNames: boolean): Promise<{ error?: string; sheet?: ScheduleSheet }> {
  try {
    return { sheet: await (await trainingsForRequest()).schedule(trainingIds, { includeNames }) };
  } catch (error) {
    return { error: scheduleProblem(error) };
  }
}

/** Pressing Print: marks the no-email Employees printed (when the names are on the sheet) before the browser's print dialog opens. */
export async function recordSchedulePrinted(trainingIds: number[], includeNames: boolean): Promise<{ error?: string; marked?: number }> {
  try {
    const { marked } = await (await trainingsForRequest()).printSchedule(trainingIds, { includeNames });
    for (const id of trainingIds) { revalidatePath(`/training/${id}`); revalidatePath(`/training/${id}/log`); }
    return { marked };
  } catch (error) {
    return { error: scheduleProblem(error) };
  }
}

function scheduleProblem(error: unknown): string {
  if (error instanceof TrainingError && error.reason === "conflict") return "A Cancelled training can't go on a schedule.";
  if (error instanceof TrainingError && error.reason === "not-found") return "One of those trainings no longer exists.";
  return problem(error);
}

export type ReminderState = { error?: string; result?: ReminderResult };

/** Sends a reminder now; the caller has already shown the recipients and the email preview. */
export async function sendTrainingReminder(trainingId: number): Promise<ReminderState> {
  try {
    const result = await (await trainingsForRequest()).sendReminder(trainingId);
    // The emails go out straight away; anything that fails is retried by the scheduled job.
    after(() => deliverTrainingNotices());
    revalidatePath(`/training/${trainingId}`);
    revalidatePath(`/training/${trainingId}/log`);
    return { result };
  } catch (error) {
    if (error instanceof TrainingError && error.reason === "conflict") return { error: "Reminders can only be sent for an upcoming training." };
    return { error: problem(error) };
  }
}
