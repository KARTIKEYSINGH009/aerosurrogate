# Estateback per-body route: test-split eval

Run 2026-12-01. Mirrors `src/models/train_estateback.py` exactly: seed 42, baseline
LightGBM params, train on train split only (2,937), evaluate on the untouched test
split (559). Script: `src/models/eval_estateback_test.py` (metrics only).

Test bodies: estateback 210, fastback 183, notchback 166.

## Test results (559 designs)

| Model | Overall MAE | Overall R² | estateback MAE / R² | fastback MAE / R² | notchback MAE / R² |
|---|---|---|---|---|---|
| (0) Baseline 35f global | 0.0105 | 0.6335 | 0.0136 / 0.0893 | 0.0097 / 0.4006 | 0.0074 / 0.7533 |
| (a) Global 39f | 0.0105 | 0.6303 | 0.0136 / 0.0830 | 0.0098 / 0.3992 | 0.0074 / 0.7459 |
| (b) Estateback-only 39f | — | — | 0.0062 / 0.8052 (n=210) | — | — |
| **BLEND per-body route** | **0.0077** | **0.7921** | **0.0062 / 0.8052** | **0.0098 / 0.3992** | **0.0074 / 0.7459** |

## Decision: SHIP

The test blend (MAE 0.0077, R² 0.7921) clearly beats the test baseline
(MAE 0.0105, R² 0.6335). MAE down 27%, R² up from 0.63 to 0.79.
Estateback R² jumps from 0.0893 to 0.8052.

## Live numbers (test, not val)

The live site quotes the TEST numbers: **Cd MAE 0.0077, R² 0.7921**.
The val numbers (MAE 0.0076, R² 0.8074) stay in `estateback_fix_results.md`
as val results, not as live numbers.

Note: per-body R² varies by split. On test, fastback is 0.3992 (val 0.6656)
and notchback is 0.7459 (val 0.5913). The overall blend is stable across
splits (val 0.0076 / 0.8074, test 0.0077 / 0.7921).
