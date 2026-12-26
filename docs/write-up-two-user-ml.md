# Doing machine learning with two users' worth of data

*(Draft for the developer to rewrite in his own voice before publishing.)*

Most machine learning tutorials assume a warehouse of millions of rows, a GPU cluster, and a product metric you can A/B test across ten thousand strangers. Aeorbound starts from the opposite constraint: two people, one phone each, zero third-party AI APIs, zero server-side model inference, and a privacy boundary where even the database operator should not read private entries.

With two users, you do not have big data. You have small, correlated, non-stationary time series, irregular logging gaps, strong social desirability effects, and a very low tolerance for false certainty. Every design choice in Stages 2.4 and 2.5 came out of accepting that constraint instead of pretending a bigger model would fix it.

## 1. The core problem: variance dominates signal

Suppose two partners log daily mood, energy, and social battery on a 1 to 10 scale. After two months, each person has roughly 60 rows, minus missed weekends and busy weeks. If you fit a deep neural network or an unregularized gradient-boosted tree on 60 autocorrelated points, it will happily memorize calendar noise and report confident nonsense.

Three statistical facts shape everything else:

1. **Autocorrelation breaks naive permutation tests.** Consecutive days are not independent coin flips. If you shuffle daily mood values uniformly at random, you destroy multi-day streaks and produce artificially tiny p-values. That is why pattern findings use 7-day block permutations for ordinary time-series checks and circular shifts for periodic effects like weekends (Sat/Sun vs Mon-Fri) and cycle phases.
2. **Multiple comparisons inflate false alarms.** Checking 8 hypotheses at alpha = 0.05 without adjustment produces a roughly 34% chance of at least one false positive on pure noise. Applying Benjamini-Hochberg false discovery rate control at q = 0.10 across testable hypotheses keeps claims disciplined, while the honest evaluation table still reports our null-effect false positive rate against a trivial `no_claim` baseline.
3. **Cold start is most of the product's early life.** A card picker that exploits preferences from day one gets stuck showing the same three cards forever. Our Laplace logistic Thompson sampler draws randomly for the first 20 observations before switching to posterior sampling, and explains at most two clear features (|z| >= 1.5).

## 2. Why deterministic on-device Bayes beats server-side LLMs here

Running inference inside the browser buys three things simultaneously: privacy (no private logs ever leave the device for a third-party model API), zero recurring cost (permanent free-tier hosting), and inspectable math.

In our workflow, Python is the laboratory and TypeScript is the runtime:

- **Offline reference fits:** We wrote clean Python reference implementations (including a NumPyro CPU MCMC reference for cycle forecasting) and a deterministic synthetic couple simulator with known ground truth covering regular cycles, irregular cycles, prior mismatch, missed logs, and planted habit shifts.
- **Bit-exact cross-language PRNG:** Stochastic algorithms (Thompson sampling, block permutation, circular shift, bootstrap resampling) share one deterministic PCG32 PRNG implemented identically in Python and TypeScript.
- **Golden parity fixtures:** Committed JSON files under `shared/parity/` compare Python outputs against TypeScript outputs within measured tolerances. Automated Vitest and pytest suites verify parity on every pull request.
- **Compact posterior approximations:** For cycle forecasting, running MCMC inside a mobile browser is unnecessary. A 2D deterministic grid posterior over `(mu, log_sigma)` with a heavy-tailed Student-t likelihood and literature-sourced population priors (from published digital medicine cohort studies, never fit on simulator output) runs in milliseconds in pure TypeScript and agrees closely with the NumPyro reference.

For Ask the Archive, we explicitly rejected an on-device LLM (`docs/adr/0001-no-on-device-llm.md`). A small quantized LLM takes hundreds of megabytes of mobile RAM, risks hallucinating quotes inside a couple's archive, and drains phone batteries. Extractive cited retrieval with an explicit abstention rule (`"I could not find that in your archive"`) is smaller, faster, and strictly honest when evidence is missing.

## 3. Evaluating against simple baselines and publishing losses

A portfolio model project without simple baselines is just an unverified story. Every model in Aeorbound is benchmarked automatically against trivial heuristics, and `ml/reports/build_report.py` writes the results table directly into `README.md` and `docs/evaluation.md` so no number is hand-edited.

Equally important, we keep a mandatory "Where it lost" section:

- **Cycle forecast (`cycle_forecast`):** Across overall simulated benchmarks it achieved MAE `4.3624` days and 80% interval coverage `0.8200`, beating `last_cycle`, `mean_last_3`, `median_last_5`, and `population_mean` on MAE. On the `prior_mismatch` regime, however, empirical coverage dropped because heavy out-of-prior variance outpaced our fixed population priors. In the UI, Irregular-Cycle Mode hides estimated windows completely rather than showing a misleading narrow range.
- **Card picker (`card_picker`):** At 180 days in the nominal regime, Laplace logistic Thompson sampling cut cumulative regret to `14.45` versus `53.45` (random) and `53.56` (round robin). The early 20-observation random warmup is an intentional exploration cost.
- **Preference ranking (`preference_ranking`):** Bradley-Terry over Compass choices reached `0.5800` held-out accuracy at 40 choices (beating `most_picked` at `0.5633` and `random` at `0.3206`), while tying `most_picked` at 5 and 20 choices. The UI says `"clear lead"` only when the ordering probability exceeds `0.80`; otherwise it says `"too close to call"`.
- **Attunement schedule (`attunement_schedule`):** With `target_retention = 0.80` and an explicit log-normal half-life prior (labelled as a design choice with a sensitivity check), it won due-item recall (`0.8465` vs `fixed_v1` `0.6866` and `weekly` `0.6272`). It **lost** recall per review (`0.0191` vs `0.0487` and `0.0482`) because holding 80% recall requires much more frequent review. Rather than hiding that tradeoff by retuning the threshold, we exposed an adjustable target retention selector in the UI and kept the loss in the report.
- **Pattern findings (`pattern_findings`):** Achieved strong power at large planted effects (`d = 0.8`, 120 days), while losing false-positive rate against `no_claim` (`0.0750` block / `0.1250` circular shift vs `0.0000`). Wording is strictly non-causal (`"tends to go along with"`).
- **Change detection (`change_detection`):** Bayesian Online Change Point Detection (Normal-Inverse-Gamma with constant hazard, tuned on validation seeds and evaluated strictly on held-out test seeds) beat the 7d-vs-28d rule on detection delay (`1.711` days vs `4.145` days), while **losing** false alarms per 100 days (`0.1679` vs `0.0608`) and missed rate (`0.1689` vs `0.0178`). It stays badged `Experimental` with strictly neutral descriptive wording and zero diagnosis or advice.
- **Search and Bangla sentiment (Stage 2.5):** After replacing a discontinuous 120-document BM25 cliff with corpus-size-invariant term-coverage abstention and adding a noisy lexical benchmark slice (`noisy_lexical` MRR `0.325`), keyword BM25 remains the default because our CPU `char_tfidf_proxy` is not a stand-in for real `multilingual-e5-small` cross-lingual benchmarking on a phone. For Bangla sentiment, our smoke fixture reaches `1.0000` on Bangla and drops to `0.1667` on synthetic Banglish, making clear why Colab fine-tuning on SentNoB and real romanized evaluation rows are still required before trusting sentiment outputs.

## 4. Consent, quarantine, and abstention as ML features

In small personal systems, restraint matters as much as accuracy:

- **Per-person and pairwise consent:** Every model stays off by default. Pair-level models (`card_picker`, `preference_ranking`, and partner-comparison hypotheses) require **both** partners to enable consent in `model_consent`.
- **Quarantine over convenience:** Repair threads represent vulnerable conflict moments. They are excluded structurally from `event_registry.json`, `public.events`, search embeddings, backups, Realtime, and every model pipeline, enforced by both lint rules and automated tests.
- **Regression gates in CI:** `ml/reports/check_regression.py` compares current `ml/results/*.json` metrics against committed `ml/reports/baseline_metrics.json`. Updating the baseline requires an explicit command and pull request review.

## 5. What this architecture teaches

You rarely need giant models to build thoughtful, verifiable software. When you have only two users, statistical honesty looks like published priors, permutation tests that respect calendar structure, explicit abstention rules, simple baselines you allow to beat you, and a `#demo` mode where any stranger can run all six models live in under two seconds on invented data and inspect the numbers for themselves.
