#!/usr/bin/env python3
"""Refresh Nigeria's populated-place index from the GeoNames daily export.

GeoNames data is published under CC BY 4.0; this script filters cities500.zip
to Nigeria and joins administrative area names from GeoNames code tables.
"""
from __future__ import annotations

import io
import json
import re
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://download.geonames.org/export/dump/"
URLS = {
    "cities": BASE + "cities500.zip",
    "admin1": BASE + "admin1CodesASCII.txt",
    "admin2": BASE + "admin2Codes.txt",
}
OUT = Path("data/nigeria-populated-places.json")
MIN_ROWS = 400


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (value or "").strip().lower())


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "World-Law-Atlas/1.0 (GeoNames CC-BY-4.0 data refresh)"})
    with urllib.request.urlopen(req, timeout=90) as response:
        return response.read()


def code_table(text: str) -> dict[str, str]:
    table = {}
    for line in text.splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            table[parts[0]] = parts[1]
    return table


def main() -> None:
    admin1 = code_table(download(URLS["admin1"]).decode("utf-8"))
    admin2 = code_table(download(URLS["admin2"]).decode("utf-8"))
    archive = zipfile.ZipFile(io.BytesIO(download(URLS["cities"])))
    source_name = next((n for n in archive.namelist() if n.endswith(".txt")), None)
    if not source_name:
        raise RuntimeError("GeoNames cities500 archive did not contain a text extract")

    # Read Nigeria's 37 state-level entities from our already-verified admin hierarchy.
    hierarchy = json.loads(Path("data/nigeria-administrative-divisions.json").read_text(encoding="utf-8"))
    states = hierarchy["states"]
    state_lookup = {}
    for item in states:
        state_lookup[norm(item["name"])] = item["name"]
        state_lookup[norm(item["name"].replace(" State", ""))] = item["name"]
    state_lookup[norm("FCT")] = "Federal Capital Territory"
    state_lookup[norm("Abuja Federal Capital Territory")] = "Federal Capital Territory"

    records = []
    with archive.open(source_name) as stream:
        for raw in io.TextIOWrapper(stream, encoding="utf-8"):
            fields = raw.rstrip("\n").split("\t")
            if len(fields) < 19:
                continue
            geoname_id, name, ascii_name = fields[0], fields[1], fields[2]
            lat, lon = fields[4], fields[5]
            feature_class, feature_code, country_code = fields[6], fields[7], fields[8]
            admin1_code, admin2_code = fields[10], fields[11]
            population, modified = fields[14], fields[18]
            if country_code != "NG" or feature_class != "P" or not name:
                continue
            admin1_key = "NG." + admin1_code if admin1_code else ""
            admin2_key = admin1_key + "." + admin2_code if admin1_key and admin2_code else ""
            raw_state = admin1.get(admin1_key, "")
            # GeoNames often appends "State"; use the canonical app label.
            stripped_state = re.sub(" +State$", "", raw_state, flags=re.IGNORECASE).strip()
            state_name = state_lookup.get(norm(stripped_state)) or state_lookup.get(norm(raw_state))
            if not state_name and norm(raw_state) in {"fct", "federal capital territory"}:
                state_name = "Federal Capital Territory"
            if not state_name:
                state_name = raw_state or None
            raw_lga = admin2.get(admin2_key, "") if admin2_key else ""
            if state_name and raw_lga:
                state_record = next((s for s in states if s["name"] == state_name), None)
                if state_record:
                    match = next((l["name"] for l in state_record["lgas"] if norm(l["name"]) == norm(raw_lga)), None)
                    lga_name = match or raw_lga
                else:
                    lga_name = raw_lga
            else:
                lga_name = raw_lga or None
            records.append({
                "id": geoname_id,
                "name": name,
                "asciiName": ascii_name or name,
                "state": state_name,
                "admin1Code": admin1_code or None,
                "lga": lga_name,
                "admin2Code": admin2_code or None,
                "featureCode": feature_code,
                "population": int(population) if population.isdigit() and int(population) > 0 else None,
                "lat": float(lat) if lat else None,
                "lon": float(lon) if lon else None,
                "modified": modified or None,
            })

    if len(records) < MIN_ROWS:
        raise RuntimeError(f"Expected at least {MIN_ROWS} Nigerian populated-place records; received {len(records)}")
    records.sort(key=lambda x: (x["state"] or "ZZZ", -(x["population"] or 0), x["name"].casefold()))

    payload = {
        "country": "Nigeria",
        "dataset": "GeoNames cities500 populated places",
        "source": "GeoNames geographical database",
        "sourceUrl": "https://www.geonames.org/",
        "downloadFiles": ["cities500.zip", "admin1CodesASCII.txt", "admin2Codes.txt"],
        "license": "CC-BY-4.0",
        "attribution": "GeoNames geographical database (www.geonames.org), used under CC BY 4.0.",
        "retrievedAt": datetime.now(timezone.utc).isoformat(),
        "coverage": "GeoNames cities500 extract: populated places with population >= 500 and administrative seats",
        "count": len(records),
        "records": records,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {len(records)} GeoNames populated places for Nigeria to {OUT}")


if __name__ == "__main__":
    main()

# GeoNames refresh runner: enabled on main branch changes. Retry uses rebase before push.
