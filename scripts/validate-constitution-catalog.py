#!/usr/bin/env python3
"""Validate equal global constitution coverage and locally readable document files."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORLD_PATH = ROOT / "data" / "world-jurisdictions.json"
CATALOG_PATH = ROOT / "data" / "legal" / "constitution-catalog.json"
ALLOWED_ENTRY_STATUSES = {
    "research-pending", "source-candidate-found", "official-text-verified",
    "framework-verified-no-single-text", "source-unavailable-after-review",
    "conflicting-authoritative-sources",
}
ALLOWED_REUSE = {"public-domain", "open-license", "permission-granted", "link-only", "unknown"}
LOCAL_REUSE = {"public-domain", "open-license", "permission-granted"}
HTTPS = re.compile(r"^https://", re.I)
LOCAL_PREFIX = "./data/legal/constitutions/"


def fail(message: str) -> None:
    print(f"ERROR: {message}")
    raise SystemExit(1)


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"Cannot read {path.relative_to(ROOT)}: {exc}")


def local_document_path(raw: str, code: str, document_id: str) -> Path:
    if not isinstance(raw, str) or not raw.startswith(LOCAL_PREFIX) or ".." in raw or not raw.endswith(".json"):
        fail(f"{code}/{document_id}: localTextPath must be a safe JSON path under {LOCAL_PREFIX}.")
    path = (ROOT / raw.removeprefix("./")).resolve()
    base = (ROOT / "data" / "legal" / "constitutions").resolve()
    if not path.is_relative_to(base):
        fail(f"{code}/{document_id}: localTextPath escapes the Constitution data directory.")
    return path


def validate_local_text(path: Path, code: str, document_id: str) -> None:
    payload = load_json(path)
    if payload.get("schemaVersion") != 1:
        fail(f"{code}/{document_id}: unsupported local text schema.")
    if str(payload.get("countryCode", "")).upper() != code:
        fail(f"{code}/{document_id}: local text countryCode does not match catalogue.")
    if payload.get("documentId") != document_id:
        fail(f"{code}/{document_id}: local text documentId does not match catalogue.")
    if not payload.get("title") or not payload.get("originalLanguage"):
        fail(f"{code}/{document_id}: local text needs title and originalLanguage.")
    sections = payload.get("sections")
    if not isinstance(sections, list) or not sections:
        fail(f"{code}/{document_id}: local text needs a non-empty sections array.")
    for number, section in enumerate(sections, 1):
        if not isinstance(section, dict) or not isinstance(section.get("text"), str) or not section["text"].strip():
            fail(f"{code}/{document_id}: section {number} has no readable text.")
        if not (section.get("title") or section.get("reference") or section.get("id")):
            fail(f"{code}/{document_id}: section {number} needs a heading or reference.")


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
    if set(world_codes) != set(entry_codes) or len(entries) != len(world):
        fail(f"Catalogue must match all directory entries. Missing={sorted(set(world_codes)-set(entry_codes))}; extra={sorted(set(entry_codes)-set(world_codes))}")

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
        if status == "framework-verified-no-single-text" and entry.get("constitutionalSystemType") in (None, "", "not-yet-classified"):
            fail(f"{code}: verified framework needs a classified constitutional system.")

        for source in entry.get("officialSources", []):
            if not HTTPS.match(str(source.get("url", ""))) or not source.get("authority"):
                fail(f"{code}: official sources need an HTTPS URL and issuing authority.")

        current_verified_local = False
        for doc in entry.get("documents", []):
            did = doc.get("documentId")
            if not did or did in document_ids:
                fail(f"{code}: every document needs a globally unique documentId.")
            document_ids.add(did)
            reuse = doc.get("reusePermission", "unknown")
            if reuse not in ALLOWED_REUSE:
                fail(f"{code}/{did}: invalid reusePermission {reuse!r}.")
            local_path = doc.get("localTextPath")
            verified = doc.get("verificationStatus") == "verified"
            if verified and not local_path:
                fail(f"{code}/{did}: verified in-app text must be stored locally.")
            if local_path:
                if reuse not in LOCAL_REUSE:
                    fail(f"{code}/{did}: local text requires public-domain, open-license or permission-granted reuse.")
                path = local_document_path(local_path, code, did)
                if not path.is_file():
                    fail(f"{code}/{did}: local text file does not exist: {local_path}")
                validate_local_text(path, code, did)

            if verified:
                verified_documents += 1
                required = {
                    "title": doc.get("title"),
                    "issuingAuthority": doc.get("issuingAuthority"),
                    "officialSourceUrl": doc.get("officialSourceUrl"),
                    "documentType": doc.get("documentType"),
                    "originalLanguage": doc.get("originalLanguage"),
                    "currentStatus": doc.get("currentStatus"),
                    "lastVerified": doc.get("lastVerified"),
                    "reusePermission": doc.get("reusePermission"),
                }
                absent = [key for key, value in required.items() if not value]
                if absent:
                    fail(f"{code}/{did}: verified document missing {', '.join(absent)}.")
                if not HTTPS.match(str(doc.get("officialSourceUrl", ""))):
                    fail(f"{code}/{did}: officialSourceUrl must use HTTPS.")
                if doc.get("translated") and not doc.get("translationSource"):
                    fail(f"{code}/{did}: translated text needs translationSource.")
                if doc.get("currentStatus") == "in-force" and not (doc.get("effectiveDate") or doc.get("adoptionDate")):
                    fail(f"{code}/{did}: in-force text needs an effective or adoption date.")
                if doc.get("currentStatus") == "in-force" and local_path:
                    current_verified_local = True

        if status == "official-text-verified" and not current_verified_local:
            fail(f"{code}: verified current-text status needs an in-force verified local document.")
        if status == "source-unavailable-after-review" and not entry.get("officialSourceReview"):
            fail(f"{code}: source-unavailable status needs a recorded official-source review.")

    print(f"PASS: {len(entries)} / {len(world)} directory entries covered; {verified_documents} verified local texts; {len(catalog.get('discoverySources', []))} discovery sources.")


if __name__ == "__main__":
    main()
