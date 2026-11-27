"""Contract-derived features and the leakage-free rolling-origin fold plan.

Row t is a forecast origin: its features use only values observed up to and including
period t, and its label is the target at period t + h (direct multi-step strategy).
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from .contract import DatasetContract


def target_dates(frame: pd.DataFrame, contract: DatasetContract) -> pd.Series:
    if contract.frequency == "weekly":
        return frame["period_start"] + pd.to_timedelta(7 * contract.horizon, unit="D")
    return frame["period_start"] + pd.DateOffset(months=contract.horizon)


def build_design(frame: pd.DataFrame, contract: DatasetContract) -> tuple[pd.DataFrame, pd.Series]:
    """Return (X, y) indexed by origin row; y is NaN where the target period is beyond the data."""
    y = frame["target"]
    f = contract.features
    # log1p of past counts gives the log-linear autoregressive count specification
    # (Fokianos & Tjostheim 2011, J Multivariate Anal 102:563-578), which keeps log-link and
    # log-target models linear in log space instead of extrapolating exponentially.
    transform = np.log1p if f["target_feature_transform"] == "log1p" else (lambda s: s)
    columns: dict[str, pd.Series] = {}
    for lag in f["target_lags"]:
        columns[f"target_lag_{lag}"] = transform(y.shift(lag))
    for window in f["rolling_windows"]:
        columns[f"target_mean_{window}"] = transform(y.rolling(window, min_periods=window).mean())
    if f["fourier_order"]:
        dates = target_dates(frame, contract)
        fraction = (dates.dt.dayofyear - 1) / 365.25
        for k in range(1, int(f["fourier_order"]) + 1):
            columns[f"season_sin_{k}"] = np.sin(2 * np.pi * k * fraction)
            columns[f"season_cos_{k}"] = np.cos(2 * np.pi * k * fraction)
    for covariate in f["covariates"]:
        for lag in covariate["lags"]:
            columns[f"{covariate['column']}_lag_{lag}"] = frame[covariate["column"]].shift(lag)
    X = pd.DataFrame(columns, index=frame.index)
    label = y.shift(-contract.horizon)
    return X, label


@dataclass(frozen=True)
class Fold:
    origin: int              # row index of the forecast origin
    target_index: int        # origin + horizon
    train_rows: tuple[int, int]  # inclusive range [first, last] of training origins


def fold_plan(frame: pd.DataFrame, contract: DatasetContract) -> list[Fold]:
    """Expanding-window rolling origins with label embargo.

    A training row s is usable at origin t only if its label (period s + h) is observed by t,
    i.e. s <= t - h. Rows earlier than the maximum look-back have incomplete features.
    """
    n, h = len(frame), contract.horizon
    first_valid = contract.max_lookback
    minimum = int(contract.document["folds"]["minimum_training_periods"])
    step = int(contract.document["folds"]["step_periods"])
    folds: list[Fold] = []
    origin = first_valid + minimum - 1 + h
    while origin + h <= n - 1:
        last_train = origin - h
        if last_train - first_valid + 1 >= minimum:
            folds.append(Fold(origin=origin, target_index=origin + h, train_rows=(first_valid, last_train)))
        origin += step
    return folds
