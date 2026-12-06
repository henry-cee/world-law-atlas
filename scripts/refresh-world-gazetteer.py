#!/usr/bin/env python3
"""Build worldwide country place packs and prefix-search shards from GeoNames.

GeoNames allCountries.zip is the full daily worldwide gazetteer. This script
retains populated places (P), administrative divisions (A/ADM*), and named
localities (L/LCTY), then splits output into compressed country packs and
small search shards so mobile users load only what they need.

Source data is CC BY 4.0; attribution is embedded in every output manifest.
"""
from __future__ import annotations

import gzip
import json
import os
import re
import shutil
import sqlite3
import tempfile
import urllib.request
import unicodedata
import zipfile
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://download.geonames.org/export/dump/"
URLS = {
    "all": BASE + "allCountries.zip",
    "admin1": BASE + "admin1CodesASCII.txt",
    "admin2": BASE + "admin2Codes.txt",
    "admin5": BASE + "adminCode5.zip",
}
ROOT = Path("data")
PACK_DIR = ROOT / "places"
SEARCH_DIR = ROOT / "place-search"
ADMIN1_DIR = ROOT / "admin1"
ATTRIBUTION = "GeoNames geographical database (www.geonames.org), used under CC BY 4.0."
LICENSE = "CC-BY-4.0"
BATCH = 25000
GEO_COLUMN_COUNT = 19
GEO_INSERT_SQL = "INSERT OR REPLACE INTO geo VALUES (" + ",".join(["?"] * GEO_COLUMN_COUNT) + ")"


def download(url: str, destination: Path) -> None:
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "World-Law-Atlas/1.0 (GeoNames CC-BY-4.0 gazetteer refresh)"},
    )
    with urllib.request.urlopen(request, timeout=180) as response, destination.open("wb") as out:
        shutil.copyfileobj(response, out, length=1024 * 1024)


def ascii_key(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = value.encode("ascii", "ignore").decode("ascii").lower().strip()
    value = re.sub(r"[^a-z0-9]+", " ", value).strip()
    return value


def search_bucket(value: str) -> str:
    key = ascii_key(value)
    if key:
        return key[:3].ljust(3, "_")
    native = unicodedata.normalize("NFKC", value or "").casefold()
    chars = [char for char in native if char.isalnum()]
    return "u-" + "-".join(f"{ord(char):x}" for char in chars[:2]) if chars else "___"


def read_admin_table(path: Path, level: int) -> dict[tuple[str, ...], dict[str, str]]:
    result: dict[tuple[str, ...], dict[str, str]] = {}
    with path.open("r", encoding="utf-8") as source:
        for line in source:
            fields = line.rstrip("\n").split("\t")
            if len(fields) < 2:
                continue
            parts = fields[0].split(".")
            if len(parts) < level + 1:
                continue
            country_code = parts[0].upper()
            if len(country_code) != 2:
                continue
            code = parts[level]
            parent = parts[1] if level == 2 and len(parts) > 2 else ""
            key = (country_code, parent, code) if level == 2 else (country_code, code)
            result[key] = {
                "code": code,
                "name": fields[1],
                "asciiName": fields[2] if len(fields) > 2 else fields[1],
                "geonameId": fields[3] if len(fields) > 3 else None,
                "parentCode": parent or None,
            }
    return result


def read_admin5_codes(path: Path) -> dict[str, str]:
    result = {}
    with zipfile.ZipFile(path) as archive:
        text_name = next((name for name in archive.namelist() if name.endswith(".txt")), None)
        if not text_name:
            raise RuntimeError("GeoNames adminCode5.zip did not contain a text file")
        with archive.open(text_name) as raw, __import__("io").TextIOWrapper(raw, encoding="utf-8") as source:
            for line in source:
                fields = line.rstrip("\n").split("\t")
                if len(fields) >= 2 and fields[0] and fields[1]:
                    result[fields[0]] = fields[1]
    return result


def decode_geonames(row: list[str], admin1: dict, admin2: dict, admin5: dict):
    if len(row) < 19:
        return None
    geoname_id, name, ascii_name = row[0], row[1], row[2]
    lat, lon = row[4], row[5]
    feature_class, feature_code, cc = row[6], row[7], row[8].upper()
    a1, a2, a3, a4 = row[10], row[11], row[12], row[13]
    population, modified = row[14], row[18]
    if len(cc) != 2 or not cc.isalpha() or not name:
        return None

    # Keep all populated-place feature records, first-to-fourth order
    # administrative features, and explicitly named localities.
    keep = (
        feature_class == "P"
        or (feature_class == "A" and (feature_code.startswith("ADM") or feature_code in {"PCLI", "PCLD"}))
        or (feature_class == "L" and feature_code == "LCTY")
    )
    if not keep:
        return None

    a1rec = admin1.get((cc, a1), {})
    a2rec = admin2.get((cc, a1, a2), {})
    a5 = admin5.get(geoname_id, "")
    historical = (
        feature_code.endswith("H")
        or feature_code in {"PPLQ", "PPLW", "PPLCH", "PCLH"}
    )
    return (
        cc, geoname_id, name, ascii_name or name, feature_class, feature_code,
        a1 or "", a1rec.get("name", ""), a2 or "", a2rec.get("name", ""),
        a3 or "", a4 or "", a5 or "",
        int(population) if population.isdigit() else 0,
        float(lat) if lat else None, float(lon) if lon else None,
        int(historical), ascii_key(ascii_name or name),
    )


def row_object(row):
    """Convert the decoded GeoNames tuple to the public record shape."""
    return {
        "id": row[1], "name": row[2], "asciiName": row[3],
        "featureClass": row[4], "featureCode": row[5],
        "admin1Code": row[6] or None, "admin1Name": row[7] or None,
        "admin2Code": row[8] or None, "admin2Name": row[9] or None,
        "admin3Code": row[10] or None, "admin4Code": row[11] or None,
        "admin5Code": row[12] or None,
        "population": row[13] or None, "lat": row[14], "lon": row[15],
        "historical": bool(row[16]),
    }


def full_admin_code(parent: str | None, child: str | None) -> str:
    """Return a stable dotted code path for a child division."""
    return ".".join(part for part in (parent, child) if part)


def write_json_gzip(path: Path, writer) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=7, mtime=0) as zipped:
            import io
            text = io.TextIOWrapper(zipped, encoding="utf-8", write_through=True)
            writer(text)
            text.flush()
            text.detach()


def main() -> None:
    started = datetime.now(timezone.utc)
    ROOT.mkdir(exist_ok=True)
    PACK_DIR.mkdir(parents=True, exist_ok=True)
    SEARCH_DIR.mkdir(parents=True, exist_ok=True)
    ADMIN1_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="atlas-geonames-") as temp_name:
        temp = Path(temp_name)
        all_zip, a1_path, a2_path, a5_path = temp / "allCountries.zip", temp / "admin1.txt", temp / "admin2.txt", temp / "adminCode5.zip"
        print("Downloading GeoNames full worldwide gazetteer...")
        download(URLS["all"], all_zip)
        download(URLS["admin1"], a1_path)
        download(URLS["admin2"], a2_path)
        download(URLS["admin5"], a5_path)
        admin1 = read_admin_table(a1_path, 1)
        admin2 = read_admin_table(a2_path, 2)
        admin5 = read_admin5_codes(a5_path)

        db_path = temp / "places.sqlite"
        db = sqlite3.connect(db_path)
        db.execute("""
            CREATE TABLE geo (
                cc TEXT NOT NULL, geoid TEXT PRIMARY KEY, name TEXT NOT NULL,
                ascii_name TEXT NOT NULL, fc TEXT NOT NULL, fcode TEXT NOT NULL,
                a1 TEXT, a1name TEXT, a2 TEXT, a2name TEXT, a3 TEXT, a4 TEXT, a5 TEXT,
                population INTEGER, lat REAL, lon REAL, historical INTEGER,
                search_key TEXT NOT NULL, bucket TEXT NOT NULL
            )
        """)
        db.execute("CREATE INDEX geo_country ON geo(cc, fc, a1, a2, search_key)")
        db.execute("CREATE INDEX geo_bucket ON geo(bucket, search_key)")
        batch = []
        with zipfile.ZipFile(all_zip) as archive:
            txt_name = next((n for n in archive.namelist() if n.endswith(".txt")), None)
            if not txt_name:
                raise RuntimeError("GeoNames allCountries.zip has no TXT data file")
            with archive.open(txt_name) as raw, __import__("io").TextIOWrapper(raw, encoding="utf-8") as source:
                for line_number, line in enumerate(source, 1):
                    fields = line.rstrip("\n").split("\t")
                    item = decode_geonames(fields, admin1, admin2, admin5)
                    if not item:
                        continue
                    if len(item) + 1 != GEO_COLUMN_COUNT:
                        raise RuntimeError(
                            f"Decoded GeoNames row has {len(item) + 1} columns; expected {GEO_COLUMN_COUNT}"
                        )
                    bucket = search_bucket(item[3] or item[2])
                    batch.append((*item, bucket))
                    if len(batch) >= BATCH:
                        db.executemany(GEO_INSERT_SQL, batch)
                        db.commit()
                        batch.clear()
                    if line_number % 1000000 == 0:
                        print(f"Scanned {line_number:,} source rows...")
        if batch:
            db.executemany(GEO_INSERT_SQL, batch)
            db.commit()
        total = db.execute("SELECT COUNT(*) FROM geo").fetchone()[0]
        place_count = db.execute("SELECT COUNT(*) FROM geo WHERE fc='P'").fetchone()[0]
        geo_countries = [x[0] for x in db.execute("SELECT DISTINCT cc FROM geo ORDER BY cc")]
        jurisdiction_file = ROOT / "world-jurisdictions.json"
        jurisdiction_codes = set()
        if jurisdiction_file.exists():
            directory = json.loads(jurisdiction_file.read_text(encoding="utf-8"))
            jurisdiction_codes = {
                str(item.get("alpha2", "")).upper()
                for item in directory
                if isinstance(item, dict) and len(str(item.get("alpha2", ""))) == 2
            }
        # Generate a pack for every country/area shown by the app, even if GeoNames
        # currently has no matching records. This prevents country-page pack 404s.
        countries = sorted(set(geo_countries) | jurisdiction_codes)
        if place_count < 4000000 or len(geo_countries) < 180:
            raise RuntimeError(
                f"Gazetteer validation failed: {place_count} populated places across "
                f"{len(geo_countries)} GeoNames country codes"
            )

        # Rebuild generated assets only after source download and row-count validation pass.
        for directory in (PACK_DIR, SEARCH_DIR, ADMIN1_DIR):
            for old_file in directory.glob("*.json.gz"):
                old_file.unlink()

        division_totals = {str(level): 0 for level in range(1, 6)}
        countries_with_divisions = {str(level): 0 for level in range(1, 6)}
        for cc in countries:
            divisions = []
            for code, name, ascii_name, geoid in sorted(
                [(k[1], v["name"], v["asciiName"], v["geonameId"])
                 for k, v in admin1.items() if k[0] == cc],
                key=lambda x: x[1].casefold()
            ):
                divisions.append({"level": 1, "code": code, "name": name, "asciiName": ascii_name, "geonameId": geoid})
            for code, name, ascii_name, geoid, parent in sorted(
                [(k[2], v["name"], v["asciiName"], v["geonameId"], v["parentCode"])
                 for k, v in admin2.items() if k[0] == cc],
                key=lambda x: x[1].casefold()
            ):
                divisions.append({
                    "level": 2,
                    "code": full_admin_code(parent, code),
                    "shortCode": code,
                    "name": name,
                    "asciiName": ascii_name,
                    "geonameId": geoid,
                    "parentCode": parent
                })

            # GeoNames stores admin3 and admin4 codes directly in allCountries.
            # Their official names are the corresponding ADM3 / ADM4 feature rows.
            for level, feature_code, code_index in ((3, "ADM3", 5), (4, "ADM4", 6)):
                cursor = db.execute(
                    "SELECT geoid,name,ascii_name,a1,a2,a3,a4 FROM geo "
                    "WHERE cc=? AND fc='A' AND fcode=? ORDER BY search_key,geoid",
                    (cc, feature_code)
                )
                for geoid, name, ascii_name, a1, a2, a3, a4 in cursor:
                    codes = [a1, a2, a3, a4]
                    own_code = codes[level - 1]
                    if not own_code:
                        continue
                    full_code = ".".join(x for x in codes[:level] if x)
                    parent_code = ".".join(x for x in codes[:level - 1] if x)
                    if not full_code or not parent_code:
                        continue
                    divisions.append({
                        "level": level,
                        "code": full_code,
                        "shortCode": own_code,
                        "name": name,
                        "asciiName": ascii_name,
                        "geonameId": geoid,
                        "parentCode": parent_code
                    })

            # ADM5 is supplied separately in GeoNames adminCode5.zip.
            cursor = db.execute(
                "SELECT geoid,name,ascii_name,a1,a2,a3,a4,a5 FROM geo "
                "WHERE cc=? AND fc='A' AND fcode='ADM5' ORDER BY search_key,geoid",
                (cc,)
            )
            for geoid, name, ascii_name, a1, a2, a3, a4, a5 in cursor:
                codes = [a1, a2, a3, a4, a5]
                if not a5:
                    continue
                full_code = ".".join(x for x in codes[:5] if x)
                parent_code = ".".join(x for x in codes[:4] if x)
                if not full_code or not parent_code:
                    continue
                divisions.append({
                    "level": 5,
                    "code": full_code,
                    "shortCode": a5,
                    "name": name,
                    "asciiName": ascii_name,
                    "geonameId": geoid,
                    "parentCode": parent_code
                })

            divisions.sort(key=lambda d: (d["level"], d.get("parentCode", ""), d["name"].casefold()))
            for level in range(1, 6):
                level_count = sum(1 for division in divisions if division["level"] == level)
                division_totals[str(level)] += level_count
                if level_count:
                    countries_with_divisions[str(level)] += 1

            admin1_counts = db.execute(
                "SELECT SUM(CASE WHEN fc='P' AND historical=0 THEN 1 ELSE 0 END), "
                "SUM(CASE WHEN fc='L' AND fcode='LCTY' AND historical=0 THEN 1 ELSE 0 END), "
                "COUNT(*) FROM geo WHERE cc=?",
                (cc,)
            ).fetchone()
            admin1_payload = {
                "countryCode": cc,
                "source": "GeoNames administrative level 1 index",
                "license": LICENSE,
                "attribution": ATTRIBUTION,
                "retrievedAt": started.isoformat(),
                "divisionCount": sum(1 for d in divisions if d["level"] == 1),
                "populatedPlaces": admin1_counts[0] or 0,
                "localities": admin1_counts[1] or 0,
                "recordCount": admin1_counts[2] or 0,
                "divisions": [d for d in divisions if d["level"] == 1],
            }
            def admin1_writer(out, payload=admin1_payload):
                out.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
            write_json_gzip(ADMIN1_DIR / f"{cc}.json.gz", admin1_writer)

            def pack_writer(out, cc=cc, divisions=divisions):
                header = {
                    "countryCode": cc, "source": "GeoNames full gazetteer",
                    "license": LICENSE, "attribution": ATTRIBUTION,
                    "retrievedAt": started.isoformat(), "divisions": divisions,
                    "records": []
                }
                out.write(json.dumps({k:v for k,v in header.items() if k != "records"}, ensure_ascii=False, separators=(",", ":"))[:-1])
                out.write(',"records":[')
                cursor = db.execute(
                    "SELECT geoid,name,ascii_name,fc,fcode,a1,a1name,a2,a2name,a3,a4,a5,population,lat,lon,historical "
                    "FROM geo WHERE cc=? ORDER BY fc,fcode,a1,a2,search_key,geoid", (cc,)
                )
                first = True
                for row in cursor:
                    # Keep the record compact; admin codes and names are retained for hierarchy routing.
                    rec = {
                        "id": row[0], "name": row[1], "asciiName": row[2],
                        "featureClass": row[3], "featureCode": row[4],
                        "admin1Code": row[5] or None, "admin1Name": row[6] or None,
                        "admin2Code": row[7] or None, "admin2Name": row[8] or None,
                        "admin3Code": row[9] or None, "admin4Code": row[10] or None, "admin5Code": row[11] or None,
                        "population": row[12] or None, "lat": row[13], "lon": row[14],
                        "historical": bool(row[15])
                    }
                    if not first: out.write(",")
                    out.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")))
                    first = False
                out.write("]}")

            write_json_gzip(PACK_DIR / f"{cc}.json.gz", pack_writer)

        shard_counts = {}
        # Iterate the real prefixes present in the database.
        # The previous one-character loop generated zero files for 2-char buckets.
        buckets = [row[0] for row in db.execute("SELECT DISTINCT bucket FROM geo ORDER BY bucket")]
        for bucket in buckets:
            count = db.execute("SELECT COUNT(*) FROM geo WHERE bucket=?", (bucket,)).fetchone()[0]
            if not count:
                continue
            shard_counts[bucket] = count
            def shard_writer(out, bucket=bucket):
                out.write("[")
                cursor = db.execute(
                    "SELECT geoid,name,ascii_name,cc,fc,fcode,a1,a1name,a2,a2name,a3,a4,a5,population,lat,lon,historical "
                    "FROM geo WHERE bucket=? ORDER BY search_key,geoid", (bucket,)
                )
                first = True
                for row in cursor:
                    rec = {
                        "id": row[0], "name": row[1], "asciiName": row[2],
                        "countryCode": row[3], "featureClass": row[4], "featureCode": row[5],
                        "admin1Code": row[6] or None, "admin1Name": row[7] or None,
                        "admin2Code": row[8] or None, "admin2Name": row[9] or None,
                        "admin3Code": row[10] or None, "admin4Code": row[11] or None, "admin5Code": row[12] or None,
                        "population": row[13] or None, "lat": row[14], "lon": row[15],
                        "historical": bool(row[16])
                    }
                    if not first: out.write(",")
                    out.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")))
                    first = False
                out.write("]")
            write_json_gzip(SEARCH_DIR / f"{bucket}.json.gz", shard_writer)

        admin1_manifest = {
            "source": "GeoNames administrative level 1 index",
            "license": LICENSE,
            "attribution": ATTRIBUTION,
            "retrievedAt": started.isoformat(),
            "countryPacks": len(countries),
            "countriesWithFirstLevelDivisions": countries_with_divisions["1"],
            "divisionCount": division_totals["1"],
        }
        (ADMIN1_DIR / "manifest.json").write_text(
            json.dumps(admin1_manifest, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        manifest = {
            "source": "GeoNames allCountries.zip",
            "sourceUrl": "https://download.geonames.org/export/dump/",
            "license": LICENSE,
            "attribution": ATTRIBUTION,
            "retrievedAt": started.isoformat(),
            "scope": "All GeoNames populated-place features (P), administrative divisions (selected A/ADM*), and named localities (L/LCTY).",
            "completeness": "GeoNames is a community gazetteer and does not warrant completeness. This is a broad global index, not a guarantee that every settlement on Earth is represented.",
            "records": total,
            "populatedPlaces": place_count,
            "countryCodes": len(geo_countries),
            "countryPacks": len(countries),
            "admin1IndexCountryPacks": len(countries),
            "directoryCountries": len(jurisdiction_codes),
            "administrativeDivisionsByLevel": division_totals,
            "countriesWithAdministrativeLevel": countries_with_divisions,
            "searchShards": shard_counts
        }
        (SEARCH_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        db.close()
        print(f"Built {total:,} global location records; {place_count:,} populated places; {len(countries)} country codes.")
        print(f"Generated {len(countries)} country packs, including {len(jurisdiction_codes)} directory countries, and {len(shard_counts)} global search shards.")
        print("Administrative divisions by level: " + json.dumps(division_totals, sort_keys=True))


if __name__ == "__main__":
    main()
