"""Train and export the estateback per-body route models (train split only).

Trains the two LightGBM models with the exact baseline params (seed 42):
  - global 39f: all train rows (2,937), 39 estateback features
  - estateback-only 39f: train estateback rows only (n=961), 39 features

Saves pickles to models/ and exports both to ONNX for the browser.
Verifies each ONNX model reproduces the pickle predictions on val designs.

Run:  .venv/bin/python -m src.models.train_and_export_estateback
"""
from __future__ import annotations

import pickle
import time

import lightgbm
import numpy as np
import onnxruntime as ort
import pandas as pd
from onnxmltools.convert.common.data_types import FloatTensorType
from onnxmltools.convert.lightgbm import convert as convert_lightgbm

from src.features.build_features import (
    add_engineered_features,
    add_estateback_features,
    get_estateback_feature_columns,
)
from src.models.train_estateback import fit_lightgbm_baseline_params

SEED = 42
TARGET = "average_cd"
BODY_COL = "body_style"
N_FEATS = 39


def main() -> None:
    df = pd.read_parquet("data/processed/drivaer_merged.parquet")
    df = add_engineered_features(df)
    df = add_estateback_features(df)

    train_df = df[df["split"] == "train"].reset_index(drop=True)
    val_df = df[df["split"] == "val"].reset_index(drop=True)
    eb_train = train_df[train_df[BODY_COL] == "estateback"].reset_index(drop=True)
    print(f"train={len(train_df)} train_eb={len(eb_train)} val={len(val_df)}")

    cols = get_estateback_feature_columns()
    assert len(cols) == N_FEATS, f"expected {N_FEATS} features, got {len(cols)}"
    x_train = train_df[cols].to_numpy(dtype=np.float64)
    y_train = train_df[TARGET].to_numpy(dtype=np.float64)
    x_eb = eb_train[cols].to_numpy(dtype=np.float64)
    y_eb = eb_train[TARGET].to_numpy(dtype=np.float64)
    x_val = val_df[cols].to_numpy(dtype=np.float64)

    t0 = time.perf_counter()
    m_global = fit_lightgbm_baseline_params(x_train, y_train)
    print(f"global 39f trained [{time.perf_counter()-t0:.1f}s]")
    t0 = time.perf_counter()
    m_eb = fit_lightgbm_baseline_params(x_eb, y_eb)
    print(f"estateback-only 39f trained [{time.perf_counter()-t0:.1f}s]")

    # Save pickles.
    for model, name in ((m_global, "lightgbm_global_39f"), (m_eb, "lightgbm_estateback_39f")):
        path = f"models/{name}.pkl"
        with open(path, "wb") as f:
            pickle.dump(model, f)
        print(f"saved {path}")

    # Export to ONNX (float32 input, single output).
    for model, name in ((m_global, "lightgbm_global_39f"), (m_eb, "lightgbm_estateback_39f")):
        onnx_model = convert_lightgbm(
            model,
            initial_types=[("input", FloatTensorType([None, N_FEATS]))],
            target_opset=14,
        )
        path = f"models/{name}.onnx"
        with open(path, "wb") as f:
            f.write(onnx_model.SerializeToString())
        print(f"exported {path}")

    # Verify ONNX reproduces pickle predictions on val (float32 input).
    for name in ("lightgbm_global_39f", "lightgbm_estateback_39f"):
        with open(f"models/{name}.pkl", "rb") as f:
            model = pickle.load(f)
        sess = ort.InferenceSession(f"models/{name}.onnx", providers=["CPUExecutionProvider"])
        ref = model.predict(x_val)
        got = sess.run(None, {"input": x_val.astype(np.float32)})[0].reshape(-1)
        diff = float(np.max(np.abs(ref - got)))
        print(f"{name}: ONNX vs pickle on val, max diff = {diff:.2e} (n={len(x_val)})")


if __name__ == "__main__":
    main()
