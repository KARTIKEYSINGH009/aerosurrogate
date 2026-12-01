"""Estateback fix experiment (estateback_next_lever.md, 2026-11-24).

Two LightGBM runs under the exact baseline protocol (train 2,937 / val 555,
target average_cd, seed 42, baseline LightGBM params from
src/models/train_baselines.py), plus a re-run of the 35-feature baseline in
the same script so before/after is measured under identical conditions.

  (0) baseline: 35 features, global model (reproduction check)
  (a) global model with the 4 new estateback interaction features (39 total)
  (b) estateback-only model (train on estateback rows only, eval on val
      estateback rows) with the same 39 features

Test split (559) is untouched. No model files are written; metrics only.
Run:  .venv/bin/python -m src.models.train_estateback
"""

from __future__ import annotations

import time

import lightgbm
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, r2_score

from src.features.build_features import (
    add_engineered_features,
    add_estateback_features,
    get_feature_columns,
    get_estateback_feature_columns,
)

SEED = 42
TARGET = "average_cd"
BODY_COL = "body_style"


def fit_lightgbm_baseline_params(x_train: np.ndarray, y_train: np.ndarray) -> lightgbm.LGBMRegressor:
    """Baseline LightGBM params, verbatim from src/models/train_baselines.py."""
    model = lightgbm.LGBMRegressor(
        n_estimators=500,
        learning_rate=0.05,
        num_leaves=31,
        min_child_samples=20,
        subsample=0.8,
        subsample_freq=1,
        colsample_bytree=0.8,
        reg_lambda=1.0,
        random_state=SEED,
        force_row_wise=True,
        n_jobs=-1,
        verbose=-1,
    )
    model.fit(x_train, y_train)
    return model


def eval_cd(y_true: np.ndarray, y_pred: np.ndarray, bodies: pd.Series) -> dict:
    out = {
        "overall_mae": float(mean_absolute_error(y_true, y_pred)),
        "overall_r2": float(r2_score(y_true, y_pred)),
        "body_mae": {},
        "body_r2": {},
        "body_n": {},
    }
    for b in sorted(bodies.unique()):
        mask = (bodies == b).to_numpy()
        out["body_n"][b] = int(mask.sum())
        out["body_mae"][b] = float(mean_absolute_error(y_true[mask], y_pred[mask]))
        out["body_r2"][b] = float(r2_score(y_true[mask], y_pred[mask]))
    return out


def main() -> None:
    df = pd.read_parquet("data/processed/drivaer_merged.parquet")
    df = add_engineered_features(df)
    df = add_estateback_features(df)

    train_df = df[df["split"] == "train"].reset_index(drop=True)
    val_df = df[df["split"] == "val"].reset_index(drop=True)
    print(f"train={len(train_df)} val={len(val_df)}")
    print("train bodies:", train_df[BODY_COL].value_counts().to_dict())
    print("val bodies:  ", val_df[BODY_COL].value_counts().to_dict())

    y_train = train_df[TARGET].to_numpy(dtype=np.float64)
    y_val = val_df[TARGET].to_numpy(dtype=np.float64)
    val_bodies = val_df[BODY_COL]

    base_cols = get_feature_columns()
    eb_cols = get_estateback_feature_columns()
    print(f"base features={len(base_cols)}, estateback features={len(eb_cols)}")

    # (0) baseline reproduction: 35 features, global
    t0 = time.perf_counter()
    m0 = fit_lightgbm_baseline_params(
        train_df[base_cols].to_numpy(dtype=np.float64), y_train
    )
    r0 = eval_cd(y_val, m0.predict(val_df[base_cols].to_numpy(dtype=np.float64)), val_bodies)
    print(f"\n(0) BASELINE 35f global  [{time.perf_counter()-t0:.1f}s] "
          f"MAE={r0['overall_mae']:.4f} R2={r0['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in r0['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in r0['body_mae'].items()} }")

    # (a) global model, 39 features
    t0 = time.perf_counter()
    ma = fit_lightgbm_baseline_params(
        train_df[eb_cols].to_numpy(dtype=np.float64), y_train
    )
    ra = eval_cd(y_val, ma.predict(val_df[eb_cols].to_numpy(dtype=np.float64)), val_bodies)
    print(f"(a) GLOBAL 39f         [{time.perf_counter()-t0:.1f}s] "
          f"MAE={ra['overall_mae']:.4f} R2={ra['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in ra['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in ra['body_mae'].items()} }")

    # (b) estateback-only model, 39 features
    tr_eb = train_df[train_df[BODY_COL] == "estateback"]
    va_eb = val_df[val_df[BODY_COL] == "estateback"]
    t0 = time.perf_counter()
    mb = fit_lightgbm_baseline_params(
        tr_eb[eb_cols].to_numpy(dtype=np.float64),
        tr_eb[TARGET].to_numpy(dtype=np.float64),
    )
    pred_b = mb.predict(va_eb[eb_cols].to_numpy(dtype=np.float64))
    y_b = va_eb[TARGET].to_numpy(dtype=np.float64)
    rb = {
        "estateback_mae": float(mean_absolute_error(y_b, pred_b)),
        "estateback_r2": float(r2_score(y_b, pred_b)),
        "n_train_eb": len(tr_eb),
        "n_val_eb": len(va_eb),
    }
    print(f"(b) ESTATEBACK-ONLY 39f [{time.perf_counter()-t0:.1f}s] "
          f"train_eb={rb['n_train_eb']} val_eb={rb['n_val_eb']} "
          f"MAE={rb['estateback_mae']:.4f} R2={rb['estateback_r2']:.4f}")

    # (c) ablation: estateback-only model, 35 features (no new interactions).
    # Separates "per-body training" from "new features" as the cause of (b).
    t0 = time.perf_counter()
    mc = fit_lightgbm_baseline_params(
        tr_eb[base_cols].to_numpy(dtype=np.float64),
        tr_eb[TARGET].to_numpy(dtype=np.float64),
    )
    pred_c = mc.predict(va_eb[base_cols].to_numpy(dtype=np.float64))
    rc = {
        "estateback_mae": float(mean_absolute_error(y_b, pred_c)),
        "estateback_r2": float(r2_score(y_b, pred_c)),
    }
    print(f"(c) ESTATEBACK-ONLY 35f [{time.perf_counter()-t0:.1f}s] "
          f"MAE={rc['estateback_mae']:.4f} R2={rc['estateback_r2']:.4f}")

    # Blended per-body route: (b) for estateback val rows, (a) for the rest.
    pred_a = ma.predict(val_df[eb_cols].to_numpy(dtype=np.float64))
    pred_blend = pred_a.copy()
    eb_mask = (val_bodies == "estateback").to_numpy()
    pred_blend[eb_mask] = pred_b
    r_blend = eval_cd(y_val, pred_blend, val_bodies)
    print(f"\nBLEND per-body route  [(b) eb + (a) rest] "
          f"MAE={r_blend['overall_mae']:.4f} R2={r_blend['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in r_blend['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in r_blend['body_mae'].items()} }")

    # success bar from the plan
    print("\nSuccess bar (plan): estateback val R2 > 0.35 AND MAE < 0.012, "
          "overall R2 not below 0.64")
    print(f"  (a) global 39f: estateback R2={ra['body_r2']['estateback']:.4f} "
          f"MAE={ra['body_mae']['estateback']:.4f} overall R2={ra['overall_r2']:.4f}")
    print(f"  (b) eb-only 39f: estateback R2={rb['estateback_r2']:.4f} "
          f"MAE={rb['estateback_mae']:.4f}")


if __name__ == "__main__":
    main()
