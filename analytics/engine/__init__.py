"""Dataset-agnostic forecasting engine (Phase 2.5).

A versioned, hashed dataset contract declares frequency, season length, horizon, target and
covariates; features, baselines, folds and intervals are derived from it. The engine is
deterministic and side-effect free: it returns evidence, it never adopts a model.
"""
