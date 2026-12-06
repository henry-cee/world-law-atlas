#!/usr/bin/env python3
"""Import a pinned, licensed Countries States Cities Database release.

The source dataset is kept separate from GeoNames and geoBoundaries because
it is an ODbL database with additional source-specific notices. The importer
retains identifiers, native names, translations, official hierarchy fields,
source version, and the original notice files.
"""
from __future__ import annotations

import datetime as dt
import gzip
import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "dr5hn/countries-states-cities-database"
API_RELEASES = f"https://api.github.com/repos/{UPSTREAM}/releases?per_page=50"
RAW_BASE = f"https://raw.githubusercontent.com/{UPSTREAM}"
FALLBACK_EXPORT_TAG = "v6.3.0-export.1"
PACK_DIR = ROOT / "data" / "csc"
SEARCH_DIR = ROOT / "data" / "csc-search"
NOTICE_DIR = PACK_DIR / "notices"
USER_AGENT = "WorldLawAtlas/1.0 (open geographic index; source attribution in data/csc/README.md)"
TIMEOUT = 120
RETRIES = 4
INDEX_COUNT_KEYS = {"state": "states", "county": "counties", "city": "cities"}
MINIMUMS = {"states": 5000, "counties": 13000, "cities": 160000, "countries": 220}
NOTICE_ASSETS = (
    "NOTICE-SOURCES.txt",
    "NOTICE-4-72-Clausula-Licencia-Abierta.txt",
    "NOTICE-Unicode-3.0.txt",
    "NOTICE-pc_rebuild_7-distribution-notices.txt",
    "NOTICE-Posti-postal-code-terms.txt",
)


def request_bytes(url: str) -> bytes:
    last_error = None
    for attempt in range(RETRIES):
        try:
            request = urllib.request.Request(
                url,
                headers={"User-Agent": USER_AGENT, "Accept": "application/json, application/octet-stream"},
            )
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return response.read()
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError) as exc:
            last_error = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code == 404:
                raise
            if attempt + 1 < RETRIES:
                time.sleep(min(2 ** attempt, 12))
    raise RuntimeError(f"Download failed: {url}: {last_error}")


def request_json(url: str):
    return json.loads(request_bytes(url).decode("utf-8"))


def load_gzip_json(url: str):
    try:
        raw = gzip.decompress(request_bytes(url))
        return json.loads(raw.decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Invalid compressed JSON source: {url}: {exc}") from exc


def select_export_release() -> dict:
    try:
        releases = request_json(API_RELEASES)
        if not isinstance(releases, list):
            raise RuntimeError("GitHub releases API did not return a list")
        candidates = []
        for release in releases:
            tag = str(release.get("tag_name", ""))
            if release.get("draft") or release.get("prerelease"):
                continue
            if not re.fullmatch(r"v\d+\.\d+\.\d+-export\.\d+", tag):
                continue
            assets = {asset.get("name"): asset for asset in release.get("assets", [])}
            if {"json-cities.json.gz", "json-counties.json.gz"}.issubset(assets):
                candidates.append((str(release.get("published_at", "")), release, assets))
        if candidates:
            _, release, assets = max(candidates, key=lambda row: row[0])
            return {"release": release, "assets": assets}
    except Exception as exc:
        print(f"Release discovery unavailable; using pinned fallback {FALLBACK_EXPORT_TAG}: {exc}")

    fallback = request_json(
        f"https://api.github.com/repos/{UPSTREAM}/releases/tags/{FALLBACK_EXPORT_TAG}"
    )
    assets = {asset.get("name"): asset for asset in fallback.get("assets", [])}
    if not {"json-cities.json.gz", "json-counties.json.gz"}.issubset(assets):
        raise RuntimeError(f"Pinned release {FALLBACK_EXPORT_TAG} lacks required city/county exports")
    return {"release": fallback, "assets": assets}


def clean_string(value) -> str | None:
    if value is None:
        return None
    value = str(value).strip()
    return value or None


def integer_or_none(value):
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def number_or_none(value):
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def ascii_name(value: str | None) -> str:
    if not value:
        return ""
    return unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")


def normalized(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", ascii_name(value).lower()).strip()


def search_bucket(value: str) -> str:
    key = normalized(value)
    if key:
        return key[:3].ljust(3, "_")
    native = unicodedata.normalize("NFKC", str(value or "")).casefold()
    chars = [char for char in native if char.isalnum()]
    return "u-" + "-".join(f"{ord(char):x}" for char in chars[:2]) if chars else "___"


def native_search_buckets(row: dict) -> set[str]:
    """Return additional buckets for supplied native names and translations."""
    primary_bucket = search_bucket(row.get("name") or "")
    candidates = [row.get("native")]
    translations = row.get("translations") or {}
    if isinstance(translations, dict):
        candidates.extend(translations.values())
    return {
        search_bucket(str(value))
        for value in candidates
        if value and search_bucket(str(value)) != primary_bucket
    }


def needs_native_search_shard(row: dict) -> bool:
    return bool(native_search_buckets(row))


def clean_translations(value) -> dict:
    if not isinstance(value, dict):
        return {}
    return {
        str(language): str(name).strip()
        for language, name in value.items()
        if name is not None and str(name).strip()
    }


def normalize_state(row: dict) -> dict:
    return {
        "id": integer_or_none(row.get("id")),
        "name": clean_string(row.get("name")) or "Unnamed administrative division",
        "countryCode": (clean_string(row.get("country_code")) or "").upper(),
        "stateCode": clean_string(row.get("iso2")),
        "iso3166_2": clean_string(row.get("iso3166_2")),
        "fipsCode": clean_string(row.get("fips_code")),
        "type": clean_string(row.get("type")),
        "typeLocal": clean_string(row.get("type_local")),
        "level": integer_or_none(row.get("level")),
        "parentId": integer_or_none(row.get("parent_id")),
        "native": clean_string(row.get("native")),
        "latitude": number_or_none(row.get("latitude")),
        "longitude": number_or_none(row.get("longitude")),
        "timezone": clean_string(row.get("timezone")),
        "population": integer_or_none(row.get("population")),
        "translations": clean_translations(row.get("translations")),
        "wikiDataId": clean_string(row.get("wikiDataId")),
    }


def normalize_county(row: dict, state_by_id: dict[int, dict]) -> dict:
    state = state_by_id.get(integer_or_none(row.get("state_id")))
    state_list = row.get("states") if isinstance(row.get("states"), list) else []
    return {
        "id": integer_or_none(row.get("id")),
        "name": clean_string(row.get("name")) or "Unnamed county-level division",
        "countryCode": (clean_string(row.get("country_code")) or "").upper(),
        "stateId": integer_or_none(row.get("state_id")),
        "stateCode": clean_string(row.get("state_code")),
        "stateName": state.get("name") if state else None,
        "states": [
            {"stateId": integer_or_none(item.get("state_id")), "stateCode": clean_string(item.get("state_code"))}
            for item in state_list if isinstance(item, dict)
        ],
        "type": clean_string(row.get("type")),
        "typeLocal": clean_string(row.get("type_local")),
        "level": integer_or_none(row.get("level")),
        "parentId": integer_or_none(row.get("parent_id")),
        "native": clean_string(row.get("native")),
        "latitude": number_or_none(row.get("latitude")),
        "longitude": number_or_none(row.get("longitude")),
        "timezone": clean_string(row.get("timezone")),
        "population": integer_or_none(row.get("population")),
        "translations": clean_translations(row.get("translations")),
        "wikiDataId": clean_string(row.get("wikiDataId")),
    }


def normalize_city(row: dict, state_by_id: dict[int, dict], county_by_id: dict[int, dict]) -> dict:
    state = state_by_id.get(integer_or_none(row.get("state_id")))
    county = county_by_id.get(integer_or_none(row.get("county_id")))
    return {
        "id": integer_or_none(row.get("id")),
        "name": clean_string(row.get("name")) or "Unnamed place",
        "countryCode": (clean_string(row.get("country_code")) or "").upper(),
        "stateId": integer_or_none(row.get("state_id")),
        "stateCode": clean_string(row.get("state_code")),
        "stateName": state.get("name") if state else None,
        "countyId": integer_or_none(row.get("county_id")),
        "countyName": county.get("name") if county else None,
        "type": clean_string(row.get("type")),
        "typeLocal": clean_string(row.get("type_local")),
        "level": integer_or_none(row.get("level")),
        "parentId": integer_or_none(row.get("parent_id")),
        "native": clean_string(row.get("native")),
        "latitude": number_or_none(row.get("latitude")),
        "longitude": number_or_none(row.get("longitude")),
        "timezone": clean_string(row.get("timezone")),
        "population": integer_or_none(row.get("population")),
        "translations": clean_translations(row.get("translations")),
        "wikiDataId": clean_string(row.get("wikiDataId")),
    }


def make_search_record(record: dict, record_type: str, version: str) -> dict:
    name = record["name"]
    translations = record.get("translations") or {}
    keys = " ".join(
        str(value) for value in (
            record.get("native"),
            record.get("typeLocal"),
            record.get("stateName"),
            record.get("countyName"),
            *translations.values(),
        ) if value
    )
    result = {
        "id": record["id"],
        "name": name,
        "asciiName": ascii_name(name),
        "native": record.get("native"),
        "keys": keys,
        "countryCode": record["countryCode"],
        "recordType": record_type,
        "source": "Countries States Cities Database",
        "sourceVersion": version,
        "level": record.get("level"),
        "parentId": record.get("parentId"),
        "population": record.get("population") or 0,
    }
    if record_type == "state":
        result.update({
            "stateCode": record.get("stateCode"),
            "iso3166_2": record.get("iso3166_2"),
            "type": record.get("type"),
        })
    elif record_type == "county":
        result.update({
            "stateId": record.get("stateId"),
            "stateCode": record.get("stateCode"),
            "stateName": record.get("stateName"),
            "type": record.get("type"),
            "typeLocal": record.get("typeLocal"),
        })
    else:
        result.update({
            "stateId": record.get("stateId"),
            "stateCode": record.get("stateCode"),
            "stateName": record.get("stateName"),
            "countyId": record.get("countyId"),
            "countyName": record.get("countyName"),
            "type": record.get("type"),
            "typeLocal": record.get("typeLocal"),
            "latitude": record.get("latitude"),
            "longitude": record.get("longitude"),
            "timezone": record.get("timezone"),
            "native": record.get("native"),
            "wikiDataId": record.get("wikiDataId"),
        })
    return result



def build_search_shards(normalized_states, normalized_counties, normalized_cities, release_version):
    """Build CSC search shards and return numeric counters for the manifest."""
    search_shards = defaultdict(list)
    native_shard_records = 0
    index_counts = {"states": 0, "counties": 0, "cities": 0}
    for record_type, rows in (
        ("state", normalized_states),
        ("county", normalized_counties),
        ("city", normalized_cities),
    ):
        for row in rows:
            record = make_search_record(row, record_type, release_version)
            primary_bucket = search_bucket(row["name"])
            buckets = {primary_bucket} | native_search_buckets(row)
            for bucket in buckets:
                search_shards[bucket].append(record)
            if buckets - {primary_bucket}:
                native_shard_records += 1
            index_counts[INDEX_COUNT_KEYS[record_type]] += 1
    search_shards.setdefault("___", [])
    return search_shards, index_counts, native_shard_records


def write_gzip_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with path.open("wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as output:
            output.write(payload)


def main() -> None:
    selected = select_export_release()
    release = selected["release"]
    assets = selected["assets"]
    export_tag = release["tag_name"]
    source_tag = export_tag.split("-export.", 1)[0]
    release_version = export_tag

    print(f"Using {UPSTREAM} {export_tag} (source tag {source_tag})")
    base_asset = f"https://github.com/{UPSTREAM}/releases/download/{export_tag}"
    cities_url = assets["json-cities.json.gz"]["browser_download_url"]
    counties_url = assets["json-counties.json.gz"]["browser_download_url"]
    states_url = f"{RAW_BASE}/{source_tag}/contributions/states/states.json"

    states_raw = request_json(states_url)
    counties_raw = load_gzip_json(counties_url)
    cities_raw = load_gzip_json(cities_url)
    if not all(isinstance(rows, list) for rows in (states_raw, counties_raw, cities_raw)):
        raise RuntimeError("CSC state, county and city exports must each be JSON arrays")

    state_by_id = {
        integer_or_none(row.get("id")): row for row in states_raw
        if isinstance(row, dict) and integer_or_none(row.get("id")) is not None
    }
    normalized_states = [normalize_state(row) for row in states_raw if isinstance(row, dict)]
    normalized_state_by_id = {
        row["id"]: row for row in normalized_states if row["id"] is not None
    }
    normalized_counties = [
        normalize_county(row, normalized_state_by_id)
        for row in counties_raw if isinstance(row, dict)
    ]
    county_by_id = {
        row["id"]: row for row in normalized_counties if row["id"] is not None
    }
    normalized_cities = [
        normalize_city(row, normalized_state_by_id, county_by_id)
        for row in cities_raw if isinstance(row, dict)
    ]

    counts = {
        "states": len(normalized_states),
        "counties": len(normalized_counties),
        "cities": len(normalized_cities),
        "countries": len({
            row["countryCode"]
            for row in normalized_states + normalized_counties + normalized_cities
            if row["countryCode"]
        }),
    }
    for key, minimum in MINIMUMS.items():
        if counts[key] < minimum:
            raise RuntimeError(f"CSC {key} export too small: {counts[key]:,} (expected at least {minimum:,})")

    # Use the app's existing country directory for stable alpha-2 pack coverage.
    directory = json.loads((ROOT / "data" / "world-jurisdictions.json").read_text(encoding="utf-8"))
    country_codes = {
        str(item.get("alpha2", "")).upper()
        for item in directory
        if isinstance(item, dict) and len(str(item.get("alpha2", ""))) == 2
    }
    country_codes |= {
        row["countryCode"] for row in normalized_states + normalized_counties + normalized_cities
        if row["countryCode"]
    }

    state_by_country = defaultdict(list)
    county_by_country = defaultdict(list)
    city_by_country = defaultdict(list)
    for row in normalized_states:
        if row["countryCode"]:
            state_by_country[row["countryCode"]].append(row)
    for row in normalized_counties:
        if row["countryCode"]:
            county_by_country[row["countryCode"]].append(row)
    for row in normalized_cities:
        if row["countryCode"]:
            city_by_country[row["countryCode"]].append(row)

    search_shards, index_counts, native_shard_records = build_search_shards(
        normalized_states, normalized_counties, normalized_cities, release_version
    )

    for code in sorted(country_codes):
        pack = {
            "source": "Countries States Cities Database",
            "sourceVersion": release_version,
            "license": "ODbL-1.0",
            "countryCode": code,
            "states": sorted(state_by_country.get(code, []), key=lambda row: (row.get("level") or 99, row["name"].casefold(), row.get("id") or 0)),
            "counties": sorted(county_by_country.get(code, []), key=lambda row: (row.get("level") or 99, row["name"].casefold(), row.get("id") or 0)),
            "cities": sorted(city_by_country.get(code, []), key=lambda row: (row["name"].casefold(), row.get("id") or 0)),
        }
        write_gzip_json(PACK_DIR / f"{code}.json.gz", pack)

    for bucket, records in search_shards.items():
        records.sort(key=lambda row: (row["name"].casefold(), row["countryCode"], row["recordType"], row["id"] or 0))
        write_gzip_json(SEARCH_DIR / f"{bucket}.json.gz", records)

    # Preserve the exact upstream licence and accompanying source notices.
    NOTICE_DIR.mkdir(parents=True, exist_ok=True)
    (NOTICE_DIR / "LICENSE-ODbL-1.0.txt").write_bytes(
        request_bytes("https://raw.githubusercontent.com/" + UPSTREAM + "/" + source_tag + "/LICENSE")
    )
    for notice_name in NOTICE_ASSETS:
        asset = assets.get(notice_name)
        if asset:
            (NOTICE_DIR / notice_name).write_bytes(request_bytes(asset["browser_download_url"]))
    readme = f"""# Countries States Cities Database snapshot

Source: https://github.com/{UPSTREAM}
Export release: {export_tag}
Source tag: {source_tag}
Licence: Open Database License 1.0 (ODbL 1.0)
Licence text: https://opendatacommons.org/licenses/odbl/1-0/

Contains information from Countries States Cities Database, which is made available under the Open Database License (ODbL).
https://github.com/{UPSTREAM}

This is a separately stored source collection. Its extracted state, county and city packs and search shards are a derived database and are offered under ODbL 1.0. The full machine-readable country packs and the method used to derive them are provided in this repository under data/csc/ and scripts/refresh-csc-gazetteer.py.

The upstream NOTICE-SOURCES.txt and all accompanying notice assets supplied with the export are preserved under data/csc/notices/. They identify the source-specific credits, licences, and reuse conditions. Those notices must accompany redistribution. Some upstream source entries have reuse conditions or outstanding rights-review notes; this project does not claim that those underlying source conditions disappear by applying ODbL to the database. Consult the preserved source notice before reusing particular records.

Changes by World Law Atlas: fields are normalised for the app, records are partitioned by country, search shards are generated, and source version metadata is added. Original IDs, administrative levels, parent IDs, native names, translations, population, coordinates, and timezone fields are retained where supplied.
"""
    (PACK_DIR / "README.md").write_text(readme, encoding="utf-8")

    manifest = {
        "source": UPSTREAM,
        "releaseVersion": release_version,
        "sourceTag": source_tag,
        "publishedAt": release.get("published_at"),
        "retrievedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "license": "ODbL-1.0",
        "counts": counts,
        "indexedRecords": index_counts,
        "countryPacks": len(country_codes),
        "searchShardCount": len(search_shards),
        "nativeNameSearchRecords": native_shard_records,
        "scope": "Country, state/subnational unit, intermediate county-level administrative unit, municipality, city, town, locality and other place records as classified by the source.",
        "completeness": "Source coverage and classification vary by jurisdiction. This collection supplements GeoNames and geoBoundaries; it does not prove that every locality or administrative unit exists in the source.",
        "notices": sorted(path.name for path in NOTICE_DIR.iterdir() if path.is_file()),
        "changes": "Normalised, partitioned by country, and search-indexed; original upstream IDs and supplied hierarchy fields retained.",
    }
    (SEARCH_DIR / "manifest.json").parent.mkdir(parents=True, exist_ok=True)
    (SEARCH_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"CSC {release_version}: {counts['states']:,} states/subnational units, "
        f"{counts['counties']:,} intermediate units, {counts['cities']:,} cities/localities; "
        f"{len(country_codes):,} country packs, {len(search_shards):,} search shards."
    )


if __name__ == "__main__":
    main()
