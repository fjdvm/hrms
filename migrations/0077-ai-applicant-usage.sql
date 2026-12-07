-- Applicant-facing AI (résumé prefill, #648). Forward-only and additive: Staff rows and the six-argument hrms_ai_reserve keep working
-- while the old code is still deployed.
-- A usage row now belongs to a Staff member OR an Applicant (the Applicant id only: no name, no email).
ALTER TABLE public.hrms_ai_usage ALTER COLUMN staff_id DROP NOT NULL;
ALTER TABLE public.hrms_ai_usage ADD COLUMN applicant_id text CONSTRAINT hrms_ai_usage_applicant_id_not_blank CHECK (applicant_id IS NULL OR length(btrim(applicant_id)) > 0);
ALTER TABLE public.hrms_ai_usage ADD CONSTRAINT hrms_ai_usage_one_subject CHECK ((staff_id IS NULL) <> (applicant_id IS NULL));
ALTER TABLE public.hrms_ai_usage DROP CONSTRAINT hrms_ai_usage_feature_check;
ALTER TABLE public.hrms_ai_usage ADD CONSTRAINT hrms_ai_usage_feature_check CHECK (feature IN ('job-draft', 'suggestions', 'resume-prefill'));
CREATE INDEX hrms_ai_usage_applicant_day ON public.hrms_ai_usage (applicant_id, feature, usage_day) WHERE counts_toward_limit AND applicant_id IS NOT NULL;
CREATE INDEX hrms_ai_usage_feature_day ON public.hrms_ai_usage (feature, usage_day) WHERE counts_toward_limit;

-- The same atomic reservation, for either kind of subject, with an optional sub-cap for the feature on top of the shared budget.
--   p_subject_kind: 'staff' or 'applicant'.   p_feature_budget: the feature's own daily calls (all subjects), or NULL for none.
-- A refused request is logged as refused and counts for nothing. The sub-cap refusal uses the budget code (AI-0090).
CREATE FUNCTION public.hrms_ai_reserve_subject(p_subject_kind text, p_subject_id text, p_feature text, p_model text, p_limit integer, p_budget integer, p_feature_budget integer, p_now timestamptz)
RETURNS TABLE (usage_id integer, refusal text)
LANGUAGE plpgsql AS $$
DECLARE
  v_day date := (p_now AT TIME ZONE 'Asia/Manila')::date;
  v_staff text := CASE WHEN p_subject_kind = 'staff' THEN p_subject_id END;
  v_applicant text := CASE WHEN p_subject_kind = 'applicant' THEN p_subject_id END;
  v_code text;
  v_id integer;
BEGIN
  IF v_staff IS NULL AND v_applicant IS NULL THEN RAISE EXCEPTION 'unknown subject kind %', p_subject_kind; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('hrms_ai_usage'));
  IF (SELECT count(*) FROM public.hrms_ai_usage WHERE staff_id IS NOT DISTINCT FROM v_staff AND applicant_id IS NOT DISTINCT FROM v_applicant AND feature = p_feature AND usage_day = v_day AND counts_toward_limit) >= p_limit THEN
    v_code := 'AI-0089';
  ELSIF p_budget IS NOT NULL AND (SELECT count(*) FROM public.hrms_ai_usage WHERE usage_day = v_day AND counts_toward_limit) >= p_budget THEN
    v_code := 'AI-0090';
  ELSIF p_feature_budget IS NOT NULL AND (SELECT count(*) FROM public.hrms_ai_usage WHERE feature = p_feature AND usage_day = v_day AND counts_toward_limit) >= p_feature_budget THEN
    v_code := 'AI-0090';
  END IF;
  IF v_code IS NULL THEN
    INSERT INTO public.hrms_ai_usage (staff_id, applicant_id, feature, model, outcome, counts_toward_limit, created_at)
    VALUES (v_staff, v_applicant, p_feature, p_model, 'pending', true, p_now) RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.hrms_ai_usage (staff_id, applicant_id, feature, model, outcome, error_code, error_reason, counts_toward_limit, created_at)
    VALUES (v_staff, v_applicant, p_feature, p_model, 'refused', v_code, CASE v_code WHEN 'AI-0089' THEN 'limit-reached' ELSE 'budget-reached' END, false, p_now) RETURNING id INTO v_id;
  END IF;
  RETURN QUERY SELECT v_id, v_code;
END;
$$;

-- The old Staff signature now delegates, so there is one reservation rule.
CREATE OR REPLACE FUNCTION public.hrms_ai_reserve(p_staff_id text, p_feature text, p_model text, p_limit integer, p_budget integer, p_now timestamptz)
RETURNS TABLE (usage_id integer, refusal text)
LANGUAGE sql AS $$ SELECT * FROM public.hrms_ai_reserve_subject('staff', p_staff_id, p_feature, p_model, p_limit, p_budget, NULL, p_now) $$;

-- Same-file reuse: the validated suggestions for an Applicant and a file's content hash, kept 24 hours then deleted. Suggestions only,
-- never the résumé text.
CREATE TABLE public.hrms_resume_prefill_cache (
  applicant_id text NOT NULL CHECK (length(btrim(applicant_id)) > 0),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  suggestions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (applicant_id, content_hash)
);
CREATE INDEX hrms_resume_prefill_cache_created ON public.hrms_resume_prefill_cache (created_at);
