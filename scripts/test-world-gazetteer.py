#!/usr/bin/env python3
"""Fast regression tests for the global GeoNames gazetteer importer."""
from __future__ import annotations

import importlib.util
import sqlite3
from pathlib import Path

SCRIPT = Path(__file__).with_name("refresh-world-gazetteer.py")
SPEC = importlib.util.spec_from_file_location("refresh_world_gazetteer", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Unable to load the gazetteer importer")
GAZETTEER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(GAZETTEER)


def main() -> None:
    assert GAZETTEER.GEO_COLUMN_COUNT == 19
    assert GAZETTEER.GEO_INSERT_SQL.count("?") == GAZETTEER.GEO_COLUMN_COUNT

    source_row = [
        "123456", "Example Place", "Example Place", "", "5.10", "7.20",
        "P", "PPL", "NG", "", "01", "002", "003", "004", "1250",
        "", "", "", "2026-12-06",
    ]
    decoded = GAZETTEER.decode_geonames(
        source_row, admin1={}, admin2={}, admin5={"123456": "005"}
    )
    assert decoded is not None
    assert len(decoded) + 1 == GAZETTEER.GEO_COLUMN_COUNT

    record = GAZETTEER.row_object(decoded)
    assert record["admin5Code"] == "005"
    assert record["population"] == 1250
    assert record["lat"] == 5.10
    assert record["lon"] == 7.20

    assert GAZETTEER.full_admin_code("01", "002") == "01.002"
    assert GAZETTEER.full_admin_code("01.002", "003") == "01.002.003"
    assert GAZETTEER.search_bucket("São Paulo") == "sao"
    assert GAZETTEER.search_bucket("東京") == "u-6771-4eac"
    assert GAZETTEER.search_bucket("Москва") == "u-43c-43e"

    # GeoNames admin2 rows are keyed as (country, parent ADM1, child ADM2).
    # Verify the child component, not the parent component, becomes the suffix.
    import tempfile
    with tempfile.TemporaryDirectory() as temp_dir:
        admin2_file = Path(temp_dir) / "admin2Codes.txt"
        admin2_file.write_text("US.CA.001\tLos Angeles County\tLos Angeles County\t12345\n", encoding="utf-8")
        admin2 = GAZETTEER.read_admin_table(admin2_file, level=2)
        row = admin2[("US", "CA", "001")]
        assert GAZETTEER.full_admin_code(row["parentCode"], row["code"]) == "CA.001"
        assert row["parentCode"] == "CA"
        assert row["code"] == "001"

    db = sqlite3.connect(":memory:")
    db.execute("""
        CREATE TABLE geo (
            cc TEXT, geoid TEXT, name TEXT, ascii_name TEXT, fc TEXT, fcode TEXT,
            a1 TEXT, a1name TEXT, a2 TEXT, a2name TEXT, a3 TEXT, a4 TEXT, a5 TEXT,
            population INTEGER, lat REAL, lon REAL, historical INTEGER,
            search_key TEXT, bucket TEXT
        )
    """)
    db.executemany(GAZETTEER.GEO_INSERT_SQL, [(*decoded, "exa")])
    assert db.execute("SELECT COUNT(*) FROM geo").fetchone()[0] == 1
    saved = db.execute("SELECT a5,population,lat,lon FROM geo").fetchone()
    assert saved == ("005", 1250, 5.10, 7.20)
    db.close()
    print("PASS: 19-column insert, ADM5 mapping, record indexing and hierarchical codes")


if __name__ == "__main__":
    main()
