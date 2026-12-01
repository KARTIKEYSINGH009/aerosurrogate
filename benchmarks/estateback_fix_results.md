# Estateback fix results

Run 2026-11-30. Plan: `estateback_next_lever.md` (2026-11-24, approved 2026-11-30).
Script: `src/models/train_estateback.py`. Features: `src/features/build_features.py`
(`add_estateback_features`, `get_estateback_feature_columns`).
Command: `.venv/bin/python -m src.models.train_estateback`.
No baseline model files were overwritten; no model files were written at all
(metrics only). Test split (559) untouched.

## Protocol (same for every run)

- Data: `data/processed/drivaer_merged.parquet`, 4,051 designs.
- Train 2,937 / val 555, target `average_cd`, seed 42.
- LightGBM, baseline params verbatim from `src/models/train_baselines.py`:
  500 trees, lr 0.05, 31 leaves, min_child_samples 20, subsample 0.8,
  colsample_bytree 0.8, reg_lambda 1.0.
- Val body counts (actual): estateback 215, fastback 177, notchback 163.
  (The plan's n=215 for val estateback was right; the old baseline report's
  180 was wrong. Train estateback n=961.)

## The 4 new features (39 = 35 + 4)

All pure functions of geometry, no target leakage. Note the data spells the
column `b_diffusor_angle` ("diffusor"); "diffuser" below is the plan's wording.

1. `diffusor_angle_x_rear_window_length` = b_diffusor_angle x d_rear_window_length
2. `diffusor_angle_squared` = b_diffusor_angle^2
3. `rear_window_length_x_roof_height` = d_rear_window_length x a_car_roof_height
4. `diffusor_angle_x_trunklid_angle` = b_diffusor_angle x b_trunklid_angle

`get_feature_columns()` still returns the base 35 (ONNX export and website
untouched); the experiment uses `get_estateback_feature_columns()` = 39.

## Results, all on the val split (555)

| Run | Overall MAE | Overall R² | Estateback MAE (R²) | Fastback MAE (R²) | Notchback MAE (R²) |
| --- | --- | --- | --- | --- | --- |
| (0) Baseline, 35f global (reproduced) | 0.0103 | 0.6398 | 0.0140 (0.1687) | 0.0083 (0.6664) | 0.0076 (0.5991) |
| (a) Global, 39f | 0.0103 | 0.6422 | 0.0137 (0.1832) | 0.0084 (0.6656) | 0.0078 (0.5913) |
| (b) Estateback-only, 39f (train 961, val 215) | — | — | **0.0069 (0.7963)** | — | — |
| (c) Estateback-only, 35f (ablation) | — | — | 0.0069 (0.7842) | — | — |
| **Blend: per-body route [(b) for estateback + (a) for the rest]** | **0.0076** | **0.8074** | **0.0069 (0.7963)** | 0.0084 (0.6656) | 0.0078 (0.5913) |

## Verdict against the plan's success bar

Bar: estateback val R² > 0.35 AND MAE < 0.012, overall R² not below 0.64.

- (a) global 39f: **fails**. Estateback R² 0.1687 → 0.1832, MAE 0.0140 → 0.0137.
  The 4 features barely move a global model.
- (b) estateback-only 39f: **passes easily**. Estateback R² 0.1687 → **0.7963**,
  MAE 0.0140 → **0.0069**.
- Plan's decision rule: "If (a) fails and (b) passes, ship the per-body route."
  That is exactly what happened.

## What actually did the work

The ablation (c) separates the two ingredients: estateback-only training on
the old 35 features already reaches R² 0.7842, so **the per-body split is the
main lever**, not the new features. The 4 interaction features add a further
+0.0121 R² on top (0.7842 → 0.7963). The global model could not use
estateback's signal because it has to split across bodies with different
drivers; training on estateback alone lets the trees use it.

## Overall effect of the per-body route

- Overall Cd R²: 0.6398 → **0.8074** (+0.1676). Overall MAE: 0.0103 → **0.0076**.
- Estateback was 62.2% of all val error; it is now the best-predicted body
  (MAE 0.0069 vs fastback 0.0084, notchback 0.0078).
- 0.8074 sits inside the realistic tabular ceiling of 0.80–0.85, and above the
  plan's ~0.77 expectation. It does not change the R² 0.95 verdict: that still
  needs the 3D triplane path.
- Not yet shipped: the per-body route is a measured result, not a deployed
  model. Shipping it (route by body_style at predict time, export the
  estateback-only model) is a follow-up step, not done here.
