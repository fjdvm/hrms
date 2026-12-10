/**
 * Makes a position a Cashier position, the way HR does in KPI setup: a weight set for it that gives the sales KPI (migration 0055) a weight
 * above 0. Performance evaluates Cashiers only, so a test Employee must hold such a position to be on a roster.
 *
 * The weights are the default set's (30, 25, 15, 15, 15) times 0.8, plus sales 20. While sales is Not applicable (no linked POS account,
 * the usual case in these tests) the rest are rescaled to 100 in the same proportions as the default set, so scores come out as they
 * would under the default set. The legacy columns, which cannot hold a sixth weight, keep the default set's valid total of their own.
 */
export async function cashierPosition(db: { query: (sql: string, params?: unknown[]) => Promise<unknown> }, position = "Branch Cashier") {
  const result = await db.query(`INSERT INTO public.hrms_weight_sets (name, position, position_key, attendance_rate, punctuality, full_shift, training_completion, evaluator_rating, created_by_id, created_by_name, updated_by_id, updated_by_name)
    VALUES ($1, $1, lower(btrim(regexp_replace($1, '\\s+', ' ', 'g'))), 30, 25, 15, 15, 15, 'system', 'System', 'system', 'System') RETURNING id`, [position]) as { rows: { id: number }[] };
  const id = result.rows[0].id;
  await db.query(`INSERT INTO public.hrms_weight_set_items (set_id, kpi_id, weight) VALUES ($1, 'attendanceRate', 24), ($1, 'punctuality', 20), ($1, 'fullShift', 12), ($1, 'trainingCompletion', 12), ($1, 'evaluatorRating', 12), ($1, 'sales', 20)`, [id]);
  return id;
}
