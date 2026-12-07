import type { RetentionRule } from "./routine";
import { careersApplicationsRule, manualApplicationsRule } from "./rules/applications";
import { employeesRule } from "./rules/employees";

/** The data types wired to the retention routine. Careers accounts, Portal Users and Audit Events are added by their own tickets. */
export const RETENTION_RULES: readonly RetentionRule[] = [careersApplicationsRule, manualApplicationsRule, employeesRule];
