# Estateback per-body route — test-split eval

Run 2026-12-01, 16:45 IST. Script: `src/models/eval_estateback_test.py`
(mirrors `src/models/train_estateback.py`: seed 42, baseline LightGBM params,
train on train split only, 2,937). No model files written; metrics only.
This is the first time the test split (559) has been touched for this route.

## Results, test split (559: estateback 210, fastback 183, notchback 166)

| Run | Overall MAE | Overall R² | Estateback MAE (R²) | Fastback MAE (R²) | Notchback MAE (R²) |
| --- | --- | --- | --- | --- | --- |
| (0) Baseline, 35f global | 0.0105 | 0.6335 | 0.0136 (0.0893) | 0.0097 (0.4006) | 0.0074 (0.7533) |
| (a) Global, 39f | 0.0105 | 0.6303 | 0.0136 (0.0830) | 0.0098 (0.3992) | 0.0074 (0.7459) |
| (b) Estateback-only, 39f | — | — | **0.0062 (0.8052)** | — | — |
| **Blend: per-body route [(b) for estateback + (a) for the rest]** | **0.0077** | **0.7921** | **0.0062 (0.8052)** | 0.0098 (0.3992) | 0.0074 (0.7459) |

## Val vs test (blend)

| | Overall MAE | Overall R² | Estateback R² |
| --- | --- | --- | --- |
| Val (555, 2026-11-30) | 0.0076 | 0.8074 | 0.7963 |
| Test (559, 2026-12-01) | 0.0077 | 0.7921 | 0.8052 |

The gain holds on untouched test data: MAE 0.0105 → 0.0077, R² 0.6335 → 0.7921.
Estateback is confirmed fixed on test too (R² 0.0893 → 0.8052, MAE 0.0136 → 0.0062).

## Caveat to carry into any restated numbers

Fastback test R² is only 0.3992 (val was 0.6656) while its MAE is 0.0098
(val 0.0084): the test split is harder for fastback than val was. Overall
R² 0.7921 is still inside the realistic tabular ceiling 0.80–0.85, just
under it, and the honest quote for the shipped route is the test pair
MAE 0.0077 / R² 0.79, not the val pair 0.0076 / 0.81.

## What shipping still needs (not done here)

Route by body_style at predict time, export the estateback-only model, and
change the site predictor away from the ONNX joint MLP. Nothing deployed,
nothing pushed. That step still needs his yes.
