# Build Spec: Stages 2.1 to 2.4

*Written December 20, 2026 | Companion to `portfolio_project_brief.md` | Claude decides, Gemini codes, the developer runs live SQL and merges*

Where this spec and the brief differ, this spec is newer and wins for these stages. The brief has been updated to match.

---

## 0. How to use this spec

**Prerequisite:** Stage 2.0 is fully merged (2.0.5 Parts A to E and 2.0.6). Do not start 2.1 before that.

**Order:** 2.1, then 2.2, then 2.3, then 2.4. Inside a stage, do the tasks in order.

**How it runs:** Gemini runs a whole stage in one go, using the stage prompts in `gemini_prompts_10_tasks.md`. One branch per stage, one commit per task, one pull request per stage, one report per stage. The 25 tasks below are the commits.

| Stage | Tasks | Est. lines |
| :--- | :--- | ---: |
| 2.1 Data platform and simulator | 2.1.1 to 2.1.5 | 3,500 |
| 2.2 Together and Horizons | 2.2.0 to 2.2.5 | 5,500 |
| 2.3 Story, Patterns and Repair | 2.3.1 to 2.3.6 | 8,000 |
| 2.4 Insights | 2.4.0 to 2.4.7 | 6,000 |

---

## 1. Task protocol (every task)

*In a stage run, steps 1, 7 and 8 happen once per stage and steps 2 to 6, 9 and 10 happen per task (one commit each). Step 5 is replaced by the SQL checkpoint in the standing rules of `gemini_prompts_10_tasks.md`: write all the stage's SQL first, then stop for the developer to apply it to scratch.*

1. **Base check.** Switch to `main`, pull, and confirm the top of `git log` is the previous task's merge. Branch name: `stage-<task>-<short-slug>`, for example `stage-2-1-1-events`.
2. **Inspect first.** Read the existing files and, for SQL tasks, `supabase/royal.sql` and the generated types. If the spec assumes something that is not true (a missing column, a different name), stop and report.
3. **Build the task**, nothing beyond it. No unrelated refactors.
4. **SQL tasks ship three files:** the idempotent migration (`supabase/v2_<stage>_<name>.sql`), a rollback file, and a transactional test file (`begin; ... rollback;` with synthetic users on `@example.invalid`). Rules from the brief apply: additive only, explicit grants object by object, `SECURITY DEFINER` functions with `set search_path = public, pg_temp`, blind reveal and time locks enforced in SQL.
5. **Prove SQL on scratch** (`xivlscsidokiywezsdyw`): migration twice, test, rollback, migration again, test again. Show the outputs. **Gemini never runs SQL on live.** Give the developer exact steps for live: confirm the project ref in the address bar (`orcmsdagndwzsyiggkrf`), take a backup, run the files copied from `main`, stop at the first error.
6. **Regenerate types** (`npm run types:generate`) after any schema change, and commit `src/types/database.ts`.
7. **Run the four commands:** lint, typecheck, test, build. All must pass. Open the real pull request (not a compare link) and leave it open.
8. **Report back** with: files changed and why, the real output of the four commands, what could break, and a manual check list for both accounts. Never claim a manual check you could not have done.
9. **User-facing content review.** Any new card, question, label or message is listed in the pull request description for the developer to approve before merge. All copy follows the voice rules in the brief (plain, warm, adult, no emoji, no exclamation marks, no em dashes, gender-neutral).
10. **Teach-back.** Tasks marked "teach-back" end with a one-page plain-language walkthrough in `docs/design-notes/`, with an empty "In my own words" section for the developer.

---

## 2. Rules for every task in this spec

1. **Events never expose more than their source.** An event row is never visible to more people than the data it describes. Never put free text in an event. Never log anything hidden by a blind reveal or lock: unrevealed answers, Accord votes, Attunement answers, locked letter text, Private Drawer items, reflections, Repair entries.
2. **Realtime only where safe.** Add a table to the Realtime publication only if every row it holds is visible to both partners. Never for `reflections`, `repair_*`, `accord_votes` or `attunement_answers`.
3. **Consent.** Every model has a per-person switch that is off by default (`model_consent`). A model reads only the data of people who switched it on. Pair-level models need both partners.
4. **Inference stays on the device.** No server-side model calls, no third-party AI APIs, no Edge Functions for inference.
5. **No unsourced numbers.** A prior or threshold from the literature needs the source (paper, year, table) in the model card. A design choice is labelled as a design choice. If a source cannot be found, stop and ask. Never invent or estimate a metric.
6. **No new runtime dependencies** without asking. Python dependencies are pinned in `ml/`.
7. **Shared UI** lives in `src/ui/` (any feature may import it). Features still never import from each other, except `src/features/couple/`. Update the lint rule when folders change.
8. **Synthetic data only** in fixtures, tests, notebooks and screenshots. Never real couple data.
9. **Dates** always come from the couple timezone. Money is stored as integer minor units.
10. **Every screen** has loading, empty and error states, works at 360 px wide, has focus rings, and uses 44 px touch targets.

---

# STAGE 2.1: Data platform and simulator (about 3,500 lines)

## 2.1.1 Event log and model consent (about 800 lines)

Files: `supabase/v2_1_events.sql`, rollback, `supabase/tests/v2_1_events_test.sql`, `src/features/events/`.

**Table `public.events`:** `id uuid pk`, `couple_id`, `actor_id`, `event_type text`, `schema_version smallint`, `occurred_at timestamptz`, `local_date date` (computed server-side in the couple timezone), `visibility text` (`couple` or `owner`), `payload jsonb`, `client_event_id uuid`, `created_at`. Unique on `(couple_id, client_event_id)`.

**Access:** no client insert, update or delete grants (append-only). Select by RLS: own events, or `visibility = 'couple'` events of the same couple.

**Table `public.event_types`:** registry seeded by the migration (type, version, visibility, allowed payload keys). Clients can select it.

**RPC `record_event(p_type, p_version, p_payload, p_client_event_id, p_occurred_at default now())`:** `SECURITY DEFINER`. Takes couple and actor from the session. Rejects unknown types, unknown keys, string values over 64 characters, payloads over 2 KB, and times more than 5 minutes in the future or older than 30 days. Idempotent: a repeated `client_event_id` returns the existing id.

**Event types, version 1:**

| Type | Payload | Visibility |
| :--- | :--- | :--- |
| `pulse_logged` | mood, energy, social_battery (1 to 10) | couple |
| `signal_sent` | preset_id | couple |
| `daily_question_shown` | prompt_id | couple |
| `daily_question_answered` | prompt_id, hours_to_answer | couple |
| `cycle_event_logged` | kind, event_date | mirror the source table's visibility (inspect and report) |
| `symptom_logged` | tag_ids (up to 10) | mirror the source table |
| `recommendation_shown` | surface, item_id, policy | couple |
| `recommendation_chosen` | surface, item_id | couple |
| `choice_made` | surface (`compass` or `accord`), offered_ids (up to 12), chosen_id | couple |
| `card_drawn` | card_id, deck | couple |
| `attunement_guessed` | question_id, correct | couple |
| `letter_locked` | unlock_date | couple |
| `letter_opened` | none | couple |

`pulse_logged` needs the 1 to 10 scale (Part D) to be merged.

**Table `model_consent`:** `(user_id, model_key)` primary key, `enabled boolean default false`, `updated_at`. Owner-only RLS. Allowed keys: `cycle_forecast`, `card_picker`, `preference_ranking`, `attunement_schedule`, `pattern_findings`, `change_detection`. RPC `set_model_consent(p_key, p_enabled)` and function `has_model_consent(p_user, p_key)`.

**Backfill:** one idempotent block creates events from existing `checkins`, `cycle_events`, `symptom_logs` and answered flags, with deterministic `client_event_id` values (derived from the source table name and row id), so re-running adds nothing.

**TypeScript:** `types.ts` (one union type per event type), `validate.ts` (hand-written, no new library), `recordEvent.ts` (fire and forget, never throws into the UI, retries once), and one-line calls added to the existing screens.

**Tests:** SQL: cross-couple isolation, append-only (client insert and update both fail), idempotency, every rejection rule, consent default off and owner-only, backfill runs twice with the same count. Vitest: validators and `recordEvent`.

## 2.1.2 Validation and data quality (about 500 lines)

* SQL function `data_quality_report(p_days int default 30)`: returns jsonb with counts per event type, active days per partner, share of days with a pulse, longest gap, last event time. Couple-scoped.
* Shared thresholds in one file, `shared/thresholds.json`, read by both Python and TypeScript (minimum pulse days, minimum cycles, and so on). Start with the values named in the 2.4 tasks, and update them from measured results.
* TypeScript: `src/features/insights/DataQuality.tsx`, a plain card inside a first version of the Insights screen (reached from the Us tab).
* Python: `ml/validate.py` checks any event JSON against the same registry.
* Tests for each check, including empty and one-day data.

## 2.1.3 Feature pipeline (about 700 lines)

* `ml/pipeline/`: `load.py` reads the event export, `features.py` builds plain pandas tables: `daily_pulse` (person, date, mood, energy, battery, cycle_day), `cycles` (person, start, length), `question_log`, `choices`.
* TypeScript twins in `src/features/insights/features.ts`, using `src/lib/cycle.ts` for cycle day.
* **Parity:** Python writes `shared/parity/features_golden.json`. A Vitest test loads it and requires identical output.
* Extend the 2.0.6 JSON export to include the person's own events. Document the export format version. Repair data is never in the shared export.

## 2.1.4 Synthetic couple simulator (about 1,100 lines)

Package `ml/simulator/`, run as `python -m ml.simulator --seed 1 --couples 50 --days 365 --out ml/data/sim/`.

* **Deterministic:** the same seed gives byte-identical output (tested by hash).
* **Output:** events in the exact registry format (validated by `ml/validate.py`) plus `truth.json` with the ground truth.
* **Ground truth per person:** cycle length mean, spread and tail weight; change points in habits; effect sizes linking mood and energy to cycle day; preference utilities for Compass and Accord items; per-question forgetting half-lives; per-card response preferences.
* **Messiness:** missed logs both at random and more likely on low-mood days; irregular spacing; sparse logging periods.
* **Presets:** `regular`, `high_variance`, `sparse_logging`, `habit_change`, `null_effects` (all true effects are zero), and `prior_mismatch` (truth drawn away from the model priors). Use these neutral names. Never name a medical condition in code or UI.
* **Demo mode:** the simulator generates fixture couples that are committed as small static JSON files in `ml/fixtures/`. Demo mode (Stage 2.9) loads those. No simulator runs in the browser.
* **Tests:** same-seed identity, cycle length distribution matches the config (Kolmogorov-Smirnov test), missing-log rates within tolerance, `null_effects` has no planted effect.

## 2.1.5 Python tooling and CI (about 400 lines)

* `ml/` with pinned `requirements.txt`, `ruff`, `pytest`, and `ml/README.md`.
* A GitHub Actions job `python` (Python 3.12) running ruff and pytest, alongside the existing Node job. Cache dependencies.
* `.gitignore` for `ml/data/`. Never real data in `ml/`, notebooks or Colab.
* NumPyro (JAX, CPU) is installed for Stage 2.4. If it will not install on native Windows, tell the developer and use WSL or Colab for the reference fit, committing only the exported JSON.

---

# STAGE 2.2: Together and Horizons (about 5,500 lines)

## 2.2.0 Navigation and structure (about 300 lines)

* Tabs become: **Home, Story, Together, Care, Us.** No sixth tab.
* `git mv src/features/letters src/features/story` (the letters screen moves to `story/letters/`) and `git mv src/features/play src/features/together`. Sub-screens use internal state, not a router. Only `src/App.tsx` wires tabs.
* Create `src/ui/` for shared components (cards, buttons, tabs, empty states). Update the lint rule: features may import `src/ui`.
* Together will hold Cards, Accord, Attunement, Reasons, Promises, Compass and Horizons. Story will hold Letters, Timeline, Reflections, Agreements and Repair.
* No behaviour change in this task.

## 2.2.1 Conversation cards (about 1,300 lines)

* `src/data/cards.ts`: at least 150 cards in three decks, at least 50 each. **Depth** (reflective), **Comfort** (gentle, low effort), **Play** (light, humorous). Fields: stable `id` (for example `d001`), `deck`, `text`, `intensity` (1 to 3), `tags` (from a fixed tag list).
* Gemini drafts in batches of 25 in the pull request description. The developer approves each batch. Nothing romantic-cliche, nothing medical, no gender words.
* UI in Together: choose a deck, draw a card, "Talk about this" or "Another". No card repeats within 60 days (read from `card_drawn` events). History list with dates.
* Log `card_drawn` and `recommendation_shown`/`recommendation_chosen` with `policy: 'random'` for now.
* Tests: unique ids, counts, forbidden words, no em dash, no-repeat logic.

## 2.2.2 Accord (about 1,100 lines)

SQL `supabase/v2_2_accord.sql`:

* `accord_sessions(id, couple_id, kind ('movie','cafe','date'), title, status ('open','closed'), created_by, created_at)`
* `accord_items(id, session_id, label 1 to 80 characters, normalized_label, added_by, created_at)`, unique on `(session_id, normalized_label)`
* `accord_votes(item_id, voter_id, vote ('yes','no'), voted_at)`, primary key `(item_id, voter_id)`
* RLS: sessions and items are visible to the couple. **Votes: each person can select only their own rows.** A vote can be changed until the session closes.
* RPC `accord_results(p_session)` (`SECURITY DEFINER`): per item returns `my_vote`, `partner_voted` and `matched`. `matched` is true only when both said yes. A partner's "no" is never revealed and never distinguished from "not voted".
* Closing a session lets the couple pick the final item among the matches and logs `choice_made` with `surface: 'accord'`.

UI: one item at a time with Yes and No buttons (no swiping), a Matches list, a sessions list, and typed items. No external movie or cafe catalogue (free, text only).

Tests (SQL): cross-couple isolation, a voter cannot read partner votes, a match needs both yes, no voting after close. Vitest for UI logic.

## 2.2.3 Attunement (about 1,100 lines)

SQL `supabase/v2_2_attunement.sql`:

* `attunement_answers(id, couple_id, subject_id, question_id text, answer_option smallint, answered_at)`, unique on `(subject_id, question_id)`. Only the subject can select or write.
* `attunement_guesses(id, couple_id, guesser_id, subject_id, question_id, round int, guess_option smallint, correct boolean, guessed_at)`, unique on `(guesser_id, subject_id, question_id, round)`. Both partners can read guesses. Inserts only through the RPC.
* RPC `submit_attunement_guess(p_subject, p_question, p_guess)` (`SECURITY DEFINER`): checks same couple and not self, checks the subject has answered, computes `correct`, stores the guess, returns `{correct, answer_option}`.

Content: `src/data/attunement.ts` with 60 multiple-choice questions (4 options) in categories such as Likes, Habits, Comfort and Values. Same drafting and approval process as cards.

Flow: each person answers about themselves, the other guesses, the correct answer shows after the guess. Score view with a plain percentage per category and gentle wording ("learned something new", never "wrong"). Log `attunement_guessed`.

**Scheduling baseline:** a fixed-interval scheduler (1, 3, 7, 14, 30 days between repeats), named `fixed_v1`, in its own module. Stage 2.4 compares against it.

## 2.2.4 Horizons: Bucket List and Dream Savings (about 1,000 lines)

SQL `supabase/v2_2_horizons.sql`:

* `bucket_items(id uuid, couple_id, title 1 to 120, notes up to 500, status ('open','done'), done_at, position double precision, created_by, created_at, updated_at, deleted_at)`
* `dream_funds(id uuid, couple_id, title, target_minor bigint > 0, currency text default 'BDT', due_on date null, status, created_by, created_at, updated_at, deleted_at)`
* `dream_contributions(id uuid, fund_id, couple_id, amount_minor bigint not zero, contributed_by, contributed_on date, note up to 140, created_at, deleted_at)`
* Ids are created on the client (needed for the CRDT in 2.6). Soft delete through `deleted_at`, no hard delete grants. Trigger keeps `updated_at` current. All rows are visible to both partners, so these tables go in the Realtime publication.

UI (Together, Horizons): bucket list with add, up and down reorder buttons (no drag), mark done. Funds with progress bar, contributions list, and an estimated finish date from the average monthly contribution, clearly labelled as an estimate. Money entered as decimals, converted to minor units with currency-aware digits, shown with `Intl.NumberFormat`.

Tests: money parse and format round trips, progress math, SQL isolation and soft delete.

## 2.2.5 Promises and Compass history (about 700 lines)

* Inspect `coupons` and `wheel_options`. If `coupons` lacks redeemed date and redeemer columns, add them in `supabase/v2_2_history.sql` as nullable columns. Otherwise no SQL.
* Promises: Active and Redeemed tabs, with dates.
* Compass: log `choice_made` (`surface: 'compass'`, `offered_ids` = all active options, `chosen_id`) on every pick, and show a history list read from those events.
* Tests for the logging and the history views.

---

# STAGE 2.3: Story, Patterns and Repair (about 8,000 lines)

## 2.3.1 Timeline and On This Day (about 1,100 lines)

SQL `supabase/v2_3_timeline.sql`:

* `timeline_entries(id uuid, couple_id, entry_date, title up to 120, body up to 2000, created_by, created_at, updated_at, deleted_at)`, visible to the couple.
* `timeline_feed(p_from, p_to)` (`SECURITY INVOKER`, relying on RLS): unions `timeline_entries`, `milestones`, letters **only after their unlock date** (sender and date, never text), done bucket items, redeemed promises and reached funds. Returns `(kind, date, title, ref_id)`.
* `on_this_day(p_date)`: same-calendar-day items from earlier years, in the couple timezone.

UI (Story, Timeline): grouped by year and month, filter by kind, add an entry. A quiet "On this day" card on Home that appears only when it has something.

Tests (SQL): locked letters, Private Drawer items and unrevealed answers never appear. Timezone boundary for On This Day. Vitest for grouping.

## 2.3.2 Weekly Reflections and Goodnight Rituals (about 1,300 lines)

SQL `supabase/v2_3_rituals.sql`:

* `weekly_reflections(id, couple_id, user_id, week_start (Monday, couple timezone), went_well up to 600, was_hard up to 600, intention up to 300, submitted_at)`, unique on `(user_id, week_start)`. **Reveal together:** each person sees only their own until both have submitted, after which both are visible and locked. Use a `SECURITY DEFINER` function for the partner's fields.
* `goodnight_notes(id, couple_id, user_id, night_date, note up to 140 null, created_at)`, unique on `(user_id, night_date)`. Visible to both at once, so it can use Realtime.
* `user_settings(user_id, hide_streaks boolean default false)` (reuse if it already exists).
* `goodnight_streak(p_couple)`: counts consecutive nights where both posted and returns current and best.

UI: a weekly reflection form in Story, a quiet evening Goodnight card on Home (after 20:00 in the couple timezone). **Streaks are gentle:** show the current run and the best run, never a "you lost your streak" message, and a switch to hide them entirely.

Tests (SQL): blind reveal, lock after both submit, streak across midnight and across a timezone change.

## 2.3.3 Calendar and charts (about 1,700 lines)

* `src/ui/calendar/MonthGrid.tsx`: an accessible month grid (`role="grid"`, arrow-key navigation, full text labels per cell).
* `src/ui/charts/`: custom SVG line, scatter, bar and small-multiple components, a tested `niceTicks` helper, and a "show as table" toggle on every chart. No chart library.
* Care, Calendar: month view with period days, the estimated window shown as a range and labelled "estimate", mood and energy intensity (1 to 10), symptom markers and special days. Information is never carried by colour alone. In Irregular-Cycle Mode no estimated window is drawn.
* Care, Charts: (a) mood and energy by cycle day (median and spread, needs at least 2 cycles), (b) symptom frequency per week, (c) pulse trend over 30 and 90 days. Each has a "not enough data yet" state driven by `shared/thresholds.json`.
* Pure analysis functions in `src/features/care/analysis.ts` with tests (cycle-day binning, thresholds).
* After 2.4.1, the calendar uses the forecast range when the person has switched `cycle_forecast` on. Until then it uses the existing rolling-average estimate.

## 2.3.4 Repair (about 2,000 lines)

SQL `supabase/v2_3_repair.sql`:

* `repair_threads(id, couple_id, started_by, status ('cooling_off','writing','revealed','agreed','closed','abandoned'), cooling_until timestamptz, agreed_step up to 300, revisit_on date, outcome ('worked','partly','not_yet') null, created_at, updated_at)`
* `repair_entries(id, thread_id, author_id, what_happened up to 1500, what_needed up to 1000, submitted_at)`, unique on `(thread_id, author_id)`
* `repair_confirmations(thread_id, user_id, confirmed_at)`
* **Rules enforced in SQL:** one open thread per couple. Entries can be written only after `cooling_until`. Each author can read only their own entry until both have submitted, then both read both. A next step can be proposed only after the reveal and becomes agreed when both confirm. `revisit_on` must be 1 to 30 days after agreement. Either person can end the thread at any time, with no explanation.
* **Never** in events, shared exports, search indexes or any model. Not in the Realtime publication. Add a test that the event registry has no Repair type, and a lint test that nothing outside the Repair feature imports it.

UI (Story, Repair): calm and unhurried. Cooling-off choices of 1 hour, 6 hours or 24 hours (set by whoever starts it, with the other person seeing the countdown). Two writing screens with character counters. A waiting state that says only "Waiting for {partner}". A side-by-side reveal. Propose and confirm one step. A quiet revisit card on Home on the revisit date. A short outcome screen. Include one line: "This is not therapy. If you feel unsafe, contact local emergency services or someone you trust." No phone numbers until the developer decides which to include. No streaks, no points, no nagging.

Tests: SQL for every state transition and every RLS rule, a state machine test in TypeScript.

## 2.3.5 Monthly Review and Agreements (about 1,200 lines)

SQL `supabase/v2_3_reviews.sql`:

* `monthly_reviews(id, couple_id, user_id, month (first day), went_well, was_hard, intention, submitted_at)`, unique on `(user_id, month)`. Same reveal-together rule as reflections.
* `agreements(id, couple_id, title up to 120, body up to 800, agreed_on, review_on, status ('active','reviewed','retired'), supersedes_id null, created_by, created_at, updated_at)` and `agreement_confirmations(agreement_id, user_id, confirmed_at)`. An agreement is active only after both confirm.

UI: the monthly review is available from the last 3 days of the month to day 7 of the next, as a quiet card. Agreements list with a "due for review" marker. A review lets the couple keep, change (creating a new version) or retire an agreement.

Tests: SQL reveal and confirmation rules, review window dates in the couple timezone.

## 2.3.6 Story hardening and stage gate (about 700 lines)

* `supabase/tests/v2_3_isolation_test.sql`: a cross-couple attack test over every new table (select, insert, update, delete), and a check that no blind table is in the Realtime publication.
* Audit every new screen for loading, empty and error states, small-screen layout and focus order.
* Stage gate: the Definition of Done in the brief, plus the developer's live check with both accounts. Claude reviews before 2.4 starts.

---

# STAGE 2.4: Insights (about 6,000 lines)

Two users produce very little data. The work is to say something useful and honest anyway. **Every model ships with:** a Python reference in `ml/models/<name>/`, a TypeScript implementation in `src/features/insights/models/`, parity tests, an evaluation against baselines on the simulator, a model card in `docs/model-cards/<name>.md`, a consent switch, a "not enough data yet" state and a teach-back note.

**Parity rule:** Python writes golden cases to `shared/parity/<model>.json`. Vitest loads them and requires the TypeScript output to match within a tolerance. **Measure the real tolerance and record it; do not assume one.**

**Honesty rule:** the report is generated by a script, never hand-edited. It states win, tie or loss against every baseline. A model that loses somewhere says so in its model card.

## 2.4.0 Insights foundation (about 600 lines)

* `ml/common/`: metrics (MAE, interval coverage, CRPS from samples, cumulative regret, accuracy), a generic rolling-origin backtest harness, seeded random numbers, and a results writer.
* **One small seeded random generator (for example PCG32) implemented identically in Python and TypeScript**, so shuffles and resamples match exactly.
* `src/features/insights/`: the Insights screen with an `InsightCard` component (plain statement, uncertainty range, "not enough data yet", a "How this works" panel, the consent switch wired to `set_model_consent`, link to the model card). A `useInsightData` hook that loads events with RLS. A Web Worker with a simple message protocol, falling back to the main thread for small jobs.

## 2.4.1 Cycle forecast (about 1,200 lines), teach-back

* **Model:** each person's cycle length follows a heavy-tailed Student-t distribution (this covers skipped logs). Person-level mean and spread have population-level priors.
* **Priors come from published population statistics, with sources in the model card. They are not fitted on simulator output.** The `prior_mismatch` preset tests what happens when the truth differs.
* **Python reference:** NumPyro hierarchical model, plus a grid-posterior version.
* **In the browser (TypeScript):** a grid posterior over mean and log-spread, with the priors loaded from an exported JSON file. Output: median, an 80% interval and a next-start date range.
* **Baselines:** last cycle, mean of the last 3, median of the last 5, population mean. For a fair coverage comparison each baseline gets an interval of its point forecast plus or minus its own past error quantile (at least 3 past errors, otherwise the population spread).
* **Evaluation:** rolling-origin backtest on every preset, reported by number of cycles observed. Metrics: MAE in days, 80% interval coverage, mean interval width, CRPS.
* **Threshold:** the smallest number of observed cycles where backtest coverage is acceptable becomes the "enough data" rule, measured and recorded. Use 3 until measured.
* **Parity:** TypeScript grid against the Python grid (tight), and against NumPyro on shared cases (looser, measured).
* **UI:** "Next period expected between X and Y (80% range)", "Based on N cycles", and the line "This is an estimate. It is not contraception, fertility advice or a diagnosis." Consent key `cycle_forecast`, owner only.

## 2.4.2 Question and card picker (about 900 lines), teach-back

* **Model:** Bayesian logistic regression with a Gaussian prior, fitted by Laplace approximation in TypeScript (a few Newton steps), with **Thompson sampling** from the approximate posterior.
* **Features:** deck, intensity, tag, weekend, "low energy" (either partner's latest energy at 4 or below on the 1 to 10 scale), and days since the item was last shown.
* **Reward:** for questions, both partners answered within 24 hours. For cards, "Talk about this" counts as 1 and "Another" as 0.
* **Policy:** random until 20 observations, then the bandit. Always log the policy in `recommendation_shown`. A person can always draw a random card. The "Why this card?" text names at most two features in plain words, and only when their effect is clear.
* **Baselines:** random and round-robin.
* **Evaluation:** simulated couples with known preferences, horizons of 30, 90 and 180 days, about 200 couples and 10 seeds. Metrics: cumulative regret and answer rate, with intervals over couples. Include the `prior_mismatch` case.
* **Parity:** posterior weights within a measured tolerance. Sampling checked by mean and covariance over many draws.
* Consent key `card_picker`, both partners.

## 2.4.3 Date and movie ranking (about 800 lines), teach-back

* **Model:** Bradley-Terry with a Gaussian prior on log-strengths, fitted by MAP. A multi-way choice counts as the chosen item beating each other offered item. Data: `choice_made` events from Compass and from closed Accord sessions.
* **Output:** an ordered list with an uncertainty measure. Show "clear lead" only when the probability of the ordering is above 0.8, otherwise "too close to call".
* **Baselines:** most-picked, and random.
* **Evaluation:** held-out choice accuracy by cross-validation over choices, plus rank correlation with the true utilities, as a learning curve over the number of observed choices.
* Consent key `preference_ranking`, both partners.

## 2.4.4 Attunement scheduling (about 800 lines), teach-back

* **Model:** recall probability falls as `2^(-elapsed/h)`, with a half-life `h` per item. A grid posterior over `h` is updated by each guess outcome. The next repeat is due when predicted recall reaches the target retention (default 0.8, adjustable, longest interval 180 days).
* **The prior on `h` is a design choice, labelled as one.** Run a sensitivity check with other priors and report it.
* **Baselines:** the `fixed_v1` scheduler from 2.2.3, and a weekly-for-everything scheduler.
* **Evaluation:** the simulator's known half-lives, with guessing noise (a slip rate, and a 1 in 4 chance of a lucky guess). Metrics: recall on due items, reviews per item over 90 days, and recall per review.
* Consent key `attunement_schedule`, the person who guesses.

## 2.4.5 Pattern findings (about 900 lines), teach-back

* **A fixed list of at most 8 hypotheses**, written down before any code runs, in `shared/hypotheses.json`. Gemini proposes the list and **stops for Claude's approval before coding.**
* **Method:** permutation tests that respect time order (circular-shift or 7-day block resampling, not plain shuffles), bootstrap confidence intervals (2,000 resamples) on a standardised effect size, and Benjamini-Hochberg control at q = 0.10 across the hypotheses that have enough data.
* **Output states:** "clear pattern", "possible, not conclusive", "no pattern found", "not enough data". Wording never claims a cause ("tends to go along with").
* **Baseline:** no claim.
* **Evaluation:** false-positive rate on the `null_effects` preset, and power on planted effects of d = 0.3, 0.5 and 0.8 at 30, 60, 120 and 240 days of data. Parity is exact because both languages use the same seeded generator.
* Runs in the Web Worker. Consent key `pattern_findings`: a person's own series need that person's consent, and anything comparing both partners needs both.

## 2.4.6 Change detection (about 600 lines), teach-back

* **Model:** Bayesian online change-point detection with a Normal-Inverse-Gamma model (Student-t predictions) and a constant hazard rate, run on daily mood and energy.
* **Tuning:** hazard rate and alert thresholds are chosen on a separate set of validation seeds and **reported on different test seeds.**
* **Baseline:** a fixed rule (mean of the last 7 days against the prior 28 days, more than 1.5 standard deviations apart).
* **Evaluation:** detection delay after a known change, false alarms per 100 days, and missed changes, across presets including `sparse_logging`.
* **Wording:** neutral and descriptive only, for example "Your energy has averaged about 2 points lower over the last two weeks than before." No diagnosis, no mental-health labels, no advice. The developer decides later whether to add a wellbeing line.
* Consent key `change_detection`, the person's own series.

## 2.4.7 Evaluation report and stage gate (about 200 lines)

* `ml/reports/build_report.py` generates `docs/evaluation.md` and the README results table: for each model, the metric, the model, every baseline, number of couples and seeds, and a computed result (won, tied or lost). A "where it lost" section is mandatory.
* `docs/model-cards/` holds one card per model: intended use, data, method, priors with sources, metrics, limits, failure cases and consent.
* CI runs the parity tests and a small evaluation smoke run (5 couples). Regression gates with thresholds come in Stage 2.9.
* Each model's `docs/design-notes/stage-2.4-<model>.md` exists with Gemini's plain explanation and an empty "In my own words" section for the developer.
* Stage gate: Definition of Done, live check by the developer, and a short quiz by Claude on each model before the stage is closed.
