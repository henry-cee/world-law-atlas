#!/usr/bin/env python3
"""Validate that the constitutional catalogue covers the entire Atlas directory."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORLD_PATH = ROOT / "data" / "world-jurisdictions.json"
CATALOG_PATH = ROOT / "data" / "legal" / "constitution-catalog.json"
ALLOWED_ENTRY_STATUSES = {
    "research-pending",
    "source-candidate-found",
    "official-text-verified",
    "framework-verified-no-single-text",
    "source-unavailable-after-review",
    "conflicting-authoritative-sources",
}
ALLOWED_REUSE = {
    "public-domain",
    "open-license",
    "permission-granted",
    "link-only",
    "unknown",
}
HTTPS = re.compile(r"^https://", re.I)


def fail(message: str) -> None:
    print(f"ERROR: {message}")
    raise SystemExit(1)


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"Cannot read {path.relative_to(ROOT)}: {exc}")


def main() -> None:
    world = load_json(WORLD_PATH)
    catalog = load_json(CATALOG_PATH)
    if not isinstance(world, list):
        fail("world-jurisdictions.json must contain an array.")
    if not isinstance(catalog, dict) or catalog.get("schemaVersion") != 1:
        fail("constitution-catalog.json has an unsupported schema.")

    world_codes = [str(row.get("alpha2", "")).upper() for row in world]
    entries = catalog.get("entries")
    if not isinstance(entries, list):
        fail("catalogue entries must be an array.")
    entry_codes = [str(row.get("countryCode", "")).upper() for row in entries]
    if len(world_codes) != len(set(world_codes)) or "" in world_codes:
        fail("World directory contains missing or duplicate country codes.")
    if len(entry_codes) != len(set(entry_codes)) or "" in entry_codes:
        fail("Constitution catalogue contains missing or duplicate country codes.")
    if set(world_codes) != set(entry_codes):
        missing = sorted(set(world_codes) - set(entry_codes))
        extra = sorted(set(entry_codes) - set(world_codes))
        fail(f"Catalogue coverage does not match directory. Missing={missing}; extra={extra}")
    if len(entries) != len(world):
        fail("Catalogue must contain exactly one entry per directory record.")

    source_ids = set()
    for source in catalog.get("discoverySources", []):
        sid = source.get("id")
        if not sid or sid in source_ids:
            fail("Discovery sources need unique IDs.")
        source_ids.add(sid)
        if not HTTPS.match(str(source.get("url", ""))):
            fail(f"Discovery source {sid} must use HTTPS.")

    document_ids = set()
    verified_documents = 0
    for entry in entries:
        code = str(entry.get("countryCode", "")).upper()
        status = entry.get("coverageStatus")
        if status not in ALLOWED_ENTRY_STATUSES:
            fail(f"{code}: invalid coverageStatus {status!r}.")
        if status == "official-text-verified" and entry.get("officialSourceReview") != "verified":
            fail(f"{code}: official-text-verified requires officialSourceReview=verified.")
        if status == "framework-verified-no-single-text":
            if entry.get("constitutionalSystemType") in (None, "", "not-yet-classified"):
                fail(f"{code}: verified framework needs a classified constitutional system.")

        for source in entry.get("officialSources", []):
            if not HTTPS.match(str(source.get("url", ""))):
                fail(f"{code}: official source URLs must use HTTPS.")
            if not source.get("authority"):
                fail(f"{code}: official source needs an issuing authority.")

        for doc in entry.get("documents", []):
            did = doc.get("documentId")
            if not did or did in document_ids:
                fail(f"{code}: every document needs a unique documentId.")
            document_ids.add(did)
            reuse = doc.get("reusePermission", "unknown")
            if reuse not in ALLOWED_REUSE:
                fail(f"{code}/{did}: invalid reusePermission {reuse!r}.")
            local_path = doc.get("localTextPath")
            if local_path:
                if reuse not in {"public-domain", "open-license", "permission-granted"}:
                    fail(f"{code}/{did}: local text requires an approved reuse permission.")
                if not str(local_path).startswith("./data/legal/constitutions/") or ".." in str(local_path):
                    fail(f"{code}/{did}: localTextPath is outside the approved directory.")
            if doc.get("verificationStatus") == "verified":
                verified_documents += 1
                required = {
                    "title": doc.get("title"),
                    "issuingAuthority": doc.get("issuingAuthority"),
                    "officialSourceUrl": doc.get("officialSourceUrl"),
                    "documentType": doc.get("documentType"),
                    "originalLanguage": doc.get("originalLanguage"),
                    "currentStatus": doc.get("currentStatus"),
                    "lastVerified": doc.get("lastVerified"),
                }
                absent = [key for key, value in required.items() if not value]
                if absent:
                    fail(f"{code}/{did}: verified document is missing {', '.join(absent)}.")
                if not HTTPS.match(str(doc.get("officialSourceUrl", ""))):
                    fail(f"{code}/{did}: officialSourceUrl must use HTTPS.")
                if doc.get("translated") and not doc.get("translationSource"):
                    fail(f"{code}/{did}: translated text needs translationSource.")
                if doc.get("currentStatus") == "in-force" and not (doc.get("effectiveDate") or doc.get("adoptionDate")):
                    fail(f"{code}/{did}: in-force text needs an effective or adoption date.")

        if status == "official-text-verified":
            if not any(d.get("verificationStatus") == "verified" and d.get("currentStatus") == "in-force"
                       for d in entry.get("documents", [])):
                fail(f"{code}: verified current-text status needs an in-force verified document.")
        if status == "source-unavailable-after-review" and not entry.get("officialSourceReview"):
            fail(f"{code}: source-unavailable status needs a recorded official-source review.")

    print(
        "PASS: "
        f"{len(entries)} / {len(world)} directory entries covered; "
        f"{verified_documents} verified documents; "
        f"{len(catalog.get('discoverySources', []))} discovery sources."
    )


if __name__ == "__main__":
    main()
