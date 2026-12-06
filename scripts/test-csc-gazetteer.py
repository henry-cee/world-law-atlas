#!/usr/bin/env python3
"""Offline tests for the CSC ODbL geographic-source importer."""
from __future__ import annotations

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).with_name("refresh-csc-gazetteer.py")
SPEC = importlib.util.spec_from_file_location("refresh_csc_gazetteer", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Unable to load CSC importer")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def main() -> None:
    raw_state = {
        "id": 10, "name": "Abia", "country_code": "NG", "iso2": "AB",
        "iso3166_2": "NG-AB", "type": "state", "level": 1,
        "parent_id": None, "native": "Abia", "latitude": "5.45",
        "longitude": "7.52", "translations": {"ar": "أبيا"},
    }
    state = MODULE.normalize_state(raw_state)
    assert state["id"] == 10
    assert state["stateCode"] == "AB"
    assert state["iso3166_2"] == "NG-AB"
    assert state["countryCode"] == "NG"
    state_map = {10: state}

    raw_county = {
        "id": 20, "name": "Example County", "country_code": "NG",
        "state_id": 10, "state_code": "AB", "type": "administrative district",
        "type_local": "local", "level": 2, "parent_id": None,
        "latitude": "5.4", "longitude": "7.5",
    }
    county = MODULE.normalize_county(raw_county, state_map)
    assert county["stateName"] == "Abia"

    raw_city = {
        "id": 30, "name": "Example Town", "country_code": "NG",
        "state_id": 10, "state_code": "AB", "county_id": 20,
        "type": "town", "level": 3, "parent_id": None,
        "latitude": "5.4", "longitude": "7.5", "population": 1000,
        "native": "Example Town", "translations": {"ar": "بلدة"},
    }
    city = MODULE.normalize_city(raw_city, state_map, {20: county})
    assert city["stateName"] == "Abia"
    assert city["countyName"] == "Example County"
    assert city["population"] == 1000

    indexed = MODULE.make_search_record(city, "city", "v6.3.0-export.1")
    assert MODULE.INDEX_COUNT_KEYS == {"state": "states", "county": "counties", "city": "cities"}
    assert indexed["source"] == "Countries States Cities Database"
    assert indexed["recordType"] == "city"
    assert indexed["stateName"] == "Abia"
    assert "بلدة" in indexed["keys"]
    assert MODULE.search_bucket("Abia") == "abi"
    assert MODULE.search_bucket("東京") == "u-6771-4eac"
    assert MODULE.needs_native_search_shard({
        "name": "Example Town",
        "native": None,
        "translations": {"zh": "东京"},
    })
    assert MODULE.search_bucket("东京") in MODULE.native_search_buckets({
        "name": "Example Town",
        "native": None,
        "translations": {"zh": "东京"},
    })
    assert not MODULE.needs_native_search_shard({
        "name": "東京",
        "native": "東京",
        "translations": {},
    })

    shards, counts, native_records = MODULE.build_search_shards([], [], [city], "test")
    assert isinstance(native_records, int)
    assert native_records == 1
    assert counts == {"states": 0, "counties": 0, "cities": 1}
    native_bucket = MODULE.search_bucket("بلدة")
    assert any(row["id"] == 30 for row in shards[native_bucket])
    print("PASS: state, county, city joins, source tags, count keys and translated native-script search")


if __name__ == "__main__":
    main()
