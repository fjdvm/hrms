import { database, type Database } from "./database";
import { accessFor } from "./portal/access";
import { buildRoleList, checkRole } from "./job-roles";
import { matchKey } from "./validators/text";

export type AddRoleResult = { ok: true; role: string } | { ok: false; error: string };

/** The Job title roles for the Staff member making this request: reading the list and adding a role. Needs the Job Postings Module. */
export function jobRolesFor(sessionHandle: string | undefined, db: Database = database) {
  async function allowed() {
    return (await accessFor(sessionHandle).check("Job Postings")).decision === "allowed";
  }

  return {
    /** Saved and seeded roles plus every title in Job Templates and Job Postings, merged and sorted. */
    async list(): Promise<string[]> {
      if (!(await allowed())) return [];
      const { rows } = await db.query<{ name: string }>(
        `SELECT name FROM public.job_roles
         UNION ALL SELECT title FROM public.job_templates
         UNION ALL SELECT title FROM public.job_postings`);
      return buildRoleList(rows.map((row) => row.name));
    },

    /** Saves a new role to the list, or finds the one already there (ignoring case and extra spaces). */
    async add(input: string): Promise<AddRoleResult> {
      if (!(await allowed())) return { ok: false, error: "You can't add a role." };
      const checked = checkRole(input);
      if (!checked.ok) return checked;
      await db.query(`INSERT INTO public.job_roles (key, name) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [matchKey(checked.role), checked.role]);
      const { rows } = await db.query<{ name: string }>(`SELECT name FROM public.job_roles WHERE key = $1`, [matchKey(checked.role)]);
      return { ok: true, role: rows[0]?.name ?? checked.role };
    },
  };
}
