# Aeorbound Walkthrough Script and Shot List (3 to 4 minutes)

*(Draft script for the developer to record using `#demo` and `#evaluation` only. Zero real couple data on screen.)*

## Recording rules
- Record strictly on `#demo`, `#evaluation`, and a clean local/test browser profile. Never show real emails, Supabase project keys, `.env.local`, or live personal entries.
- Use mobile viewport (`390 x 844`) or a physical phone running the deployed `#demo` URL.

## Shot list and timing

| Time | Screen / Action | Talking points |
| :--- | :--- | :--- |
| `0:00 - 0:25` | Open `/#demo` Home tab (`Days of Us` live timer, `"Demo with invented data"` banner) | Introduce Aeorbound: a private, text-first two-person web app built with React, TypeScript, and Supabase Row Level Security, staying entirely within free tiers and running all ML strictly on-device. |
| `0:25 - 0:50` | Toggle `"Switch to Tariq"`, tap 1 to 10 Pulse buttons, tap `"Save demo pulse"`, then `"Reset"` | Explain strict `#demo` isolation: zero network calls to Supabase, zero `localStorage` or IndexedDB writes, compact 24 KB static simulator fixture loaded lazily. |
| `0:50 - 1:15` | Switch to Timeline, Calendar SVG chart, and tap `"Show as table"` | Show zero-chart-library accessible SVG charts with tabular fallback and semantic theme tokens (Nocturne, Vellum, Verdigris, Ember). |
| `1:15 - 2:00` | Open Insights tab (`"All six models running live in browser"`) | Walk through all six models running live in ~2 seconds on synthetic data: cycle forecast (Student-t grid posterior with literature priors), card picker (Thompson sampling after 20-obs warmup), Bradley-Terry preference ranking, attunement half-life scheduler, pattern findings (block permutation + circular shift + BH q = 0.10), and experimental BOCPD change detection. |
| `2:00 - 2:30` | Tap Cards & Accord, pick `"Evening walk"`, then open Search and type `"lighthouse"` | Demonstrate blind-match Accord flow and zero-download in-memory BM25 keyword search (default on phones until real E5 benchmark wins on 2+ languages). |
| `2:30 - 3:05` | Open `/#evaluation` and scroll to `"Where it lost"` | Emphasize honesty: show the auto-generated win/tie/loss table, call out where models lost (attunement recall per review, BOCPD false alarms, pattern FPR vs `no_claim`, Banglish sentiment drop), and mention `check_regression.py` CI gates. |
| `3:05 - 3:40` | Brief code/repo pan over `supabase/tests/schema_lint.sql`, `docs/threat-model.md`, and `docs/adr/` | Close with security boundaries: RLS on every table, `anon` restricted to `keep_alive_ping()` only, Repair quarantine, client-side Web Crypto E2EE with recovery drill, and 12 ADRs documenting tradeoffs. |
