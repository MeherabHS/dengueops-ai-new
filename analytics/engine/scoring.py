"""Forecast scoring and ranking significance.

Methods and sources:
- Weighted interval score (WIS): Bracher, Ray, Gneiting & Reich (2021), PLoS Comput Biol 17(2):e1008618.
- Empirical prediction intervals from past out-of-sample errors: Williams & Goodman (1971), JASA 66:752-754.
- Diebold-Mariano test: Diebold & Mariano (1995), JBES 13:253-263; small-sample correction of
  Harvey, Leybourne & Newbold (1997), IJF 13:281-291 (HAC variance with lag h-1, t(n-1) reference).
- Holm (1979) step-down adjustment, Scand J Stat 6:65-70.
"""
from __future__ import annotations

import math
from typing import Sequence

import numpy as np
from scipy import stats


def interval_score(lower: float, upper: float, y: float, alpha: float) -> float:
    score = upper - lower
    if y < lower:
        score += (2.0 / alpha) * (lower - y)
    elif y > upper:
        score += (2.0 / alpha) * (y - upper)
    return score


def weighted_interval_score(median: float, intervals: Sequence[tuple[float, float, float]], y: float) -> float:
    """intervals: (alpha, lower, upper). WIS = (0.5|y-m| + sum alpha_k/2 * IS_alpha_k) / (K + 1/2)."""
    total = 0.5 * abs(y - median)
    for alpha, lower, upper in intervals:
        total += (alpha / 2.0) * interval_score(lower, upper, y, alpha)
    return total / (len(intervals) + 0.5)


def empirical_interval(point: float, prior_errors: Sequence[float], alpha: float) -> tuple[float, float]:
    """Central (1-alpha) interval: point plus empirical error quantiles, floored at zero for counts."""
    errors = np.asarray(prior_errors, dtype=float)
    lower = point + float(np.quantile(errors, alpha / 2.0))
    upper = point + float(np.quantile(errors, 1.0 - alpha / 2.0))
    return max(0.0, lower), max(0.0, upper)


def diebold_mariano(loss_a: Sequence[float], loss_b: Sequence[float], horizon: int) -> dict[str, float | int | None]:
    """Two-sided HLN-corrected DM test of equal expected loss. Negative statistic favours a."""
    d = np.asarray(loss_a, dtype=float) - np.asarray(loss_b, dtype=float)
    n = int(d.size)
    if n < 3:
        return {"n": n, "meanDifference": None, "statistic": None, "pValue": None}
    mean = float(d.mean())
    centered = d - mean
    autocov = [float(np.dot(centered[lag:], centered[: n - lag]) / n) for lag in range(horizon)]
    variance = (autocov[0] + 2.0 * sum(autocov[1:])) / n
    if variance <= 0:
        variance = autocov[0] / n  # HAC estimate not positive: fall back to the lag-0 variance
    if variance <= 0:
        return {"n": n, "meanDifference": mean, "statistic": None, "pValue": 1.0 if mean == 0 else None}
    statistic = mean / math.sqrt(variance)
    correction = math.sqrt(max(0.0, (n + 1 - 2 * horizon + horizon * (horizon - 1) / n) / n))
    corrected = statistic * correction
    p_value = float(2.0 * stats.t.sf(abs(corrected), df=n - 1))
    return {"n": n, "meanDifference": mean, "statistic": corrected, "pValue": p_value}


def bonferroni_adjust(p_values: Sequence[float | None]) -> list[float | None]:
    """Bonferroni (1936) single-step adjustment: min(1, m * p). More conservative than Holm."""
    m = sum(p is not None for p in p_values)
    return [None if p is None else min(1.0, m * p) for p in p_values]


def holm_adjust(p_values: Sequence[float | None]) -> list[float | None]:
    indexed = [(p, i) for i, p in enumerate(p_values) if p is not None]
    m = len(indexed)
    adjusted: list[float | None] = [None] * len(p_values)
    running = 0.0
    for rank, (p, i) in enumerate(sorted(indexed)):
        running = max(running, min(1.0, (m - rank) * p))
        adjusted[i] = running
    return adjusted
