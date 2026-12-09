import { database, type Database } from "../database";
import { accessFor } from "../portal/access";
import { auditStep, deliverAuditEvents, queueAuditedChange } from "../audit";
import { posApiClient, PosReadError } from "../pos-api-client";
import { applyPosBranches, WorkplaceNameClash, type ApplySummary } from "./apply-pos-branches";
import { parsePosBranches, PosBranchListError } from "./pos-branches";
import { cleanSiteName } from "./site-name";
import { applyBackfill, planBackfill, type BackfillGroup, type BackfillSummary } from "./backfill";

/** The Module that opens the Workplaces screen and every change on it. */
export const WORKPLACES_MODULE = "Employee Information";

export class WorkplaceError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found" | "name-taken" | "managed-in-pos", public readonly problem?: string) {
    super(`Workplaces: ${reason}`);
  }
}

export type WorkplaceRow = {
  id: number; name: string; source: "pos" | "hrms"; type: "Store" | "Bazaar" | null; isActive: boolean; employees: number;
  /** Manila time of the last POS list that included this row, "YYYY-MM-DD HH:mm"; null for an HRMS site. */
  syncedAt: string | null;
};
export type RefreshResult = { ok: true; summary: ApplySummary } | { ok: false; reason: "not-configured" | "unreachable" | "rejected" | "name-clash" | "failed" };

const AUDIT = { added: "workplace.created", renamed: "workplace.renamed", closed: "workplace.closed", reopened: "workplace.reopened" } as const;

/** The Workplaces boundary for the Staff member making the request: the Module is checked with the Portal on every call. */
export function workplacesFor(sessionHandle: string | undefined, db: Database = database, pos: Pick<ReturnType<typeof posApiClient>, "branches"> = posApiClient()) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check(WORKPLACES_MODULE);
    if (access.decision !== "allowed") throw new WorkplaceError(access.decision);
    return access.staff;
  }
  const target = (id: number | string) => ({ type: "workplace", id: String(id), display_name: "Workplace" });

  async function list(): Promise<WorkplaceRow[]> {
    await authorise();
    const { rows } = await db.query<WorkplaceRow>(`SELECT w.id, w.name, w.source, w.pos_branch_type AS type, w.is_active AS "isActive",
        (SELECT count(*)::int FROM public.hrms_employees e WHERE e.workplace_id = w.id) AS employees,
        to_char(w.synced_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH24:MI') AS "syncedAt"
      FROM public.hrms_workplaces w ORDER BY w.source DESC, lower(w.name)`);
    return rows;
  }

  /** The names an Employee, job posting or Offer can be given: open workplaces only, POS stores and bazaars first. */
  async function choices(): Promise<string[]> {
    await authorise();
    const { rows } = await db.query<{ name: string }>(`SELECT name FROM public.hrms_workplaces WHERE is_active ORDER BY source DESC, lower(name)`);
    return rows.map((row) => row.name);
  }

  async function groups(): Promise<{ pos: string[]; sites: string[] }> {
    await authorise();
    const { rows } = await db.query<{ name: string; source: string }>(`SELECT name, source FROM public.hrms_workplaces WHERE is_active ORDER BY lower(name)`);
    return { pos: rows.filter((row) => row.source === "pos").map((row) => row.name), sites: rows.filter((row) => row.source === "hrms").map((row) => row.name) };
  }

  /** Reads the POS list once and applies it. A POS that is down, slow or sends a bad list leaves the stored list as it was; this never throws for that. */
  async function refreshFromPos(): Promise<RefreshResult> {
    await authorise();
    try {
      const body = await pos.branches();
      const branches = parsePosBranches((body as { branches?: unknown } | null)?.branches);
      return { ok: true, summary: await applyPosBranches(db, branches, "read") };
    } catch (error) {
      if (error instanceof PosReadError) return { ok: false, reason: error.reason === "not-configured" ? "not-configured" : error.reason === "unreachable" ? "unreachable" : "rejected" };
      if (error instanceof PosBranchListError) return { ok: false, reason: "rejected" };
      if (error instanceof WorkplaceNameClash) return { ok: false, reason: "name-clash" };
      console.error("Workplace refresh from the POS failed");
      return { ok: false, reason: "failed" };
    }
  }

  async function createSite(rawName: unknown): Promise<number> {
    const staff = await authorise();
    const cleaned = cleanSiteName(rawName);
    if ("problem" in cleaned) throw new WorkplaceError("validation", cleaned.problem);
    const { rows } = await queueAuditedChange<{ id: number }>(db, { module: WORKPLACES_MODULE, action: AUDIT.added, staff, target: target("new"), description: `${staff.name} added an HRMS workplace.`,
      metadata: { source: "hrms" } }, `INSERT INTO public.hrms_workplaces (name, source) VALUES ($1, 'hrms') ON CONFLICT DO NOTHING RETURNING id`, [cleaned.name]);
    if (!rows.length) throw new WorkplaceError("name-taken", "A workplace with this name already exists.");
    return rows[0].id;
  }

  /** Renames an HRMS site and writes the new name onto its Employees, unsent Offers and job postings. A rename is not a transfer, so no employment history. */
  async function renameSite(id: number, rawName: unknown): Promise<void> {
    const staff = await authorise();
    const cleaned = cleanSiteName(rawName);
    if ("problem" in cleaned) throw new WorkplaceError("validation", cleaned.problem);
    const site = await ownSite(id);
    if (site.name === cleaned.name) return;
    const audit = auditStep({ module: WORKPLACES_MODULE, action: AUDIT.renamed, staff, target: target(id), description: `${staff.name} renamed an HRMS workplace.` }, 3,
      "renamed src", `jsonb_build_object('metadata', jsonb_build_object('workplace_id', src.id, 'source', 'hrms'))`);
    try {
      const { rows } = await db.query<{ id: number }>(`WITH sync AS MATERIALIZED (SELECT set_config('hrms.workplace_sync', 'on', true)),
        renamed AS (UPDATE public.hrms_workplaces w SET name = $2, updated_at = clock_timestamp() FROM sync WHERE w.id = $1 AND w.source = 'hrms' RETURNING w.id, w.name),
        employees AS (UPDATE public.hrms_employees e SET branch = r.name FROM renamed r WHERE e.workplace_id = r.id RETURNING 1),
        offers AS (UPDATE public.hrms_offers o SET branch = r.name FROM renamed r WHERE o.workplace_id = r.id AND o.status = 'Draft' RETURNING 1),
        postings AS (UPDATE public.job_postings p SET location = r.name FROM renamed r WHERE p.workplace_id = r.id RETURNING 1),
        audited AS (${audit.sql})
        SELECT id FROM renamed`, [id, cleaned.name, ...audit.values]);
      if (rows.length) await deliverAuditEvents(db, audit.id);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new WorkplaceError("name-taken", "A workplace with this name already exists.");
      throw error;
    }
  }

  async function setSiteActive(id: number, active: boolean): Promise<void> {
    const staff = await authorise();
    const site = await ownSite(id);
    if (site.isActive === active) return;
    await queueAuditedChange(db, { module: WORKPLACES_MODULE, action: active ? AUDIT.reopened : AUDIT.closed, staff, target: target(id),
      description: `${staff.name} ${active ? "reopened" : "closed"} an HRMS workplace.`, metadata: { workplace_id: id, source: "hrms" } },
      `UPDATE public.hrms_workplaces SET is_active = $2, updated_at = clock_timestamp() WHERE id = $1 AND source = 'hrms' RETURNING id`, [id, active]);
  }

  async function ownSite(id: number): Promise<{ name: string; isActive: boolean }> {
    if (!Number.isSafeInteger(id) || id < 1) throw new WorkplaceError("validation");
    const { rows } = await db.query<{ name: string; source: string; isActive: boolean }>(`SELECT name, source, is_active AS "isActive" FROM public.hrms_workplaces WHERE id = $1`, [id]);
    if (!rows.length) throw new WorkplaceError("not-found");
    if (rows[0].source !== "hrms") throw new WorkplaceError("managed-in-pos", "This workplace is managed in the POS.");
    return rows[0];
  }

  /** Dry run: the text on records with no workplace yet, and the workplace each most likely means. Changes nothing. */
  async function backfillPlan(): Promise<BackfillGroup[]> {
    await authorise();
    return planBackfill(db);
  }

  /**
   * HR's choices for the dry run: a workplace id links the records holding that text; "create" adds an HRMS site named like the text first (or
   * uses the site that already has that name), then links. Anything not listed is skipped. The text on the records is not changed.
   */
  async function linkExisting(choices: { key: string; workplaceId?: number; create?: string }[]): Promise<BackfillSummary> {
    const staff = await authorise();
    if (!Array.isArray(choices) || choices.length > 500) throw new WorkplaceError("validation");
    const links: { key: string; workplaceId: number }[] = [];
    let created = 0;
    for (const choice of choices) {
      if (typeof choice?.key !== "string" || !choice.key) throw new WorkplaceError("validation");
      if (links.some((link) => link.key === choice.key)) continue;
      if (choice.create !== undefined) {
        const cleaned = cleanSiteName(choice.create);
        if ("problem" in cleaned) throw new WorkplaceError("validation", `${choice.create}: ${cleaned.problem}`);
        try { links.push({ key: choice.key, workplaceId: await createSite(cleaned.name) }); created += 1; } catch (error) {
          if (!(error instanceof WorkplaceError) || error.reason !== "name-taken") throw error;
          const { rows } = await db.query<{ id: number }>(`SELECT id FROM public.hrms_workplaces WHERE lower(btrim(name)) = lower($1) LIMIT 1`, [cleaned.name]);
          if (!rows.length) throw error;
          links.push({ key: choice.key, workplaceId: rows[0].id });
        }
      } else if (Number.isSafeInteger(choice.workplaceId) && (choice.workplaceId as number) > 0) links.push({ key: choice.key, workplaceId: choice.workplaceId as number });
      else throw new WorkplaceError("validation");
    }
    if (!links.length) return { groups: 0, employees: 0, offers: 0, postings: 0 };
    return applyBackfill(db, staff, links, created);
  }

  return { list, choices, groups, refreshFromPos, createSite, renameSite, setSiteActive, backfillPlan, linkExisting };
}
