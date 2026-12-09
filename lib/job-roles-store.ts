import { database, type Database } from "./database";
import { accessFor } from "./portal/access";
import { buildRoleList, checkRole, DEFAULT_ROLES } from "./job-roles";
import { matchKey } from "./validators/text";

/** The Role dropdown's choices: the default roles plus the titles of published Job Postings. */
export async function roleChoices(db: Database): Promise<string[]> {
  const { rows } = await db.query<{ title: string }>(`SELECT title FROM public.job_postings WHERE status = 'open'`);
  return buildRoleList(DEFAULT_ROLES, rows.map((row) => row.title));
}

/** The same choices for the Employee Information Module, which has its own grant. */
export function employeeRolesFor(sessionHandle: string | undefined, db: Database = database) {
  return {
    async list(): Promise<string[]> {
      if ((await accessFor(sessionHandle).check("Employee Information")).decision !== "allowed") return [];
      return roleChoices(db);
    },
  };
}

export type AddRoleResult = { ok: true; role: string } | { ok: false; error: string };

/** The Job title roles for the Staff member making this request: reading the list and adding a role. Needs the Job Postings Module. */
export function jobRolesFor(sessionHandle: string | undefined, db: Database = database) {
  async function allowed() {
    return (await accessFor(sessionHandle).check("Job Postings")).decision === "allowed";
  }

  return {
    /** The default roles plus the title of every published (open) Job Posting, merged and sorted. Test roles and old drafts never show. */
    async list(): Promise<string[]> {
      if (!(await allowed())) return [];
      return roleChoices(db);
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
