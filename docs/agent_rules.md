# Agent Rules: Aeorbound

Copied from the standing rules in `gemini_prompts_10_tasks.md`.

Claude makes the technical decisions and reviews every report. The developer applies SQL and merges. Read `portfolio_project_brief.md`, `stage_2_1_to_2_4_spec.md` (once added), and `docs/agent_rules.md` before starting any stage.

## 1. Branch and commits
Switch to `main`, pull, and prove the base: the top of `git log` must be the previous stage's merge. Create one branch for the stage (`stage-2-X-slug`). Make one commit per task, message `feat(2.X.Y): summary`. Open one real pull request at the end (not a compare link) and leave it open. Never merge.

## 2. Scope
Do only this stage's tasks. No unrelated refactors. If the repository differs from the spec in a small way, take the safest reading and list it under Deviations in the report. If a difference touches security, privacy or data loss, stop and ask.

## 3. SQL checkpoint
Write all SQL for the stage first: migration, rollback and a transactional test for each file (`begin; ... rollback;` with synthetic users on `@example.invalid`). Rules: additive and idempotent, explicit grants object by object, `SECURITY DEFINER` functions with `set search_path = public, pg_temp`, blind reveals and time locks enforced in SQL, new tables in Realtime only if every row is visible to both partners. Commit.

Then build concatenated apply scripts with `node scripts/build-apply.mjs` (created in Stage 2.0): `supabase/apply/<stage>_apply.sql` and `supabase/apply/<stage>_test.sql`, each file in its own transaction. CI checks they are up to date. Print the SHA-256 of both.

Then STOP. Tell the developer exactly how to apply both scripts to the SCRATCH project `xivlscsidokiywezsdyw` (check the project ref in the address bar first, apply, run the test script, paste any error). Wait for `"scratch applied"`. Then regenerate types against scratch (`npm run types:generate -- --project xivlscsidokiywezsdyw`) and continue with the app code.

Agents never run SQL on live. At the end the report gives the live steps: confirm the ref `orcmsdagndwzsyiggkrf`, take a `pg_dump` backup outside the repo, check the clean working tree and the file hashes with `Get-FileHash`, apply, run the test script, regenerate types against live.

## 4. Hard rules
- No em dash character (`U+2014`) anywhere: code, comments, commit messages, PR text, docs.
- Voice and wording follow the brief and `docs/wording_decisions.md` (plain, warm, adult, gender-neutral, no emoji, no exclamation marks, none of the banned words).
- No hard-coded colours.
- No `any`, no `ts-ignore`, no blanket casts.
- No real couple data anywhere.
- Never print or commit keys, tokens, `.env` files or backups. Never ask the developer to paste a secret into chat.
- No new runtime dependency unless the stage prompt pre-approves it.
- Dates come from the couple timezone.
- Features never import each other (shared UI goes in `src/ui`).

## 5. Quality
After each task run lint, typecheck and test. At the end also run build. Everything must pass. Every new screen has loading, empty and error states, works at 360 px, has visible focus rings, 44 px touch targets and 16 px inputs.

## 6. Honesty
Report real command output. Never claim a manual check you could not have done (for example using the app with two accounts or on a phone). Never invent or estimate a metric: every number comes from a script you ran, and the report shows losses as well as wins. If you cannot source a number, stop and ask.

## 7. Stop and ask when
- A table or function could expose hidden data.
- A step needs a runtime dependency that is not pre-approved.
- There is a data loss risk.
- A licence is unclear or incompatible.
- A source for a prior or fact cannot be found.

## 8. Running out of room
If you may run out of room, stop at a clean commit. Write `docs/stage-<n>-log.md` (task status, what is next, open issues), commit and push it, and tell the developer to send `"continue stage <n>"`. On resume: read the log, verify the branch and last commit, continue.

## 9. Final report (one per stage)
a) Task-by-task summary with the commit for each.
b) Real output of lint, typecheck, test, build, with test counts.
c) SQL: files, hashes, scratch result, live steps.
d) Model or evaluation tables where the stage has them, including losses.
e) Deviations from the spec.
f) What could break.
g) Actions for the developer (anything only a person can do).
h) Manual check list for both accounts, screen by screen.
i) Open questions.
