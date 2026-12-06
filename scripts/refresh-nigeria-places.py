#!/usr/bin/env python3
"""Download and normalise the licensed Nigeria populated-places extract.

Revision note: initial scheduled refresh enabled.

Source: GISGeeks / GeoNames cities500 Nigeria extract, CC BY 4.0.
The job refuses to publish a suspiciously small or unrecognised file.
"""
from __future__ import annotations

import csv
import io
import json
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SOURCE_URL = "https://gisgeeks.com/download/nigeria-populated-places/1.0.0/nigeria-populated-places.csv"
OUT = Path("data/nigeria-populated-places.json")
MIN_ROWS = 850


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (value or "").strip().lower())


def pick(row: dict[str, str], *names: str) -> str:
    lookup = {norm(k): (v or "").strip() for k, v in row.items() if k}
    for name in names:
        value = lookup.get(norm(name), "")
        if value:
            return value
    return ""


def main() -> None:
    request = urllib.request.Request(
        SOURCE_URL,
        headers={"User-Agent": "World-Law-Atlas-data-refresh/1.0"},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        raw = response.read()

    text = raw.decode("utf-8-sig")
    if not text.lstrip().startswith(("name,", '"name",', "geonameid,", '"geonameid",')):
        # Do not turn an HTML error page or an unrecognised response into legal/location data.
        first = text[:180].replace("\n", " ")
        raise RuntimeError(f"Unexpected CSV response: {first}")

    rows = list(csv.DictReader(io.StringIO(text)))
    if len(rows) < MIN_ROWS:
        raise RuntimeError(f"Expected at least {MIN_ROWS} records; received {len(rows)}")

    records = []
    for row in rows:
        name = pick(row, "name", "place_name", "populated_place")
        if not name:
            continue
        lat = pick(row, "lat", "latitude")
        lon = pick(row, "lon", "lng", "longitude")
        state_name = pick(row, "admin1_name", "state_name", "state", "admin1", "adm1_name")
        lga_name = pick(row, "admin2_name", "lga_name", "lga", "admin2", "adm2_name")
        population = pick(row, "population", "pop")
        records.append({
            "id": pick(row, "geonameid", "geoname_id", "id"),
            "name": name,
            "asciiName": pick(row, "asciiname", "ascii_name") or name,
            "state": state_name or None,
            "lga": lga_name or None,
            "featureCode": pick(row, "feature_code", "featurecode"),
            "population": int(population) if population.isdigit() else None,
            "lat": float(lat) if lat else None,
            "lon": float(lon) if lon else None,
            "modified": pick(row, "modified", "last_modified") or None,
        })

    if len(records) < MIN_ROWS:
        raise RuntimeError(f"Only {len(records)} valid named places after parsing; refusing to publish")

    # Preserve distinct populated places but remove exact duplicate source IDs / names.
    seen = set()
    unique = []
    for item in records:
        key = item["id"] or (norm(item["name"]), norm(item["state"] or ""), norm(item["lga"] or ""))
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)

    payload = {
        "country": "Nigeria",
        "dataset": "Nigeria Populated Places (GeoNames cities500)",
        "source": "GISGeeks, derived from GeoNames",
        "sourceUrl": "https://gisgeeks.com/datasets/nigeria-populated-places",
        "sourceVersion": "1.0.0",
        "sourceUpdated": "2026-11-14",
        "license": "CC-BY-4.0",
        "retrievedAt": datetime.now(timezone.utc).isoformat(),
        "threshold": "GeoNames cities500: populated places with population >= 500 and administrative seats",
        "count": len(unique),
        "records": unique,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {len(unique)} populated places to {OUT}")


if __name__ == "__main__":
    main()
