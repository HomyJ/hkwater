#!/usr/bin/env python3
"""Fetch official Hong Kong reservoir and rainfall data into the website JSON files."""

from __future__ import annotations

import csv
import http.client
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "client" / "public" / "data"
STORAGE_OUTPUT = DATA_DIR / "individual-storage.json"
RAINFALL_OUTPUT = DATA_DIR / "daily-rainfall-hko.json"

STORAGE_DATASET_URL = (
    "https://data.gov.hk/tc-data/dataset/"
    "hk-wsd-wsd2-storage-position-individual-reservoir-bi-weekly"
)
RAINFALL_CSV_URL = (
    "https://data.weather.gov.hk/weatherAPI/cis/csvfile/"
    "HKO/ALL/daily_HKO_RF_ALL.csv"
)
USER_AGENT = "hk-water-data-updater/1.0 (+https://github.com/HomyJ/hkwater)"


class LinkParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "a":
            return
        href = dict(attrs).get("href")
        if href:
            self.links.append(href)


def download(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                if response.status != 200:
                    raise RuntimeError(f"HTTP {response.status} while downloading {url}")
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code == 404:
                raise
            if attempt == 3:
                raise
            print(f"  retrying HTTP {error.code} ({attempt + 1}/3): {url}")
        except (urllib.error.URLError, http.client.RemoteDisconnected, TimeoutError) as error:
            if attempt == 3:
                raise
            print(f"  retrying network error ({attempt + 1}/3): {url} ({error})")
        time.sleep(2**attempt)
    raise RuntimeError(f"Download failed: {url}")


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    temporary.replace(path)


def parse_storage_csv(raw: bytes, source_url: str) -> dict:
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp950")
    rows = list(csv.reader(io.StringIO(text)))
    if len(rows) < 2:
        raise ValueError(f"Storage CSV has no data: {source_url}")

    match = re.search(r"_(\d{8})_tc\.csv$", source_url)
    if not match:
        raise ValueError(f"Cannot determine storage date from {source_url}")
    compact_date = match.group(1)
    record_date = f"{compact_date[:4]}-{compact_date[4:6]}-{compact_date[6:]}"

    values = []
    for row in rows[1:]:
        if len(row) < 3 or not row[0].strip() or row[0].strip().startswith("總計"):
            continue
        try:
            storage = float(row[1].strip().replace("%", ""))
            full_text = row[2].strip().replace("%", "")
            full = float(full_text) if full_text else None
        except ValueError as exc:
            raise ValueError(f"Invalid storage row in {source_url}: {row}") from exc
        values.append({"name": row[0].strip(), "storage": storage, "full": full})

    if not values:
        raise ValueError(f"Storage CSV has no reservoir rows: {source_url}")
    return {"date": record_date, "rows": values}


def fetch_storage() -> list[dict]:
    page = download(STORAGE_DATASET_URL).decode("utf-8", errors="replace")
    parser = LinkParser()
    parser.feed(page)
    pattern = re.compile(
        r"storage_position_of_individual_impounding_reservoirs_\d{8}_tc\.csv$"
    )
    urls = sorted({urljoin(STORAGE_DATASET_URL, link) for link in parser.links if pattern.search(link)})
    if not urls:
        raise RuntimeError("No official WSD storage CSV links found")

    records = []
    for url in urls:
        try:
            records.append(parse_storage_csv(download(url), url))
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            print(f"  skipping unavailable historical file: {url}")
    records.sort(key=lambda item: item["date"])
    if len(records) < 2 or records[-1]["date"] < "2019-01-01":
        raise RuntimeError("WSD storage data validation failed")
    return records


def fetch_rainfall() -> list[dict]:
    text = download(RAINFALL_CSV_URL).decode("utf-8-sig")
    rows = list(csv.reader(io.StringIO(text)))
    records = []
    for row in rows:
        if len(row) < 5 or not row[0].strip().isdigit():
            continue
        value = row[3].strip()
        if value == "***":
            continue
        year, month, day = (int(row[0]), int(row[1]), int(row[2]))
        try:
            record_date = date(year, month, day).isoformat()
            rain = 0.0 if value.lower() == "trace" else float(value)
        except (ValueError, TypeError) as exc:
            raise ValueError(f"Invalid rainfall row: {row}") from exc
        records.append({"date": record_date, "rain": rain, "quality": row[4].strip() or None})

    records.sort(key=lambda item: item["date"])
    if len(records) < 10000 or records[-1]["date"] < "2020-01-01":
        raise RuntimeError("HKO rainfall data validation failed")
    return records


def main() -> int:
    print("Fetching official WSD storage history…")
    storage = fetch_storage()
    print(f"  {len(storage)} snapshots; latest {storage[-1]['date']}")
    print("Fetching official HKO daily rainfall history…")
    rainfall = fetch_rainfall()
    print(f"  {len(rainfall)} days; latest {rainfall[-1]['date']}")

    write_json(STORAGE_OUTPUT, storage)
    write_json(RAINFALL_OUTPUT, rainfall)
    print(f"Updated {STORAGE_OUTPUT}")
    print(f"Updated {RAINFALL_OUTPUT}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise
