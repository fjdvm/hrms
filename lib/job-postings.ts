import { deliverAnnouncements } from "./job-posting-announcements";
import { MAX_SALARY } from "./salary-limits";
import { auditedMutation, deliverAuditEvents } from "./audit";
import { randomUUID } from "node:crypto";
import { database, type Database } from "./database";
import { accessFor } from "./portal/access";
import { resolvePostingWorkplace } from "./workplaces/resolve";
import { isPosRole } from "./pos-roles";
import { ensureHrmsSite } from "./workplaces/ensure-site";
import type { Staff } from "./portal/client";

export type PostingSubmitOptions = { saveAsTemplate?: { name?: string } };

export type JobPostingStatus = "draft" | "open" | "closed" | "filled";
export type JobPostingFields = {
  title: string;
  department: string;
  employmentType: string;
  location: string;
  description: string;
  requirements: string;
  responsibilities: string[];
  benefits: string[];
  requiredDocuments: string[];
  screeningCriteria: string[];
  deadline: Date | null;
  openings: number | null;
  salaryFrom: number | null;
  salaryTo: number | null;
  workSchedule: string | null;
};
export type JobPosting = JobPostingFields & {
  id: string;
  status: JobPostingStatus;
  firstPublishedAt: Date | null;
  updatedAt: Date;
};

/** List-only projection; Applications remain owned by Careers. */
export type JobPostingListItem = JobPosting & { readonly applicantCount: number };

/** A Postgres connection; tests supply disposable Postgres, never shared data. */
export type PostingDatabase = Database;

export class JobPostingError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "not-found" | "not-draft" | "not-open" | "validation", public readonly fieldErrors: Partial<Record<keyof JobPostingFields | "templateName", string>> = {}) {
    super(`Job Posting: ${reason}`);
  }
}

const columns = `id, title, department, employment_type AS "employmentType",
  location, description, requirements, responsibilities, benefits, required_documents AS "requiredDocuments",
  screening_criteria AS "screeningCriteria", salary_from AS "salaryFrom", salary_to AS "salaryTo", work_schedule AS "workSchedule", openings, deadline, status, first_published_at AS "firstPublishedAt", updated_at AS "updatedAt"`;

/** Internal maintenance entry point; callers must authenticate the scheduled request. */
export async function closeExpiredJobPostings(db: PostingDatabase = database): Promise<void> {
  await db.query(`UPDATE public.job_postings SET status = 'closed', updated_at = clock_timestamp()
    WHERE status = 'open' AND deadline <= clock_timestamp()`);
}

const fieldColumns = {
  title: "title", department: "department", employmentType: "employment_type",
  location: "location", description: "description", requirements: "requirements",
  requiredDocuments: "required_documents", screeningCriteria: "screening_criteria", deadline: "deadline", openings: "openings",
  salaryFrom: "salary_from", salaryTo: "salary_to", workSchedule: "work_schedule",
} as const;
const postingFieldColumns = { ...fieldColumns, responsibilities: "responsibilities", benefits: "benefits" } as const;

/** Openings are 1–99 (two digits) and a monthly salary is a whole number of up to five digits (QA, final defense). */
export const MAX_OPENINGS = 99;
export { MAX_SALARY };

function invalidOpenings(value: number | null | undefined): boolean {
  return value !== undefined && value !== null &&
    (!Number.isInteger(value) || value <= 0 || value > MAX_OPENINGS);
}

function validatePostingOpenings(fields: Partial<JobPostingFields>) {
  if (invalidOpenings(fields.openings)) {
    throw new JobPostingError("validation", { openings: "openings must be a whole number from 1 to 99" });
  }
}

const salaryRangeErrors = { salaryFrom: "salary-from must not exceed salary-to", salaryTo: "salary-to must not be below salary-from" };

type SalaryError = typeof JobPostingError | typeof JobTemplateError;

function validateSalary(fields: Partial<JobTemplateFields>, ErrorType: SalaryError) {
  const errors: Partial<Record<"salaryFrom" | "salaryTo", string>> = {};
  for (const field of ["salaryFrom", "salaryTo"] as const) {
    const value = fields[field];
    if (value !== undefined && value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_SALARY)) {
      errors[field] = "salary must be a whole number of up to 5 digits";
    }
  }
  if (Object.keys(errors).length) throw new ErrorType("validation", errors);
  if (fields.salaryFrom != null && fields.salaryTo != null && fields.salaryFrom > fields.salaryTo) {
    throw new ErrorType("validation", salaryRangeErrors);
  }
}

/** Constraints validate the resulting row atomically, including partial edits. */
async function salaryMutation<T>(...args: Parameters<typeof auditedMutation<T>>) {
  try {
    return await auditedMutation<T>(...args);
  } catch (error) {
    const failure = error as { code?: string; constraint?: string };
    if (failure?.code === "23514" && failure.constraint?.endsWith("_salary_range_check")) {
      const ErrorType = args[2].startsWith("job_template.") ? JobTemplateError : JobPostingError;
      throw new ErrorType("validation", salaryRangeErrors);
    }
    throw error;
  }
}

// ECMAScript trim whitespace, shared by SQL validation and field error reporting.
const whitespace = " \t\n\r\v\f\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

function templateNameFor(options?: PostingSubmitOptions): string | undefined {
  const name = options?.saveAsTemplate?.name?.trim();
  if (options?.saveAsTemplate && !name) {
    throw new JobPostingError("validation", { templateName: "Template name is required" });
  }
  return name;
}

const requiredPostingFields = ["title", "department", "employmentType", "location", "description"] as const;

function publicationErrors(fields: Partial<JobPostingFields>) {
  const errors: Partial<Record<keyof JobPostingFields, string>> = {};
  for (const field of requiredPostingFields) {
    if (!fields[field]?.trim()) errors[field] = `${field} is required`;
  }
  if (!fields.deadline || !Number.isFinite(fields.deadline.getTime()) || fields.deadline.getTime() <= Date.now()) {
    errors.deadline = "deadline must be a valid future date";
  }
  return errors;
}

/** Normalise the resulting value inside the write, including legacy rows and partial edits.
 * Keep the first spelling and original order when names differ only by case.
 */
function normalisedDocuments(expression: string): string {
  return `(SELECT COALESCE(jsonb_agg(name ORDER BY position), '[]'::jsonb)
    FROM (SELECT DISTINCT ON (lower(name)) name, position
      FROM (SELECT btrim(value, '${whitespace}') AS name, position
        FROM jsonb_array_elements_text(${expression}) WITH ORDINALITY AS documents(value, position)) trimmed
      WHERE name <> '' ORDER BY lower(name), position) unique_documents)`;
}

/** Server-side interface. Pass the opaque Portal session handle from the request.
 * Each operation asks the Portal anew, so revocation takes effect immediately.
 */
export function jobPostingsFor(sessionHandle: string | undefined, db: PostingDatabase = database) {
  async function authorize() {
    const result = await accessFor(sessionHandle).check("Job Postings");
    if (result.decision !== "allowed") throw new JobPostingError(result.decision);
    return result.staff;
  }

  async function draftMissing(id: string): Promise<never> {
    const { rows } = await db.query(`SELECT id FROM public.job_postings WHERE id = $1`, [id]);
    throw new JobPostingError(rows.length ? "not-draft" : "not-found");
  }

  const expire = () => closeExpiredJobPostings(db);

  /** A POS role's Location is a POS workplace; any other role's is free text, linked to a workplace only when it names one. The typed name becomes the
   * workplace's canonical name and its id is saved beside it. An undefined id means Location is not being changed. */
  async function withWorkplace(staff: Staff, postingId: string | null, fields: Partial<JobPostingFields>): Promise<{ fields: Partial<JobPostingFields>; workplaceId?: number | null }> {
    if (fields.location === undefined) return { fields };
    const title = fields.title ?? (postingId === null ? ""
      : (await db.query<{ title: string }>(`SELECT title FROM public.job_postings WHERE id::text = $1`, [postingId])).rows[0]?.title ?? "");
    let resolved = await resolvePostingWorkplace(db, postingId, fields.location, isPosRole(title));
    // "Custom" for a role that is not a POS role: a new place name is added as an HRMS site, so the next posting can pick it from the list.
    if (resolved && resolved.workplaceId === null && resolved.name && !isPosRole(title)) {
      const site = await ensureHrmsSite(db, staff, resolved.name);
      if ("problem" in site) throw new JobPostingError("validation", { location: site.problem });
      resolved = { name: site.name, workplaceId: site.id };
    }
    if (!resolved) throw new JobPostingError("validation", { location: "Choose a POS branch from the list. POS roles work at a POS store or bazaar." });
    return { fields: { ...fields, location: resolved.name }, workplaceId: resolved.workplaceId };
  }

  async function change(id: string, status: "draft" | "open", fields: Partial<JobPostingFields>, target: JobPostingStatus, options?: PostingSubmitOptions) {
    const staff = await authorize();
    const templateName = templateNameFor(options);
    validatePostingOpenings(fields);
    validateSalary(fields, JobPostingError);
    const placed = await withWorkplace(staff, id, fields);
    fields = placed.fields;
    await expire();
    if (fields.deadline && !Number.isFinite(fields.deadline.getTime())) {
      throw new JobPostingError("validation", { deadline: "deadline must be a valid future date" });
    }
    const names = postingFieldColumns;
    const values: unknown[] = [id, status, target, whitespace];
    const expressions: Record<string, string> = { ...names };
    const updates = ["status = $3", "updated_at = clock_timestamp()"];
    if (status === "draft" && target === "open") {
      updates.push("first_published_at = COALESCE(first_published_at, clock_timestamp())");
    }
    for (const field of Object.keys(names) as (keyof typeof names)[]) {
      if (fields[field] === undefined) continue;
      const json = field === "requiredDocuments" || field === "screeningCriteria" || field === "responsibilities" || field === "benefits";
      values.push(json ? JSON.stringify(fields[field]) : fields[field]);
      const expression = `$${values.length}${json ? "::jsonb" : field === "deadline" ? "::timestamptz" : field === "openings" ? "::integer" : field === "salaryFrom" || field === "salaryTo" ? "::double precision" : "::text"}`;
      expressions[field] = expression;
      updates.push(`${names[field]} = ${field === "requiredDocuments" ? normalisedDocuments(expression) : expression}`);
    }
    if (fields.requiredDocuments === undefined) {
      updates.push(`required_documents = ${normalisedDocuments("required_documents")}`);
    }
    if (placed.workplaceId !== undefined) { values.push(placed.workplaceId); updates.push(`workplace_id = $${values.length}::integer`); }
    const required = requiredPostingFields;
    // Validate the resulting row inside the write, including concurrent edits.
    const validation = target === "open"
      ? required.map((field) => `length(btrim(${expressions[field]}, $4::text)) > 0`)
        .concat([`${expressions.deadline} > clock_timestamp()`]).join(" AND ")
      : "TRUE";
    const action = target === "closed" ? "job_posting.closed" : target === "filled" ? "job_posting.filled" : status === "draft" ? "job_posting.published" : "job_posting.updated";
    const { rows } = await salaryMutation<JobPosting>(db, staff, action,
      `UPDATE public.job_postings SET ${updates.join(", ")}
       WHERE id = $1 AND status = $2 AND $4::text IS NOT NULL AND (${validation})
         AND (status != 'open' OR deadline > clock_timestamp()) RETURNING ${columns}`, values, templateName,
    );
    if (rows[0]) return rows[0];
    await expire();
    const current = (await db.query<JobPosting>(`SELECT ${columns} FROM public.job_postings WHERE id = $1`, [id])).rows[0];
    if (!current) throw new JobPostingError("not-found");
    if (current.status !== status) throw new JobPostingError(status === "draft" ? "not-draft" : "not-open");
    const candidate = { ...current, ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) };
    throw new JobPostingError("validation", publicationErrors(candidate));
  }

  async function create(typed: Partial<JobPostingFields>, publish: boolean, options?: PostingSubmitOptions): Promise<JobPosting> {
    const staff = await authorize();
    const templateName = templateNameFor(options);
    const { fields, workplaceId } = await withWorkplace(staff, null, typed);
    if (publish) {
      const errors = publicationErrors(fields);
      for (const validate of [() => validatePostingOpenings(fields), () => validateSalary(fields, JobPostingError)]) {
        try { validate(); } catch (error) {
          if (!(error instanceof JobPostingError)) throw error;
          Object.assign(errors, error.fieldErrors);
        }
      }
      if (Object.keys(errors).length) throw new JobPostingError("validation", errors);
    } else {
      validatePostingOpenings(fields);
      validateSalary(fields, JobPostingError);
    }
    const { rows } = await salaryMutation<JobPosting>(db, staff, publish ? "job_posting.published" : "job_posting.created",
      `INSERT INTO public.job_postings
        (id, title, department, employment_type, location, description, requirements,
         required_documents, screening_criteria, openings, salary_from, salary_to, work_schedule, deadline, status, first_published_at, responsibilities, benefits, workplace_id)
       SELECT $1,$2,$3,$4,$5,$6,$7,${normalisedDocuments("$8::jsonb")},$9::jsonb,$10,$11,$12,$13,$14,$15,CASE WHEN $15 = 'open' THEN clock_timestamp() END,$16::jsonb,$17::jsonb,$18::integer
       WHERE $15 = 'draft' OR $14::timestamptz > clock_timestamp() RETURNING ${columns}`,
      [randomUUID(), fields.title ?? "", fields.department ?? "", fields.employmentType ?? "",
        fields.location ?? "", fields.description ?? "", fields.requirements ?? "",
        JSON.stringify(fields.requiredDocuments ?? []), JSON.stringify(fields.screeningCriteria ?? []),
        fields.openings ?? null, fields.salaryFrom ?? null, fields.salaryTo ?? null, fields.workSchedule ?? null, fields.deadline ?? null, publish ? "open" : "draft",
        JSON.stringify(fields.responsibilities ?? []), JSON.stringify(fields.benefits ?? []), workplaceId ?? null], templateName,
    );
    if (!rows[0]) throw new JobPostingError("validation", { deadline: "deadline must be a valid future date" });
    return rows[0];
  }

  return {
    publish: (id: string, options?: PostingSubmitOptions) => change(id, "draft", {}, "open", options),
    editOpen: (id: string, fields: Partial<JobPostingFields>) => change(id, "open", fields, "open"),
    close: (id: string) => change(id, "open", {}, "closed"),
    markFilled: (id: string) => change(id, "open", {}, "filled"),
    async closeExpired(): Promise<void> {
      await authorize();
      await expire();
    },
    saveDraft: (fields: Partial<JobPostingFields>, options?: PostingSubmitOptions) => create(fields, false, options),
    createAndPublish: (fields: Partial<JobPostingFields>, options?: PostingSubmitOptions) => create(fields, true, options),
    async editDraft(id: string, typed: Partial<JobPostingFields>, options?: PostingSubmitOptions): Promise<JobPosting> {
      const staff = await authorize();
      const templateName = templateNameFor(options);
      validatePostingOpenings(typed);
      validateSalary(typed, JobPostingError);
      const { fields, workplaceId } = await withWorkplace(staff, id, typed);
      const names = postingFieldColumns;
      const values: unknown[] = [id];
      const updates: string[] = [`required_documents = ${normalisedDocuments("required_documents")}`];
      for (const field of Object.keys(names) as (keyof typeof names)[]) {
        if (fields[field] === undefined) continue;
        const json = field === "requiredDocuments" || field === "screeningCriteria" || field === "responsibilities" || field === "benefits";
        values.push(json ? JSON.stringify(fields[field]) : fields[field]);
        const expression = `$${values.length}${json ? "::jsonb" : ""}`;
        if (field === "requiredDocuments") updates[0] = `required_documents = ${normalisedDocuments(expression)}`;
        else updates.push(`${names[field]} = ${expression}`);
      }
      if (workplaceId !== undefined) { values.push(workplaceId); updates.push(`workplace_id = $${values.length}::integer`); }
      const updatedAt = values.length > 1 ? "clock_timestamp()"
        : `CASE WHEN required_documents IS DISTINCT FROM ${normalisedDocuments("required_documents")}
           THEN clock_timestamp() ELSE updated_at END`;
      const sql = `UPDATE public.job_postings SET ${updates.join(", ")}, updated_at = ${updatedAt}
           WHERE id = $1 AND status = 'draft' RETURNING ${columns}`;
      const { rows } = await salaryMutation<JobPosting>(db, staff, "job_posting.updated", sql, values, templateName);
      if (!rows[0]) await draftMissing(id);
      return rows[0];
    },
    /** The open POS stores and bazaars a POS role's Location can be. Needs only the Job Postings Module. */
    async workplaceNames(): Promise<string[]> {
      await authorize();
      return (await db.query<{ name: string }>(`SELECT name FROM public.hrms_workplaces WHERE is_active AND source = 'pos' ORDER BY lower(name)`)).rows.map((row) => row.name);
    },
    /** The open workplaces a role that is not a POS role can be placed at: HRMS-owned sites only (main kitchen, offices); POS stores and bazaars are for POS roles (QA, final defense). The "Custom" choice still adds to this list. */
    async siteNames(): Promise<string[]> {
      await authorize();
      return (await db.query<{ name: string }>(`SELECT name FROM public.hrms_workplaces WHERE is_active AND source <> 'pos' ORDER BY lower(name)`)).rows.map((row) => row.name);
    },
    async deleteDraft(id: string): Promise<void> {
      await authorize();
      const { rows } = await db.query(
        `DELETE FROM public.job_postings WHERE id = $1 AND status = 'draft' RETURNING id`, [id],
      );
      if (!rows.length) await draftMissing(id);
    },
    async list(filters: { status?: JobPostingStatus; search?: string } = {}): Promise<JobPostingListItem[]> {
      await authorize();
      await expire();
      return (await db.query<JobPostingListItem>(
        `SELECT ${columns},
           coalesce(application_counts.total, 0) AS "applicantCount"
         FROM public.job_postings
         LEFT JOIN (
           SELECT job_posting_id, count(*)::integer AS total
           FROM public.applications WHERE status <> 'Withdrawn'
           GROUP BY job_posting_id
         ) AS application_counts ON application_counts.job_posting_id = job_postings.id
         WHERE ($1::text IS NULL OR status = $1)
           AND ($2::text IS NULL OR strpos(lower(title), lower($2)) > 0)
         ORDER BY updated_at DESC, id`,
        [filters.status ?? null, filters.search ?? null],
      )).rows;
    },
    async read(id: string): Promise<JobPosting | undefined> {
      await authorize();
      await expire();
      return (await db.query<JobPosting>(`SELECT ${columns} FROM public.job_postings WHERE id = $1`, [id])).rows[0];
    },
  };
}

export type JobTemplateFields = Omit<JobPostingFields, "deadline">;
export type JobTemplate = JobTemplateFields & { id: string; name: string | null; updatedAt: Date };

export class JobTemplateError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "not-found" | "validation", public readonly fieldErrors: Partial<Record<keyof JobTemplateFields, string>> = {}) {
    super(`Job Template: ${reason}`);
  }
}

const templateColumns = `id, name, title, department, employment_type AS "employmentType",
  location, description, requirements, responsibilities, benefits, required_documents AS "requiredDocuments",
  screening_criteria AS "screeningCriteria", salary_from AS "salaryFrom", salary_to AS "salaryTo", work_schedule AS "workSchedule", openings, updated_at AS "updatedAt"`;

/** Explicit template saves only. Postings keep copied values, never a template id. */
export function jobTemplatesFor(sessionHandle: string | undefined, db: PostingDatabase = database) {
  async function authorize() {
    const result = await accessFor(sessionHandle).check("Job Postings");
    if (result.decision !== "allowed") throw new JobTemplateError(result.decision);
    return result.staff;
  }

  return {
    async create(fields: Partial<JobTemplateFields>): Promise<JobTemplate> {
      const staff = await authorize();
      validateSalary(fields, JobTemplateError);
      if (invalidOpenings(fields.openings)) throw new JobTemplateError("validation", { openings: "openings must be a whole number from 1 to 99" });
      return (await salaryMutation<JobTemplate>(db, staff, "job_template.created",
        `INSERT INTO public.job_templates
          (id, title, department, employment_type, location, description, requirements,
           required_documents, screening_criteria, openings, salary_from, salary_to, work_schedule, responsibilities, benefits)
         VALUES ($1,$2,$3,$4,$5,$6,$7,${normalisedDocuments("$8::jsonb")},$9::jsonb,$10,$11,$12,$13,$14::jsonb,$15::jsonb) RETURNING ${templateColumns}`,
        [randomUUID(), fields.title ?? "", fields.department ?? "", fields.employmentType ?? "",
          fields.location ?? "", fields.description ?? "", fields.requirements ?? "",
          JSON.stringify(fields.requiredDocuments ?? []), JSON.stringify(fields.screeningCriteria ?? []), fields.openings ?? null, fields.salaryFrom ?? null, fields.salaryTo ?? null, fields.workSchedule ?? null, JSON.stringify(fields.responsibilities ?? []), JSON.stringify(fields.benefits ?? [])],
      )).rows[0];
    },
    async edit(id: string, fields: Partial<JobTemplateFields>): Promise<JobTemplate> {
      const staff = await authorize();
      validateSalary(fields, JobTemplateError);
      if (invalidOpenings(fields.openings)) throw new JobTemplateError("validation", { openings: "openings must be a whole number from 1 to 99" });
      const values: unknown[] = [id];
      const updates: string[] = [`required_documents = ${normalisedDocuments("required_documents")}`];
      for (const field of Object.keys(postingFieldColumns) as (keyof typeof postingFieldColumns)[]) {
        if (field === "deadline" || fields[field] === undefined) continue;
        const json = field === "requiredDocuments" || field === "screeningCriteria" || field === "responsibilities" || field === "benefits";
        values.push(json ? JSON.stringify(fields[field]) : fields[field]);
        const expression = `$${values.length}${json ? "::jsonb" : ""}`;
        if (field === "requiredDocuments") updates[0] = `required_documents = ${normalisedDocuments(expression)}`;
        else updates.push(`${postingFieldColumns[field]} = ${expression}`);
      }
      const updatedAt = values.length > 1 ? "clock_timestamp()"
        : `CASE WHEN required_documents IS DISTINCT FROM ${normalisedDocuments("required_documents")}
           THEN clock_timestamp() ELSE updated_at END`;
      const sql = `UPDATE public.job_templates SET ${updates.join(", ")}, updated_at = ${updatedAt}
           WHERE id = $1 RETURNING ${templateColumns}`;
      const { rows } = await salaryMutation<JobTemplate>(db, staff, "job_template.updated", sql, values);
      if (!rows[0]) throw new JobTemplateError("not-found");
      return rows[0];
    },
    async delete(id: string): Promise<void> {
      const staff = await authorize();
      const { rows } = await auditedMutation(db, staff, "job_template.deleted", `DELETE FROM public.job_templates WHERE id = $1 RETURNING id, title`, [id]);
      if (!rows.length) throw new JobTemplateError("not-found");
    },
    async startPosting(id: string): Promise<JobPosting> {
      const staff = await authorize();
      const { rows } = await salaryMutation<JobPosting>(db, staff, "job_posting.created",
        `INSERT INTO public.job_postings
          (id, title, department, employment_type, location, description, requirements,
           required_documents, screening_criteria, openings, salary_from, salary_to, work_schedule, responsibilities, benefits, deadline, status, workplace_id)
         SELECT $2, title, department, employment_type, location, description, requirements,
           ${normalisedDocuments("required_documents")}, screening_criteria, openings, salary_from, salary_to, work_schedule, responsibilities, benefits, NULL, 'draft',
           (SELECT w.id FROM public.hrms_workplaces w WHERE lower(btrim(w.name)) = lower(btrim(job_templates.location)))
         FROM public.job_templates WHERE id = $1 RETURNING ${columns}`, [id, randomUUID()],
      );
      if (!rows[0]) throw new JobTemplateError("not-found");
      return rows[0];
    },
    async list(): Promise<JobTemplate[]> {
      await authorize();
      return (await db.query<JobTemplate>(`SELECT ${templateColumns} FROM public.job_templates ORDER BY updated_at DESC, id`)).rows;
    },
  };
}

/** Called only after authenticating the maintenance request. */
export async function retryJobPostingAuditDelivery(db: PostingDatabase = database) {
  await deliverAuditEvents(db);
}

/** Authenticated maintenance only; announcement delivery never runs on the publish path. */
export async function retryJobPostingAnnouncements(db: PostingDatabase = database) {
  await deliverAnnouncements(db);
  await deliverAuditEvents(db);
}
