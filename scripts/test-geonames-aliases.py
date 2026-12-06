#!/usr/bin/env python3
"""Offline tests for GeoNames alternate-name language/search processing."""
from __future__ import annotations

import importlib.util
from decimal import Decimal
from pathlib import Path

SCRIPT = Path(__file__).with_name("refresh-geonames-aliases.py")
SPEC = importlib.util.spec_from_file_location("refresh_geonames_aliases", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Unable to load GeoNames alternate-name importer")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def main() -> None:
    assert MODULE.valid_language("en")
    assert MODULE.valid_language("zh-Hant")
    assert MODULE.valid_language("fr_1793")
    assert not MODULE.valid_language("iata")
    assert not MODULE.valid_language("post")
    assert not MODULE.valid_language("")
    assert MODULE.search_bucket("São Paulo") == "sao"
    assert MODULE.search_bucket("東京") == "u-6771-4eac"
    assert MODULE.search_bucket("Москва") == "u-43c-43e"
    assert MODULE.numeric_float(Decimal("5.123")) == 5.123
    assert MODULE.numeric_float(Decimal("7.456")) == 7.456
    assert MODULE.numeric_float(None) is None
    assert MODULE.is_duplicate_name("Lagos", "lagos")
    assert not MODULE.is_duplicate_name("Lagos", "Eko")
    print("PASS: GeoNames language validation, native-script alias buckets and duplicate-name detection")


if __name__ == "__main__":
    main()
