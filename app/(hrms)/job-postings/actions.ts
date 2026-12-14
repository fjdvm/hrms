"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { fieldsFromForm as readFields } from "@/lib/job-posting-form";
import { documentNameError, screeningCriteriaError, templateNameError } from "@/lib/job-posting-text-rules";
import { scheduleFromForm } from "@/lib/posting-schedule";
import { JobPostingError, retryJobPostingAnnouncements, type JobPostingFields, type PostingSubmitOptions, type jobPostingsFor } from "@/lib/job-postings";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { postingsForRequest } from "@/lib/portal/postings";
import { rolesForRequest } from "@/lib/portal/roles";
import type { AddRoleResult } from "@/lib/job-roles-store";

export type FormState = { error?: string; fieldErrors?: Partial<Record<keyof JobPostingFields | "templateName", string>> };

/** The form's fields. A half-filled Work schedule is a field error, so nothing is saved with it. */
function fieldsFromForm(data: FormData) {
  if (scheduleFromForm(data).invalid) throw new JobPostingError("validation", { workSchedule: "invalid" });
  const fields = readFields(data);
  const errors: NonNullable<FormState["fieldErrors"]> = {};
  const criteria = screeningCriteriaError(fields.screeningCriteria);
  if (criteria) errors.screeningCriteria = criteria;
  const documents = fields.requiredDocuments.map(documentNameError).find(Boolean);
  if (documents) errors.requiredDocuments = documents;
  const name = data.get("saveAsTemplate") || data.get("templateName") ? templateNameError(String(data.get("templateName") ?? "")) : "";
  if (name) errors.templateName = name;
  if (Object.keys(errors).length) throw new JobPostingError("validation", errors);
  return fields;
}

/** The ticked "Save as template" box asks to save a named Job Template with the posting. */
function templateOptions(data: FormData): PostingSubmitOptions | undefined {
  return data.get("saveAsTemplate") ? { saveAsTemplate: { name: String(data.get("templateName") ?? "") } } : undefined;
}

const MESSAGES = {
  unavailable: "HRMS could not reach the Portal or database. Please try again in a moment.",
  "not-found": "This Job Posting no longer exists.",
  "not-open": "Only an Open Job Posting can be changed here.",
  validation: "Complete the highlighted fields.",
  "not-draft": "Only a Draft can be changed here.",
  invalid: "",
  denied: "",
} satisfies Record<JobPostingError["reason"], string>;

/** Runs a Job Posting operation, turning refusals into form messages or the right redirect. */
async function run(operation: (postings: ReturnType<typeof jobPostingsFor>) => Promise<unknown>): Promise<FormState> {
  try {
    await operation(await postingsForRequest());
  } catch (error) {
    if (!(error instanceof JobPostingError)) throw error;
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    // The saved edits are what the page should now show, not the stale copy.
    revalidatePath("/job-postings", "layout");
    return { error: MESSAGES[error.reason], fieldErrors: error.fieldErrors };
  }
  revalidatePath("/job-postings", "layout");
  redirect("/job-postings");
}

export async function createDraft(_: FormState, data: FormData): Promise<FormState> {
  const publish = data.get("intent") === "publish";
  const options = templateOptions(data);
  return run(async (postings) => {
    if (publish) {
      await postings.createAndPublish(fieldsFromForm(data), options);
      after(() => retryJobPostingAnnouncements());
    } else {
      await postings.saveDraft(fieldsFromForm(data), options);
    }
  });
}

export async function updateDraft(id: string, _: FormState, data: FormData): Promise<FormState> {
  const publish = data.get("intent") === "publish";
  const options = templateOptions(data);
  return run(async (postings) => {
    await postings.editDraft(id, fieldsFromForm(data), publish ? undefined : options);
    if (publish) {
      await postings.publish(id, options);
      after(() => retryJobPostingAnnouncements());
    }
  });
}

export async function updateOpen(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run((postings) => postings.editOpen(id, fieldsFromForm(data)));
}

export async function closePosting(id: string): Promise<FormState> {
  return run((postings) => postings.close(id));
}

export async function fillPosting(id: string): Promise<FormState> {
  return run((postings) => postings.markFilled(id));
}

export async function removeDraft(id: string): Promise<FormState> {
  return run((postings) => postings.deleteDraft(id));
}

/** "Add a new role…" in the Job title: saves a valid role to the list and returns it to be selected. */
export async function addJobRole(name: string): Promise<AddRoleResult> {
  return (await rolesForRequest()).add(String(name ?? ""));
}
