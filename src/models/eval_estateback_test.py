"""Test-split eval of the estateback per-body route (metrics only).

Mirrors src/models/train_estateback.py exactly: same seed 42, same baseline
LightGBM params, train on train split only (2,937), evaluate the blend
(estateback-only model for estateback rows, global 39f model for the rest)
on the untouched test split (559). No model files are written.

Run:  .venv/bin/python -m src.models.eval_estateback_test
Written 2026-12-01 as preparation for the ship-before-TATA decision;
the val numbers (MAE 0.0076, R2 0.8074) needed a test check first.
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
from src.models.train_estateback import eval_cd, fit_lightgbm_baseline_params

SEED = 42
TARGET = "average_cd"
BODY_COL = "body_style"


def main() -> None:
    df = pd.read_parquet("data/processed/drivaer_merged.parquet")
    df = add_engineered_features(df)
    df = add_estateback_features(df)

    train_df = df[df["split"] == "train"].reset_index(drop=True)
    test_df = df[df["split"] == "test"].reset_index(drop=True)
    print(f"train={len(train_df)} test={len(test_df)}")
    print("test bodies: ", test_df[BODY_COL].value_counts().to_dict())

    y_train = train_df[TARGET].to_numpy(dtype=np.float64)
    y_test = test_df[TARGET].to_numpy(dtype=np.float64)
    test_bodies = test_df[BODY_COL]

    base_cols = get_feature_columns()
    eb_cols = get_estateback_feature_columns()

    t0 = time.perf_counter()
    m0 = fit_lightgbm_baseline_params(
        train_df[base_cols].to_numpy(dtype=np.float64), y_train
    )
    r0 = eval_cd(y_test, m0.predict(test_df[base_cols].to_numpy(dtype=np.float64)), test_bodies)
    print(f"\n(0) BASELINE 35f global on TEST [{time.perf_counter()-t0:.1f}s] "
          f"MAE={r0['overall_mae']:.4f} R2={r0['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in r0['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in r0['body_mae'].items()} }")

    t0 = time.perf_counter()
    ma = fit_lightgbm_baseline_params(
        train_df[eb_cols].to_numpy(dtype=np.float64), y_train
    )
    ra = eval_cd(y_test, ma.predict(test_df[eb_cols].to_numpy(dtype=np.float64)), test_bodies)
    print(f"(a) GLOBAL 39f on TEST         [{time.perf_counter()-t0:.1f}s] "
          f"MAE={ra['overall_mae']:.4f} R2={ra['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in ra['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in ra['body_mae'].items()} }")

    tr_eb = train_df[train_df[BODY_COL] == "estateback"]
    te_eb = test_df[test_df[BODY_COL] == "estateback"]
    t0 = time.perf_counter()
    mb = fit_lightgbm_baseline_params(
        tr_eb[eb_cols].to_numpy(dtype=np.float64),
        tr_eb[TARGET].to_numpy(dtype=np.float64),
    )
    pred_b = mb.predict(te_eb[eb_cols].to_numpy(dtype=np.float64))
    y_b = te_eb[TARGET].to_numpy(dtype=np.float64)
    print(f"(b) ESTATEBACK-ONLY 39f on TEST [{time.perf_counter()-t0:.1f}s] "
          f"train_eb={len(tr_eb)} test_eb={len(te_eb)} "
          f"MAE={mean_absolute_error(y_b, pred_b):.4f} R2={r2_score(y_b, pred_b):.4f}")

    pred_a = ma.predict(test_df[eb_cols].to_numpy(dtype=np.float64))
    pred_blend = pred_a.copy()
    eb_mask = (test_bodies == "estateback").to_numpy()
    pred_blend[eb_mask] = pred_b
    r_blend = eval_cd(y_test, pred_blend, test_bodies)
    print(f"\nBLEND per-body route on TEST  [(b) eb + (a) rest] "
          f"MAE={r_blend['overall_mae']:.4f} R2={r_blend['overall_r2']:.4f} "
          f"per-body R2={ {k: round(v, 4) for k, v in r_blend['body_r2'].items()} } "
          f"per-body MAE={ {k: round(v, 4) for k, v in r_blend['body_mae'].items()} }")


if __name__ == "__main__":
    main()
