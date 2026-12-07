# AI spend: the guardrail and the runbook

Applicants are anonymous visitors, so Careers' **Suggest from my résumé** could be used to run up the company's pay-as-you-go AI bill
if nothing capped it. Five layers do. This page says what each is, where its setting lives and what to do when you need to act. The
error codes and every setting's default are in [ai-error-codes.md](ai-error-codes.md); advisory-only use of AI is in
[ADR-0006](adr/0006-ai-is-advisory-only.md).

## The five layers

| # | Layer | Setting (HRMS environment) | Default | Where it is enforced |
| --- | --- | --- | --- | --- |
| 1 | **Per Applicant**: prefills per Applicant per Manila day. A re-upload of the same file reuses the earlier result (24 hours) and takes no slot. | `AI_DAILY_LIMIT_RESUME_PREFILL` | 3 | `hrms_ai_reserve_subject` (atomic), and the cache in `lib/ai/resume-prefill/cache.ts` |
| 2 | **Shared company budget with a sub-cap**: every AI feature draws from one daily counter; prefill also has its own share so Applicants can never use up what Staff features need. | `AI_DAILY_BUDGET` (200 in production, unset means no cap) and `AI_DAILY_BUDGET_RESUME_PREFILL` | unset / 50 | `hrms_ai_reserve_subject` |
| 3 | **Per-call cap**: the résumé text is cut to a maximum size and the reply is limited to a maximum number of tokens. | none (constants `DEFAULT_MAX_CHARS` = 12,000 and `MAX_REPLY_TOKENS` = 2,000 in `lib/ai/resume-prefill/`) | 12,000 / 2,000 | `lib/ai/resume-prefill/service.ts` |
| 4 | **Alert and off switch**: HR sees a notice in Needs attention at 80% of the daily budget and again at 100%; at 100% every AI feature is refused for the rest of the Manila day and Applicants fall back to filling the form by hand. A switch stops prefill at once. | `AI_RESUME_PREFILL_ENABLED` | on | `runAi` checks the switch before any slot is taken; the notice is read when the Dashboard opens |
| 5 | **Provider-side monthly spend limit**: set by the **owner** in the AI provider's billing dashboard. | the provider's billing dashboard | the owner's choice | **Not enforced by this system.** HRMS never sees the provider's bill, so this is the only layer that caps a whole month. Check it is set. |

## Turning prefill off and on

- **Off at once:** set `AI_RESUME_PREFILL_ENABLED` to `off` (`false`, `0` or `no` also work) on the HRMS Container App and restart it.
  With it off no slot is reserved and no provider call is made. The request is logged as refused and counts for nothing; Careers shows
  one plain line ("Suggestions aren't available right now…") and the Applicant fills the form by hand.
- **On again:** set it to `on` or remove the variable (it defaults to on) and restart.
- The other features have their own switches (`AI_JOB_DRAFTER_ENABLED`, `AI_SUGGESTIONS_ENABLED`); they are not touched.

## When Needs attention shows the budget notice

- **"AI budget nearly used" (80%)**: the day's counted AI calls reached 80% of `AI_DAILY_BUDGET`. Nothing is stopped yet. Look at the usage
  log (`hrms_ai_usage`, grouped by `feature` and `usage_day`) to see what is using it. If it is Applicants, lower
  `AI_DAILY_BUDGET_RESUME_PREFILL` or switch prefill off. A restart applies the change.
- **"AI budget used up" (100%)**: every AI feature is refused until the next Manila day (12:00 am Manila time), so Staff see their plain
  "busy" message and Applicants fill the form by hand. It resumes by itself the next Manila day; raise `AI_DAILY_BUDGET` only if the
  owner agrees to the spend.
- The figure is read when the Dashboard opens; nothing polls. With no `AI_DAILY_BUDGET` set there is no notice and no company cap.
- The notice is shown to Staff who may open Applications.

## What is and is not recorded

The usage log holds counts, tokens, the outcome and an error code (and a Reference ID on a failure), and for an Applicant only their
id: never a name, an email, the résumé text or the reply. The cache holds validated suggestions only and is deleted after 24 hours.
