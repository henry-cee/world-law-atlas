#!/usr/bin/env python3
"""Offline regression tests for the geoBoundaries administrative importer."""
from __future__ import annotations

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).with_name("refresh-geoboundaries.py")
SPEC = importlib.util.spec_from_file_location("refresh_geoboundaries", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Unable to load geoBoundaries importer")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def main() -> None:
    sample = {
        "type": "FeatureCollection",
        "features": [
            {"type": "Feature", "properties": {
                "shapeID": "USA-ADM1-B1", "shapeName": "California",
                "shapeISO": "US-CA", "shapeGroup": "USA", "shapeType": "ADM 1"
            }, "geometry": None},
            {"type": "Feature", "properties": {
                "shapeID": "USA-ADM1-B2", "shapeName": "New York",
                "shapeISO": "US-NY", "shapeGroup": "USA", "shapeType": "ADM 1"
            }, "geometry": None},
            {"type": "Feature", "properties": {
                "shapeID": "USA-ADM1-B3", "shapeName": "None",
                "shapeISO": "", "shapeGroup": "USA", "shapeType": "ADM 1"
            }, "geometry": None},
        ],
    }
    units = MODULE.extract_units(sample, 1)
    assert len(units) == 2
    assert units[0]["name"] == "California"
    assert units[0]["iso"] == "US-CA"
    assert units[0]["level"] == 1
    assert MODULE.search_bucket("New York") == "new"
    assert MODULE.search_bucket("Москва") == "u-43c-43e"
    assert MODULE.ascii_name("São Paulo") == "Sao Paulo"
    print("PASS: GeoJSON feature extraction, unit IDs, names, native-script shard, and search buckets")


if __name__ == "__main__":
    main()
