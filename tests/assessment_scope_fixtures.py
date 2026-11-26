"""Contract fixtures only; these generated values are not empirical DGHS evidence."""
import csv
import io
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def division_upload(row_count=None, *, missing_compilation_deaths=False):
    """Exercise mixed primary/compilation provenance using existing test values."""
    outputs = []
    for filename in ("dengue_cases.csv", "climate_data.csv"):
        rows = list(csv.DictReader(io.StringIO((ROOT / "data" / filename).read_text(encoding="utf-8"))))
        if row_count is not None:
            rows = [dict(rows[index % len(rows)]) for index in range(row_count)]
        for index, row in enumerate(rows):
            year, week = 2022 + index // 52, index % 52 + 1
            row.update(epi_year=str(year), epi_week=str(week), date_start=date.fromisocalendar(year, week, 1).isoformat(),
                       geography_level="division", geography_id="BGD-DHAKA-DIVISION", geography_name="Dhaka Division")
            if filename == "dengue_cases.csv":
                row["city"] = "Dhaka Division"
                row["source_type"] = "official_surveillance_secondary_compilation" if year <= 2023 else "official_surveillance"
                if missing_compilation_deaths and year <= 2023:
                    row["deaths"] = ""
                    row["deaths_data_status"] = "not_available"
            else:
                row["source_type"] = "satellite_reanalysis"
                row["aggregation_method"] = "daily_to_iso_week_sum_rain_mean_temp_humidity"
        output = io.StringIO(newline="")
        writer = csv.DictWriter(output, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        outputs.append(output.getvalue().encode("utf-8"))
    return tuple(outputs)


def replace_row(data, column, value, index=0):
    rows = list(csv.DictReader(io.StringIO(data.decode("utf-8"))))
    rows[index][column] = value
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode("utf-8")
