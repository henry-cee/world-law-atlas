#!/usr/bin/env python3
"""Build language-aware alternate-name shards for GeoNames place records.

GeoNames publishes alternateNamesV2 with language codes, preferred/short-name
flags and historical validity fields. The output is a separate search index:
it points to existing GeoNames IDs and does not create duplicate places.
"""
from __future__ import annotations

import datetime as dt
import gzip
import io
import json
import re
import sqlite3
import tempfile
import urllib.request
import zipfile
from pathlib import Path

try:
    import ijson
except ImportError as exc:
    raise SystemExit("Install ijson before running this importer: python -m pip install ijson") from exc

ROOT = Path(__file__).resolve().parents[1]
SOURCE_URL = "https://download.geonames.org/export/dump/alternateNamesV2.zip"
USER_AGENT = "WorldLawAtlas/1.0 (GeoNames alternate-name index; CC BY 4.0 attribution in repository)"
OUT_DIR = ROOT / "data" / "place-alias-search"
TIMEOUT = 180
BATCH_SIZE = 20000
LANGUAGE_RE = re.compile(r"^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})?$", re.IGNORECASE)
EXCLUDED_CODES = {"post", "iata", "icao", "faac", "abbr", "wkdt", "link"}


def ascii_name(value: str | None) -> str:
    import unicodedata
    if not value:
        return ""
    return unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")


def normalized(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", ascii_name(value).lower()).strip()


def search_bucket(value: str) -> str:
    key = normalized(value)
    if key:
        return key[:3].ljust(3, "_")
    import unicodedata
    native = unicodedata.normalize("NFKC", str(value or "")).casefold()
    chars = [char for char in native if char.isalnum()]
    return "u-" + "-".join(f"{ord(char):x}" for char in chars[:2]) if chars else "___"


def numeric_float(value):
    """Convert JSON/ijson numeric values, including Decimal, to SQLite-safe floats."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError, OverflowError):
        return None


def valid_language(language: str) -> bool:
    language = (language or "").strip()
    return bool(language and language.lower() not in EXCLUDED_CODES and LANGUAGE_RE.fullmatch(language))


def is_duplicate_name(primary: str, alternate: str) -> bool:
    return primary.strip().casefold() == alternate.strip().casefold()


def download_zip(path: Path) -> tuple[int, str | None]:
    request = urllib.request.Request(SOURCE_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response, path.open("wb") as output:
        last_modified = response.headers.get("Last-Modified")
        size = 0
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            size += len(chunk)
    if size < 10_000_000:
        raise RuntimeError(f"GeoNames alternateNamesV2 download is unexpectedly small: {size:,} bytes")
    return size, last_modified


def create_database(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(path)
    db.execute("PRAGMA journal_mode=OFF")
    db.execute("PRAGMA synchronous=OFF")
    db.execute("PRAGMA temp_store=FILE")
    db.execute("PRAGMA cache_size=-50000")
    db.execute("""
        CREATE TABLE places (
            geoid TEXT PRIMARY KEY, cc TEXT, name TEXT, ascii_name TEXT,
            fc TEXT, fcode TEXT, a1 TEXT, a1name TEXT, a2name TEXT,
            population INTEGER, lat REAL, lon REAL, historical INTEGER
        ) WITHOUT ROWID
    """)
    db.execute("""
        CREATE TABLE alias_source (
            alt_id TEXT PRIMARY KEY, geoid TEXT, language TEXT, alt_name TEXT,
            preferred INTEGER, short_name INTEGER, colloquial INTEGER,
            historic INTEGER, from_date TEXT, to_date TEXT, bucket TEXT
        ) WITHOUT ROWID
    """)
    db.execute("""
        CREATE TABLE aliases (
            bucket TEXT, alt_id TEXT, geoid TEXT, language TEXT, alt_name TEXT,
            preferred INTEGER, short_name INTEGER, colloquial INTEGER,
            historic INTEGER, from_date TEXT, to_date TEXT,
            primary_name TEXT, primary_ascii TEXT, cc TEXT, fc TEXT, fcode TEXT,
            a1 TEXT, a1name TEXT, a2name TEXT, population INTEGER,
            lat REAL, lon REAL,
            PRIMARY KEY (geoid, language, alt_name)
        ) WITHOUT ROWID
    """)
    return db


def load_primary_places(db: sqlite3.Connection) -> int:
    import gzip as gzip_module
    total = 0
    batch = []
    pack_files = sorted((ROOT / "data" / "places").glob("*.json.gz"))
    if len(pack_files) < 200:
        raise RuntimeError(f"Expected at least 200 GeoNames country packs; found {len(pack_files)}")
    for pack_path in pack_files:
        with gzip_module.open(pack_path, "rb") as source:
            for record in ijson.items(source, "records.item"):
                batch.append((
                    str(record.get("id", "")), pack_path.stem,
                    record.get("name") or "", record.get("asciiName") or "",
                    record.get("featureClass") or "", record.get("featureCode") or "",
                    record.get("admin1Code") or "", record.get("admin1Name") or "",
                    record.get("admin2Name") or "", record.get("population") or 0,
                    numeric_float(record.get("lat")), numeric_float(record.get("lon")), int(bool(record.get("historical"))),
                ))
                if len(batch) >= BATCH_SIZE:
                    db.executemany("INSERT OR REPLACE INTO places VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
                    total += len(batch)
                    batch.clear()
        print(f"Indexed primary GeoNames IDs from {pack_path.name}: {total:,} rows")
    if batch:
        db.executemany("INSERT OR REPLACE INTO places VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
        total += len(batch)
    db.commit()
    if total < 4_000_000:
        raise RuntimeError(f"Primary GeoNames lookup unexpectedly small: {total:,}")
    return total


def load_alternate_names(db: sqlite3.Connection, archive: Path) -> tuple[int, int]:
    names = 0
    matched = 0
    insert_batch = []
    with zipfile.ZipFile(archive) as zf:
        bad_member = zf.testzip()
        if bad_member:
            raise RuntimeError(f"GeoNames alternate-name archive failed CRC check: {bad_member}")
        txt_members = [name for name in zf.namelist() if name.lower().endswith(".txt")]
        if not txt_members:
            raise RuntimeError("GeoNames alternateNamesV2 ZIP contains no text data")
        member = next((name for name in txt_members if "alternatenamesv2" in name.lower()), txt_members[0])
        with zf.open(member, "r") as binary, io.TextIOWrapper(binary, encoding="utf-8", errors="replace", newline="") as source:
            for line in source:
                fields = line.rstrip("\n\r").split("\t")
                if len(fields) < 4:
                    continue
                alt_id, geoid, language, alt_name = fields[:4]
                language = language.strip()
                alt_name = alt_name.strip()
                if not geoid.isdigit() or not alt_name or not valid_language(language):
                    continue
                flags = (fields + [""] * 10)[:10]
                preferred = int(flags[4] == "1")
                short_name = int(flags[5] == "1")
                colloquial = int(flags[6] == "1")
                historic = int(flags[7] == "1")
                from_date, to_date = flags[8], flags[9]
                insert_batch.append((
                    alt_id, geoid, language, alt_name,
                    preferred, short_name, colloquial, historic,
                    from_date, to_date, search_bucket(alt_name),
                ))
                names += 1
                if len(insert_batch) >= BATCH_SIZE:
                    db.executemany("INSERT OR IGNORE INTO alias_source VALUES (?,?,?,?,?,?,?,?,?,?,?)", insert_batch)
                    insert_batch.clear()
                    if names % 500000 < BATCH_SIZE:
                        print(f"Read {names:,} language-tagged alternate names...")
            if insert_batch:
                db.executemany("INSERT OR IGNORE INTO alias_source VALUES (?,?,?,?,?,?,?,?,?,?,?)", insert_batch)
    db.commit()
    db.execute("CREATE INDEX idx_alias_source_geoid ON alias_source(geoid)")
    db.commit()
    db.execute("""
        INSERT OR IGNORE INTO aliases
        SELECT a.bucket, a.alt_id, a.geoid, a.language, a.alt_name,
               a.preferred, a.short_name, a.colloquial, a.historic,
               a.from_date, a.to_date, p.name, p.ascii_name, p.cc,
               p.fc, p.fcode, p.a1, p.a1name, p.a2name, p.population,
               p.lat, p.lon
        FROM alias_source a
        JOIN places p ON p.geoid = a.geoid
        WHERE lower(trim(a.alt_name)) <> lower(trim(p.name))
    """)
    db.commit()
    matched = db.execute("SELECT COUNT(*) FROM aliases").fetchone()[0]
    return names, matched


def index_primary_native_names(db: sqlite3.Connection) -> int:
    """Index a place's own local-script name when its ASCII transliteration differs."""
    cursor = db.execute(
        "SELECT geoid,name,ascii_name,cc,fc,fcode,a1,a1name,a2name,population,lat,lon "
        "FROM places WHERE name IS NOT NULL AND trim(name)<>''"
    )
    batch = []
    inserted = 0
    for row in cursor:
        geoid, name, ascii_value = row[0], row[1], row[2] or ""
        bucket = search_bucket(name)
        if not bucket.startswith("u-") or bucket == search_bucket(ascii_value):
            continue
        batch.append((
            bucket, "primary:" + str(geoid), str(geoid), "und", name,
            1, 0, 0, 0, None, None, name, ascii_value,
            row[3], row[4], row[5], row[6], row[7], row[8],
            row[9] or 0, numeric_float(row[10]), numeric_float(row[11]),
        ))
        if len(batch) >= BATCH_SIZE:
            before = db.total_changes
            db.executemany("INSERT OR IGNORE INTO aliases VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
            inserted += db.total_changes - before
            batch.clear()
    if batch:
        before = db.total_changes
        db.executemany("INSERT OR IGNORE INTO aliases VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
        inserted += db.total_changes - before
    db.commit()
    return inserted


def write_shards(db: sqlite3.Connection) -> tuple[int, int, int]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old_file in OUT_DIR.glob("*.json.gz"):
        old_file.unlink()
    cursor = db.execute("""
        SELECT bucket, alt_id, geoid, language, alt_name, preferred, short_name,
               colloquial, historic, from_date, to_date, primary_name, primary_ascii,
               cc, fc, fcode, a1, a1name, a2name, population, lat, lon
        FROM aliases
        ORDER BY bucket, lower(alt_name), geoid
    """)
    current_bucket = None
    raw_output = None
    gzip_output = None
    text_output = None
    shard_count = 0
    record_count = 0
    comma = False
    try:
        for row in cursor:
            bucket = row[0]
            if bucket != current_bucket:
                if text_output:
                    text_output.write("]")
                    text_output.close()
                    raw_output.close()
                current_bucket = bucket
                path = OUT_DIR / f"{bucket}.json.gz"
                raw_output = path.open("wb")
                gzip_output = gzip.GzipFile(filename="", mode="wb", fileobj=raw_output, mtime=0)
                text_output = io.TextIOWrapper(gzip_output, encoding="utf-8")
                text_output.write("[")
                shard_count += 1
                comma = False
            record = {
                "id": row[1], "geonameId": row[2], "language": row[3],
                "name": row[4], "asciiName": ascii_name(row[4]),
                "preferredName": bool(row[5]), "shortName": bool(row[6]),
                "colloquial": bool(row[7]), "historical": bool(row[8]),
                "from": row[9] or None, "to": row[10] or None,
                "primaryName": row[11], "primaryAsciiName": row[12],
                "countryCode": row[13], "featureClass": row[14],
                "featureCode": row[15], "admin1Code": row[16] or None,
                "admin1Name": row[17] or None, "admin2Name": row[18] or None,
                "population": row[19] or 0, "lat": row[20], "lon": row[21],
                "source": "GeoNames alternateNamesV2",
            }
            if comma:
                text_output.write(",")
            text_output.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")))
            comma = True
            record_count += 1
        if text_output:
            text_output.write("]")
            text_output.close()
            raw_output.close()
    finally:
        if text_output and not text_output.closed:
            text_output.close()
        if raw_output and not raw_output.closed:
            raw_output.close()
    languages = db.execute(
        "SELECT COUNT(DISTINCT language) FROM aliases WHERE language<>'und'"
    ).fetchone()[0]
    return record_count, shard_count, languages


def main() -> None:
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat()
    with tempfile.TemporaryDirectory(prefix="world-law-atlas-aliases-") as temp:
        temp_path = Path(temp)
        archive = temp_path / "alternateNamesV2.zip"
        database = temp_path / "aliases.sqlite"
        size, last_modified = download_zip(archive)
        print(f"Downloaded GeoNames alternateNamesV2.zip: {size:,} bytes, Last-Modified={last_modified}")
        db = create_database(database)
        try:
            primary_count = load_primary_places(db)
            source_rows, matched_rows = load_alternate_names(db, archive)
            if matched_rows < 500_000:
                raise RuntimeError(f"Alternate-name coverage too small: {matched_rows:,} matched names")
            primary_native_names = index_primary_native_names(db)
            search_records, shards, language_count = write_shards(db)
            if search_records < matched_rows or shards < 50 or language_count < 20:
                raise RuntimeError("Alternate-name shard validation failed")
            manifest = {
                "source": "GeoNames alternateNamesV2",
                "sourceURL": SOURCE_URL,
                "license": "CC-BY-4.0",
                "attribution": "GeoNames (www.geonames.org)",
                "retrievedAt": retrieved,
                "lastModified": last_modified,
                "archiveBytes": size,
                "primaryGeoNamesRecordsIndexed": primary_count,
                "languageTaggedSourceRows": source_rows,
                "matchedAlternateNames": matched_rows,
                "primaryNativeScriptNames": primary_native_names,
                "searchRecords": search_records,
                "matchedPlaceIDs": db.execute("SELECT COUNT(DISTINCT geoid) FROM aliases").fetchone()[0],
                "languageCount": language_count,
                "searchShardCount": shards,
                "scope": "Language-coded alternate names, preferred names, short names, colloquial names, and historic names linked to GeoNames place IDs.",
                "completeness": "Alternate-name coverage depends on GeoNames contributions and is not a guarantee that every local-language spelling is represented.",
            }
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
            print(
                f"Generated {search_records:,} alternate-name/native-name search records across {shards:,} shards "
                f"and {language_count:,} languages; added {primary_native_names:,} primary native-script names."
            )
        finally:
            db.close()


if __name__ == "__main__":
    main()
