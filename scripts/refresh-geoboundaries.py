#!/usr/bin/env python3
"""Refresh named administrative units from the geoBoundaries gbOpen API.

Only feature names and identifiers are stored; polygon geometry is not copied.
Per-layer source, year, and original licence metadata are retained.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
import gzip
import json
import re
import time
import unicodedata
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = "https://www.geoboundaries.org/api/current/gbOpen/ALL/ADM{level}/"
USER_AGENT = "WorldLawAtlas/1.0 (open geographic index; contact via repository issues)"
LEVELS = (1, 2, 3, 4, 5)
WORKERS = 5
TIMEOUT = 90
PACK_DIR = ROOT / "data" / "admin-boundaries"
SEARCH_DIR = ROOT / "data" / "admin-search"


def request_json(url: str, attempts: int = 4):
    last_error = None
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(
                url,
                headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
            )
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
            last_error = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code == 404:
                raise
            if attempt + 1 < attempts:
                time.sleep(min(2 ** attempt, 12))
    raise RuntimeError(f"Unable to retrieve JSON from {url}: {last_error}")


def clean_text(value) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if text.casefold() in {"", "none", "null", "nan", "n/a", "na"}:
        return ""
    return text


def ascii_name(value: str) -> str:
    return unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")


def search_bucket(value: str) -> str:
    ascii_value = ascii_name(value).lower()
    key = re.sub(r"[^a-z0-9]+", " ", ascii_value).strip()
    if key:
        return key[:3].ljust(3, "_")
    native = unicodedata.normalize("NFKC", value or "").casefold()
    chars = [char for char in native if char.isalnum()]
    return "u-" + "-".join(f"{ord(char):x}" for char in chars[:2]) if chars else "___"


def extract_units(geojson: dict, level: int) -> list[dict]:
    features = geojson.get("features") if isinstance(geojson, dict) else None
    if not isinstance(features, list):
        raise ValueError("geoBoundaries download is not a GeoJSON FeatureCollection")
    units = []
    seen = set()
    name_keys = (
        "shapeName", "name", "NAME", "NAME_1", "NAME_2", "NAME_3",
        "NAME_4", "NAME_5", "admin", "shapeName_en",
    )
    for feature in features:
        props = feature.get("properties") if isinstance(feature, dict) else None
        if not isinstance(props, dict):
            continue
        name = ""
        for key in name_keys:
            name = clean_text(props.get(key))
            if name:
                break
        if not name:
            continue
        shape_id = clean_text(props.get("shapeID"))
        shape_iso = clean_text(props.get("shapeISO"))
        unit_id = shape_id or shape_iso or f"ADM{level}:{name}"
        if unit_id in seen:
            continue
        seen.add(unit_id)
        units.append({
            "id": unit_id,
            "name": name,
            "asciiName": ascii_name(name),
            "iso": shape_iso or None,
            "level": level,
        })
    units.sort(key=lambda unit: (unit["name"].casefold(), unit["id"]))
    return units


def download_layer(item: dict, alpha3_to_alpha2: dict[str, str], level: int):
    iso3 = clean_text(item.get("boundaryISO")).upper()
    alpha2 = alpha3_to_alpha2.get(iso3)
    if not alpha2:
        return {"unmatchedISO3": iso3 or "UNKNOWN", "layer": None, "units": []}

    url = clean_text(item.get("simplifiedGeometryGeoJSON")) or clean_text(item.get("gjDownloadURL"))
    if not url.startswith("https://"):
        return {"unmatchedISO3": None, "layer": None, "units": [], "failed": item.get("boundaryID", iso3)}
    collection = request_json(url)
    units = extract_units(collection, level)
    layer = {
        "boundaryID": clean_text(item.get("boundaryID")),
        "countryISO3": iso3,
        "countryName": clean_text(item.get("boundaryName")),
        "level": level,
        "boundaryType": clean_text(item.get("boundaryType")) or f"ADM{level}",
        "boundaryCanonical": clean_text(item.get("boundaryCanonical")) or None,
        "boundaryYearRepresented": clean_text(item.get("boundaryYearRepresented")) or None,
        "boundarySource": clean_text(item.get("boundarySource")) or None,
        "boundarySourceURL": clean_text(item.get("boundarySourceURL")) or None,
        "boundaryLicense": clean_text(item.get("boundaryLicense")) or "Not stated by source",
        "licenseDetail": clean_text(item.get("licenseDetail")) or None,
        "licenseSource": clean_text(item.get("licenseSource")) or None,
        "sourceDataUpdateDate": clean_text(item.get("sourceDataUpdateDate")) or None,
        "buildDate": clean_text(item.get("buildDate")) or None,
        "unitCountReported": clean_text(item.get("admUnitCount")) or None,
        "metadataURL": f"https://www.geoboundaries.org/api/current/gbOpen/{iso3}/ADM{level}/",
        "units": units,
    }
    return {"alpha2": alpha2, "layer": layer, "units": units, "unmatchedISO3": None}


def write_gzip_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with path.open("wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as target:
            target.write(payload)


def main() -> None:
    directory_path = ROOT / "data" / "world-jurisdictions.json"
    directory = json.loads(directory_path.read_text(encoding="utf-8"))
    alpha3_to_alpha2 = {
        clean_text(country.get("alpha3")).upper(): clean_text(country.get("alpha2")).upper()
        for country in directory
        if clean_text(country.get("alpha3")) and clean_text(country.get("alpha2"))
    }
    alpha2_to_name = {
        clean_text(country.get("alpha2")).upper(): clean_text(country.get("name"))
        for country in directory
        if clean_text(country.get("alpha2"))
    }
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat()
    metadata_records = []
    for level in LEVELS:
        url = API.format(level=level)
        try:
            response = request_json(url)
        except urllib.error.HTTPError as exc:
            if exc.code == 404 and level > 1:
                print(f"ADM{level}: source returned no layer catalogue; skipped")
                continue
            raise
        if isinstance(response, dict):
            response = [response]
        if not isinstance(response, list):
            raise RuntimeError(f"Unexpected geoBoundaries response for ADM{level}")
        for item in response:
            if isinstance(item, dict):
                metadata_records.append((level, item))
        print(f"ADM{level}: {len(response):,} boundary layers listed")

    if not metadata_records:
        raise RuntimeError("geoBoundaries returned no administrative-boundary metadata")

    by_country = {
        code: {
            "countryCode": code,
            "countryName": alpha2_to_name.get(code, code),
            "source": "geoBoundaries gbOpen",
            "retrievedAt": retrieved,
            "layers": [],
        }
        for code in alpha2_to_name
    }
    search_shards = defaultdict(list)
    layer_counts = {str(level): 0 for level in LEVELS}
    unit_counts = {str(level): 0 for level in LEVELS}
    country_counts = {str(level): set() for level in LEVELS}
    unmatched = set()
    failed = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as executor:
        futures = {
            executor.submit(download_layer, item, alpha3_to_alpha2, level): (level, item)
            for level, item in metadata_records
        }
        completed = 0
        for future in concurrent.futures.as_completed(futures):
            level, item = futures[future]
            completed += 1
            try:
                result = future.result()
            except Exception as exc:
                failed.append({
                    "boundaryID": clean_text(item.get("boundaryID")),
                    "level": level,
                    "reason": str(exc)[:240],
                })
                continue
            if result.get("unmatchedISO3"):
                unmatched.add(result["unmatchedISO3"])
                continue
            layer = result.get("layer")
            if not layer:
                if result.get("failed"):
                    failed.append({"boundaryID": result["failed"], "level": level, "reason": "No download URL"})
                continue
            alpha2 = result["alpha2"]
            by_country[alpha2]["layers"].append(layer)
            layer_counts[str(level)] += 1
            unit_counts[str(level)] += len(layer["units"])
            country_counts[str(level)].add(alpha2)
            for unit in layer["units"]:
                search_shards[search_bucket(unit["name"])].append({
                    "id": unit["id"],
                    "name": unit["name"],
                    "asciiName": unit["asciiName"],
                    "countryCode": alpha2,
                    "featureClass": "A",
                    "featureCode": f"ADM{level}",
                    "adminLevel": level,
                    "admin1Code": (unit["iso"] or f"GB:{unit['id']}") if level == 1 else None,
                    "admin1Name": unit["name"] if level == 1 else None,
                    "population": 0,
                    "source": "geoBoundaries gbOpen",
                    "boundaryID": layer["boundaryID"],
                    "boundaryCanonical": layer["boundaryCanonical"],
                    "boundaryLicense": layer["boundaryLicense"],
                    "boundarySource": layer["boundarySource"],
                    "boundarySourceURL": layer["boundarySourceURL"],
                    "boundaryYearRepresented": layer["boundaryYearRepresented"],
                    "boundaryType": layer["boundaryType"],
                })
            if completed % 25 == 0:
                print(f"Processed {completed:,}/{len(futures):,} boundary layers...")

    # Keep all directory entries addressable, even where geoBoundaries has no layer.
    for code, pack in by_country.items():
        pack["layers"].sort(key=lambda layer: (layer["level"], layer["boundaryID"]))
        write_gzip_json(PACK_DIR / f"{code}.json.gz", pack)

    # An empty native-script shard prevents missing-file requests for names with no ASCII form.
    search_shards.setdefault("___", [])
    for bucket, records in search_shards.items():
        records.sort(key=lambda row: (row["name"].casefold(), row["countryCode"], row["id"]))
        write_gzip_json(SEARCH_DIR / f"{bucket}.json.gz", records)

    total_units = sum(unit_counts.values())
    if layer_counts["1"] < 100 or unit_counts["1"] < 1000 or total_units < 5000:
        raise RuntimeError(
            "geoBoundaries output failed minimum coverage checks: "
            f"{layer_counts['1']} ADM1 layers, {unit_counts['1']} ADM1 units, {total_units} units total"
        )

    manifest = {
        "source": "geoBoundaries gbOpen current API",
        "api": "https://www.geoboundaries.org/api/current/gbOpen/ALL/ADM{level}/",
        "retrievedAt": retrieved,
        "countryPacks": len(by_country),
        "metadataRecords": len(metadata_records),
        "layersByLevel": layer_counts,
        "countriesByLevel": {level: len(codes) for level, codes in country_counts.items()},
        "unitsByLevel": unit_counts,
        "countriesWithAnyLayer": len({code for codes in country_counts.values() for code in codes}),
        "searchShardCount": len(search_shards),
        "unmatchedISO3": sorted(code for code in unmatched if code),
        "failedLayers": failed,
        "licensePolicy": "Original boundaryLicense, licenseDetail and licenseSource are retained per layer; licences are not homogenised.",
        "attribution": "geoBoundaries (William & Mary geoLab); primary sources are recorded per boundary layer.",
        "scope": "Named administrative units from available ADM1 through ADM5 gbOpen layers. Polygon geometry is not stored.",
        "completeness": "Coverage varies by country and administrative level. The source catalogue is not a complete inventory of every local jurisdiction.",
    }
    (SEARCH_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"Built {len(by_country):,} country packs; {sum(layer_counts.values()):,} layers; "
        f"{total_units:,} named administrative units; {len(search_shards):,} search shards."
    )
    print("Layers by level: " + json.dumps(layer_counts, sort_keys=True))
    print(f"Failed layer downloads: {len(failed)}; unmatched ISO3 codes: {len(unmatched)}")


if __name__ == "__main__":
    main()
