# Aeorbound ML Tooling (Stage 2.1)

This folder holds offline Python tooling for event validation, feature engineering, and deterministic synthetic couple simulation. Inference in the app stays on the device; nothing in `ml/` runs inside the browser or calls an external service.

## Privacy and data policy

- Synthetic data only in `ml/`, `ml/fixtures/`, tests, notebooks, and CI.
- Never commit real couple data, backups, keys, or exported JSON from live accounts.
- Generated simulation outputs belong in `ml/data/`, which is listed in `.gitignore`.

## Setup (Python 3.12)

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r ml/requirements.txt
```

On Windows PowerShell:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r ml/requirements.txt
```

## Commands

Run from the repository root with the virtual environment active:

```bash
# Lint and test
ruff check ml
pytest ml/tests

# Validate an event export or backup v2 JSON file
python -m ml.validate path/to/events.json

# Generate a deterministic synthetic dataset (ignored by git)
python -m ml.simulator --seed 1 --couples 50 --days 365 --out ml/data/sim/

# Regenerate the small committed fixtures (3 couples, 120 days each)
python -m ml.simulator --seed 1 --couples 3 --days 120 --out ml/fixtures/
```

## Structure

- `ml/validate.py`: validates events against `shared/event_registry.json`.
- `ml/pipeline/`: loads event lists or backup v2 exports and builds `daily_pulse`, `cycles`, `question_log`, and `choices` pandas tables matching `src/features/insights/features.ts`.
- `ml/simulator/`: deterministic synthetic couple simulator with six neutral presets (`regular`, `high_variance`, `sparse_logging`, `habit_change`, `null_effects`, `prior_mismatch`).
- `ml/fixtures/`: committed small synthetic fixtures (3 couples, 120 days, `events.json` and `truth.json`).
- `ml/tests/`: pytest checks for validation, pipeline parity, determinism, KS cycle-length distribution, missing-log tolerances, and `null_effects`.

## Note on Stage 2.4 reference fits

Stage 2.1 pins only the pre-approved core packages (`numpy`, `pandas`, `scipy`, `pytest`, `ruff`). NumPyro (JAX, CPU) is planned for Stage 2.4 reference model fits. If JAX/NumPyro does not install smoothly on native Windows, run the reference fit in WSL or Colab and commit only the exported JSON artifact.
