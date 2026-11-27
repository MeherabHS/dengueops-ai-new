"""Dataset contract loading, validation and input adapters.

Contract schema 1.0 (dc-v1) uses the two frozen adapters below unchanged. Contract schema 2.0 (dc-v2)
declares its input files, column mapping, row filters, calendar labels and value ranges, and is read by
one generic adapter, so a new data source needs a new contract, not new code. Every schema is resolved
through the policy manifest and verified against its pinned fingerprint before use.
"""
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


class ContractError(ValueError):
    """Raised when a contract or a dataset does not satisfy the declared contract."""


def canonical_sha256(value: Mapping[str, Any], exclude: str | None = None) -> str:
    content = {key: item for key, item in value.items() if key != exclude}
    payload = json.dumps(content, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def governed_schema(kind: str, version: str) -> dict[str, Any]:
    """The JSON schema for a document kind and schema version, verified against the policy manifest."""
    from policy_manifest import engine_schema_entry  # analytics/ is on the path for every engine entry point

    entry = engine_schema_entry(kind, version)
    path = ROOT / entry["file"]
    try:
        raw = path.read_bytes()
    except OSError as exc:
        raise ContractError(f"The {kind} schema {version} is unavailable.") from exc
    if hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest() != entry["document_sha256"]:
        raise ContractError(f"The {kind} schema {version} failed fingerprint verification.")
    return json.loads(raw.decode("utf-8"))


def validate_document(kind: str, document: Mapping[str, Any], version_key: str, label: str) -> None:
    version = str(document.get(version_key, ""))
    try:
        schema = governed_schema(kind, version)
    except Exception as exc:  # unknown schema version or manifest problem: fail closed with one message
        raise ContractError(f"{label} schema version {version or '(missing)'} is not governed: {exc}") from exc
    errors = sorted(error.message for error in Draft202012Validator(schema).iter_errors(document))
    if errors:
        raise ContractError(f"{label} schema violation: " + "; ".join(errors))


@dataclass(frozen=True)
class DatasetContract:
    document: Mapping[str, Any]

    @property
    def sha256(self) -> str:
        return str(self.document["contract_sha256"])

    @property
    def schema_version(self) -> str:
        return str(self.document["contract_schema_version"])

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
    def covariates(self) -> list[str]:
        return [str(cov["column"]) for cov in self.features["covariates"]]

    @property
    def max_lookback(self) -> int:
        f = self.features
        lags = list(f["target_lags"]) + [w - 1 for w in f["rolling_windows"]]
        lags += [lag for cov in f["covariates"] for lag in cov["lags"]]
        lags.append(int(self.document["baselines"]["moving_average_window"]) - 1)
        return max(lags)


SEASON_BY_FREQUENCY = {"weekly": 52, "monthly": 12}   # definition of the two supported frequencies
MAX_PERIOD_LABEL = {"weekly": 53, "monthly": 12}      # ISO/epidemiological weeks run 1-53; months 1-12


def _check_v2(document: Mapping[str, Any]) -> None:
    alphas = [float(a) for a in document["intervals"]["alphas"]]
    for level in document["evaluation"]["coverage_levels"]:
        if not any(abs((1.0 - float(level)) - a) < 1e-9 for a in alphas):
            raise ContractError(f"Coverage level {level} has no matching interval alpha {1 - float(level):g}.")
    files = document["input"]["files"]
    covariates = [cov["column"] for cov in document["features"]["covariates"]]
    if covariates and "climate" not in files:
        raise ContractError("Covariates are declared but no covariate file is mapped.")
    if not covariates and "climate" in files:
        raise ContractError("A covariate file is mapped but no covariates are declared.")
    known = {document["target"]["column"], *covariates}
    for column, bounds in document["input"]["value_ranges"].items():
        if column not in known:
            raise ContractError(f"Value range declared for an undeclared column: {column}.")
        if "minimum" in bounds and "maximum" in bounds and bounds["minimum"] > bounds["maximum"]:
            raise ContractError(f"Value range for {column} has minimum above maximum.")
    limit = MAX_PERIOD_LABEL[document["time"]["frequency"]]
    for role, spec in files.items():
        label = spec.get("period_label")
        if label and label["maximum_period"] > limit:
            raise ContractError(f"The {role} period label cannot exceed {limit} for {document['time']['frequency']} data.")


def load_contract(path: Path) -> DatasetContract:
    try:
        document = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ContractError("The dataset contract is not readable JSON.") from exc
    if not isinstance(document, dict):
        raise ContractError("The dataset contract must be a JSON object.")
    validate_document("contract", document, "contract_schema_version", "Dataset contract")
    if canonical_sha256(document, "contract_sha256") != document["contract_sha256"]:
        raise ContractError("The dataset contract hash does not match its content.")
    if document["time"]["season_length"] != SEASON_BY_FREQUENCY[document["time"]["frequency"]]:
        raise ContractError("The season length does not match the declared frequency.")
    if document["horizon_periods"] >= document["time"]["season_length"]:
        raise ContractError("The horizon must be shorter than one season.")
    if document["contract_schema_version"] == "2.0":
        _check_v2(document)
    return DatasetContract(document)


def _check_contiguous(dates: pd.Series, frequency: str) -> None:
    problem = _contiguity_problem(dates, frequency)
    if problem:
        raise ContractError(problem)


def _contiguity_problem(dates: pd.Series, frequency: str) -> str | None:
    if dates.isna().any() or not dates.is_monotonic_increasing or dates.duplicated().any():
        return "Periods must be dated, strictly increasing and unique."
    if frequency == "weekly":
        gaps = dates.diff().dropna().dt.days
        if not (gaps == 7).all():
            return "Weekly periods must be contiguous (7-day steps)."
    else:
        months = dates.dt.year * 12 + dates.dt.month
        if not (months.diff().dropna() == 1).all():
            return "Monthly periods must be contiguous."
    return None


# --- contract schema 2.0: one generic, declared adapter ---------------------------------------------

def _issue(code: str, message: str, field: str | None = None) -> dict[str, Any]:
    return {"code": code, "message": message, **({"field": field} if field else {})}


def _read_mapped_file(contract: DatasetContract, role: str, source: Path, value_columns: list[str],
                      issues: list[dict[str, Any]]) -> pd.DataFrame | None:
    spec = contract.document["input"]["files"][role]
    try:
        raw = pd.read_csv(source, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError, pd.errors.ParserError, pd.errors.EmptyDataError):
        issues.append(_issue(f"{role}_unreadable", f"The {role} file is not a readable UTF-8 CSV."))
        return None
    raw.columns = [str(c).strip() for c in raw.columns]
    if raw.columns.duplicated().any():
        issues.append(_issue(f"{role}_duplicate_header", f"The {role} file has duplicate column headers."))
        return None
    geography, label = spec["geography"], spec["period_label"]
    required = [spec["period_start_column"], *value_columns, *(f["column"] for f in spec["filters"])]
    if geography:
        required.append(geography["column"])
    if label:
        required += [label["year_column"], label["period_column"]]
    missing = [c for c in dict.fromkeys(required) if c not in raw.columns]
    if missing:
        issues.append(_issue(f"{role}_missing_columns", f"The {role} file is missing the column(s): {', '.join(missing)}."))
        return None
    frame = raw.copy()
    for rule in spec["filters"]:
        frame = frame[frame[rule["column"]].str.strip() == rule["equals"]]
    if geography:
        values = frame[geography["column"]].str.strip()
        expected = str(contract.document["geography"]["id"])
        if geography["mode"] == "select_rows":
            frame = frame[values == expected]
        elif not (values == expected).all():
            issues.append(_issue("geography_mismatch", f"Every {role} row must belong to {expected}.", geography["column"]))
            return None
    if frame.empty:
        issues.append(_issue(f"{role}_no_rows", f"No {role} rows match the contract's place and filters."))
        return None
    dates = pd.to_datetime(frame[spec["period_start_column"]].str.strip(), format=spec["date_format"], errors="coerce")
    if dates.isna().any():
        issues.append(_issue(f"{role}_invalid_date", f"Every {role} row needs a date in the format YYYY-MM-DD.", spec["period_start_column"]))
        return None
    frame = frame.assign(period_start=dates.to_numpy())
    if label:
        years = pd.to_numeric(frame[label["year_column"]], errors="coerce")
        periods = pd.to_numeric(frame[label["period_column"]], errors="coerce")
        bad = years.isna() | periods.isna() | (periods != periods.round()) | (periods < 1) | (periods > label["maximum_period"])
        if bad.any():
            issues.append(_issue(f"{role}_invalid_period_label",
                                 f"{label['period_column']} must be a whole number from 1 to {label['maximum_period']}.",
                                 label["period_column"]))
            return None
    frame = frame.sort_values("period_start", kind="mergesort").reset_index(drop=True)
    problem = _contiguity_problem(frame["period_start"], contract.frequency)
    if problem:
        issues.append(_issue(f"{role}_periods_not_contiguous", f"{role.capitalize()} file: {problem}"))
        return None
    return frame


def read_mapped_dataset(contract: DatasetContract, sources: Mapping[str, Path]) -> tuple[pd.DataFrame | None, list[dict[str, Any]]]:
    """Read and check a dc-v2 dataset. Returns the normalized frame, or None with every problem found."""
    issues: list[dict[str, Any]] = []
    target = contract.target_column
    covariates = contract.covariates
    ranges = contract.document["input"]["value_ranges"]
    dengue = _read_mapped_file(contract, "dengue", Path(sources["dengue"]), [target], issues)
    climate = None
    if covariates:
        if "climate" not in sources:
            issues.append(_issue("climate_missing", "This contract needs a climate file."))
        else:
            climate = _read_mapped_file(contract, "climate", Path(sources["climate"]), covariates, issues)
    if dengue is None or (covariates and climate is None):
        return None, issues
    values = pd.to_numeric(dengue[target].str.strip(), errors="coerce")
    if values.isna().any() or (values < 0).any() or not np.allclose(values, np.round(values)):
        issues.append(_issue("target_not_count", "Case counts must be complete, whole and not negative.", target))
    result = pd.DataFrame({"period_start": dengue["period_start"], "target": values.astype(float)})
    if covariates and climate is not None:
        merged = result[["period_start"]].merge(climate[["period_start", *covariates]], on="period_start", how="left",
                                                validate="one_to_one")
        for column in covariates:
            numbers = pd.to_numeric(merged[column].astype(str).str.strip(), errors="coerce")
            if numbers.isna().any():
                issues.append(_issue("covariate_missing", f"{column} is missing for {int(numbers.isna().sum())} case period(s).", column))
                continue
            result[column] = numbers.astype(float).to_numpy()
    for column, bounds in ranges.items():
        if column not in result or result[column].isna().any():
            continue
        if "minimum" in bounds and (result[column] < bounds["minimum"]).any():
            issues.append(_issue("value_below_minimum", f"{column} must be at least {bounds['minimum']:g}.", column))
        if "maximum" in bounds and (result[column] > bounds["maximum"]).any():
            issues.append(_issue("value_above_maximum", f"{column} must be at most {bounds['maximum']:g}.", column))
    if issues:
        return None, issues
    return result.reset_index(drop=True), issues


def load_dataset(contract: DatasetContract, sources: Mapping[str, Path]) -> pd.DataFrame:
    """Return a frame with columns period_start, target and the declared covariates, in time order."""
    adapter = contract.document["input"]["adapter"]
    if adapter == "column_mapping":
        frame, issues = read_mapped_dataset(contract, sources)
        if frame is None:
            raise ContractError("; ".join(issue["message"] for issue in issues))
        return frame
    covariates = contract.covariates
    if adapter == "dengueops_canonical":  # frozen dc-v1 adapter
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
    elif adapter == "opendengue_v1_3":  # frozen dc-v1 adapter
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
