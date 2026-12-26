# Design Note: Stage 2.4 Attunement Scheduling

## What problem this solves

A fixed spacing rule (1, 3, 7, 14, 30 days) repeats easy questions about your partner too often and forgets tricky ones too soon. On a 4-option quiz, a person can also guess right 1 in 4 times by chance, so one lucky guess should not jump an item out to a month.

## How the model works

1. **Forgetting curve:** Predicted memory drops as `2^(-elapsed / h)`, where `h` is that item's half-life in days (how long until recall falls to 50%).
2. **Guessing and slips:** Because Attunement uses 4 options, a right answer can happen by lucky guess (`guess_prob = 0.25`) and a known fact can occasionally be missed (`slip_prob = 0.05`, design choice).
3. **Grid posterior over `h`:** We evaluate Bayes' rule over a 41-point geometric grid from 1 to 180 days. The prior is a log-normal centred at 10 days (`log_h_sd = 1.0`), explicitly labelled as a **design choice** and tested across three alternate priors in `evaluate.py`.
4. **Next review date:** We choose the largest integer number of days (up to 180) where posterior expected recall remains at or above the target retention (`0.8` by default).

## Limits

- Treats each question independently rather than borrowing strength across categories.
- The half-life prior is a design choice rather than a published relationship-quiz constant; sensitivity results are reported in the model card.
- Uses the guessing partner's consent switch (`attunement_schedule`).

## In my own words

*(Leave blank for the developer to fill in.)*
