"""Dataset contract loading, validation and input adapters."""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

import numpy as np
import pandas as pd
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = ROOT / "config" / "engine" / "dataset_contract.schema.json"


class ContractError(ValueError):
    """Raised when a contract or a dataset does not satisfy the declared contract."""


def canonical_sha256(value: Mapping[str, Any], exclude: str | None = None) -> str:
    content = {key: item for key, item in value.items() if key != exclude}
    payload = json.dumps(content, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class DatasetContract:
    document: Mapping[str, Any]

    @property
    def sha256(self) -> str:
        return str(self.document["contract_sha256"])

    @property
    def horizon(self) -> int:
        return int(self.document["horizon_periods"])

    @property
    def frequency(self) -> str:
        return str(self.document["time"]["frequency"])

    @property
    def season_length(self) -> int:
        return int(self.document["time"]["season_length"])

    @property
    def target_column(self) -> str:
        return str(self.document["target"]["column"])

    @property
    def features(self) -> Mapping[str, Any]:
        return self.document["features"]

    @property
    def max_lookback(self) -> int:
        f = self.features
        lags = list(f["target_lags"]) + [w - 1 for w in f["rolling_windows"]]
        lags += [lag for cov in f["covariates"] for lag in cov["lags"]]
        lags.append(int(self.document["baselines"]["moving_average_window"]) - 1)
        return max(lags)


def load_contract(path: Path) -> DatasetContract:
    try:
        document = json.loads(Path(path).read_text(encoding="utf-8"))
        schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ContractError("The dataset contract is not readable JSON.") from exc
    errors = sorted(error.message for error in Draft202012Validator(schema).iter_errors(document))
    if errors:
        raise ContractError("Dataset contract schema violation: " + "; ".join(errors))
    if canonical_sha256(document, "contract_sha256") != document["contract_sha256"]:
        raise ContractError("The dataset contract hash does not match its content.")
    expected_season = {"weekly": 52, "monthly": 12}[document["time"]["frequency"]]
    if document["time"]["season_length"] != expected_season:
        raise ContractError("The season length does not match the declared frequency.")
    if document["horizon_periods"] >= document["time"]["season_length"]:
        raise ContractError("The horizon must be shorter than one season.")
    return DatasetContract(document)


def _check_contiguous(dates: pd.Series, frequency: str) -> None:
    if dates.isna().any() or not dates.is_monotonic_increasing or dates.duplicated().any():
        raise ContractError("Periods must be dated, strictly increasing and unique.")
    if frequency == "weekly":
        gaps = dates.diff().dropna().dt.days
        if not (gaps == 7).all():
            raise ContractError("Weekly periods must be contiguous (7-day steps).")
    else:
        months = dates.dt.year * 12 + dates.dt.month
        if not (months.diff().dropna() == 1).all():
            raise ContractError("Monthly periods must be contiguous.")


def load_dataset(contract: DatasetContract, sources: Mapping[str, Path]) -> pd.DataFrame:
    """Return a frame with columns period_start, target and the declared covariates, in time order."""
    adapter = contract.document["input"]["adapter"]
    covariates = [cov["column"] for cov in contract.features["covariates"]]
    if adapter == "dengueops_canonical":
        dengue = pd.read_csv(sources["dengue"])
        frame = dengue[["epi_year", "epi_week", "date_start", contract.target_column]].copy()
        if covariates:
            climate = pd.read_csv(sources["climate"])
            frame = frame.merge(climate[["epi_year", "epi_week", *covariates]], on=["epi_year", "epi_week"],
                                how="left", validate="one_to_one")
        geography = dengue["geography_id"].unique().tolist()
        if geography != [contract.document["geography"]["id"]]:
            raise ContractError("The dataset geography differs from the contract.")
        frame["period_start"] = pd.to_datetime(frame["date_start"])
    elif adapter == "opendengue_v1_3":
        raw = pd.read_csv(sources["dengue"])
        raw = raw[(raw["T_res"] == "Month") & (raw["S_res"] == "Admin0")
                  & (raw["ISO_A0"] == contract.document["geography"]["id"])]
        frame = raw[["calendar_start_date", contract.target_column]].copy()
        frame["period_start"] = pd.to_datetime(frame["calendar_start_date"])
    else:  # pragma: no cover - schema forbids other adapters
        raise ContractError("Unsupported dataset adapter.")
    frame = frame.sort_values("period_start").reset_index(drop=True)
    _check_contiguous(frame["period_start"], contract.frequency)
    target = pd.to_numeric(frame[contract.target_column], errors="coerce")
    if target.isna().any() or (target < 0).any() or not np.allclose(target, np.round(target)):
        raise ContractError("The target must be a complete, non-negative count series.")
    result = pd.DataFrame({"period_start": frame["period_start"], "target": target.astype(float)})
    for column in covariates:
        values = pd.to_numeric(frame[column], errors="coerce")
        if values.isna().any():
            raise ContractError(f"Covariate {column} has missing values.")
        result[column] = values.astype(float)
    return result


def dataset_sha256(frame: pd.DataFrame) -> str:
    """Hash of the contract-normalized dataset (period, target, covariates), independent of file layout."""
    normalized = frame.copy()
    normalized["period_start"] = normalized["period_start"].dt.strftime("%Y-%m-%d")
    payload = normalized.to_csv(index=False, lineterminator="\n", float_format="%.10g")
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()
