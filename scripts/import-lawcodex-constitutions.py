#!/usr/bin/env python3
"""Import reuse-cleared LawCodex constitutional texts into the local Atlas reader.

Every item is stored as a candidate until the Atlas independently verifies its
current legal status and consolidated text. Copyright-restricted or unclear
texts are not copied.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    import yaml
except ImportError as exc:
    raise SystemExit("PyYAML is required: python -m pip install PyYAML") from exc

ROOT = Path(__file__).resolve().parents[1]
WORLD_PATH = ROOT / "data" / "world-jurisdictions.json"
CATALOG_PATH = ROOT / "data" / "legal" / "constitution-catalog.json"
TEXT_ROOT = ROOT / "data" / "legal" / "constitutions"
REPORT_PATH = ROOT / "data" / "legal" / "lawcodex-import-report.json"
TOKEN = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
API = "https://api.github.com"
RAW = "https://raw.githubusercontent.com"
PATH_HINT = re.compile(
    r"(constitution|constit|konstit|verfassung|grundgesetz|uud-1945|kushtetuta|"
    r"ustav|charter|basic[-_ ]law|carta[-_]magna|konstytucja|konstitutsiya|"
    r"konstitutsia|constitucion|constituicao|costituzione|fundamental[-_ ]law)",
    re.I,
)
CC_NONCOMMERCIAL = re.compile(r"\bCC\s*BY\s*[- ]?NC\b|\bNC\s*4\.0\b", re.I)
NONCOMMERCIAL = re.compile(r"\bnon[- ]commercial(?:e)?\b|\bno\s+comercial\b|\buso\s+no\s+comercial\b|\buso\s+n[aã]o\s+comercial\b", re.I)
COMMERCIAL_AND_NONCOMMERCIAL = re.compile(
    r"\b(?:both\s+)?commercial\s+and\s+non[- ]commercial\b|"
    r"\bnon[- ]commercial\s+and\s+commercial\b|"
    r"\bfines\s+comerciales\s+y\s+no\s+comerciales\b|"
    r"\buso\s+comercial\s+y\s+no\s+comercial\b|"
    r"\buso\s+comercial\s+e\s+n[aã]o\s+comercial\b|"
    r"\bcommercial\s+et\s+non[- ]commerciale\b",
    re.I,
)
ALLOW_PHRASES = [
    "not protected by copyright",
    "not subject to copyright",
    "excluded from copyright protection",
    "excluded from copyright",
    "public domain",
    "in the public domain",
    "no copyright in",
    "commercial and non-commercial purposes",
    "both commercial and non-commercial uses are permitted",
    "commercial and non-commercial purposes are permitted",
    "commercial and non-commercial use",
    "fines comerciales y no comerciales",
    "uso comercial y no comercial",
    "uso comercial e não comercial",
    "does not infringe copyright",
    "no copyright shall subsist",
    "no copyright subsists",
    "outside the scope of copyright",
    "outside scope of copyright",
    "no son objeto de propiedad intelectual",
    "los textos oficiales de carácter público no son objeto de propiedad intelectual",
    "creative commons attribution 4.0",
    "creative commons attribution 3.0",
    "copied printed and used by users free of charge and without any other authorisation",
    "copied printed and used by users free of charge and without any other authorization",
    "copied and used free of charge without any other authorisation",
    "copied and used free of charge without any other authorization",
    "no protegidos por derechos de autor",
    "no están protegidos por derechos de autor",
    "não são protegidos por direitos de autor",
    "não estão protegidos por direitos de autor",
    "ne sont pas protégés par le droit d’auteur",
    "ne sont pas protégés par le droit d auteur",
    "textes officiels non protégés par le droit d’auteur",
    "domaine public",
    "dominio publico",
    "official texts are excluded from copyright",
    "official texts are not subject to copyright",
    "free reuse with attribution",
    "open government licence",
    "open government license",
    "cc0",
    "cc by 4.0",
    "cc-by-4.0",
    "cc by 3.0",
    "cc-by-3.0",
]
FRONT_MATTER = re.compile(r"^---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|$)", re.S)
HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
INLINE_LINK = re.compile(r"\[([^\]]+)\]\([^)]*\)")
AUTOLINK = re.compile(r"<(https?://[^>]+)>")
HTML_TAG = re.compile(r"</?[A-Za-z][^>]*>")


def get_json(url: str, *, api: bool = True):
    headers = {"User-Agent": "World-Law-Atlas-Constitution-Importer/1.0", "Accept": "application/vnd.github+json"}
    if api and TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    request = urllib.request.Request(url, headers=headers)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=35) as response:
                raw = response.read()
            return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (403, 429) and attempt < 4:
                wait = min(60, 5 * (attempt + 1))
                print(f"RATE_LIMIT_WAIT {wait}s {url}", flush=True)
                time.sleep(wait)
                continue
            if exc.code == 404:
                return None
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt >= 4:
                raise
            time.sleep(2 ** attempt)
    return None


def get_text(url: str) -> str | None:
    headers = {"User-Agent": "World-Law-Atlas-Constitution-Importer/1.0"}
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    request = urllib.request.Request(url, headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=35) as response:
                return response.read().decode("utf-8-sig", errors="replace")
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if exc.code in (403, 429) and attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt >= 3:
                return None
            time.sleep(2 ** attempt)
    return None


def rights_section(readme: str) -> str:
    lines = readme.splitlines()
    heading_terms = re.compile(
        r"(?:copyright|licen[cs]e|reuse|rights|droits|derechos|direito[s]?|"
        r"droit d.?auteur|propri[eé]t[eé] intellectuelle|propiedad intelectual|"
        r"dominio p[uú]blico|domaine public|legal notice|terms of use|conditions of use)",
        re.I,
    )
    for i, line in enumerate(lines):
        match = re.match(r"^(#{1,6})\s+(.+?)\s*#*\s*$", line)
        if not match or not heading_terms.search(match.group(2)):
            continue
        level = len(match.group(1))
        end = i + 1
        while end < len(lines):
            next_heading = re.match(r"^(#{1,6})\s+", lines[end])
            if next_heading and len(next_heading.group(1)) <= level:
                break
            end += 1
        return "\n".join(lines[i:end])
    return ""

def reuse_permission(readme: str) -> tuple[str | None, str]:
    section = rights_section(readme)
    probe = " ".join(section.lower().split())
    if not section or CC_NONCOMMERCIAL.search(probe):
        return None, section[:1400]
    if NONCOMMERCIAL.search(probe) and not COMMERCIAL_AND_NONCOMMERCIAL.search(probe):
        return None, section[:1400]
    if any(phrase in probe for phrase in ("cc0", "cc by 4.0", "cc-by-4.0", "cc by 3.0", "cc-by-3.0", "open government licence", "open government license")):
        return "open-license", section[:1400]
    positive = any(phrase in probe for phrase in ALLOW_PHRASES)
    if positive:
        return "public-domain", section[:1400]
    return None, section[:1400]


def normalise_text(value: str) -> str:
    value = INLINE_LINK.sub(r"\1", value)
    value = AUTOLINK.sub(r"\1", value)
    value = re.sub(r"!?\[([^\]]+)\]\[[^]]*\]", r"\1", value)
    value = re.sub(r"^\s*[-*_]{3,}\s*$", "", value, flags=re.M)
    value = re.sub(r"^\s*>\s?", "", value, flags=re.M)
    value = re.sub(r"^\s*[-*+]\s+", "• ", value, flags=re.M)
    value = re.sub(r"^\s*\d+[.)]\s+", "• ", value, flags=re.M)
    value = value.replace("**", "").replace("__", "").replace("~~", "")
    value = re.sub(r"(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)", r"\1", value)
    value = re.sub(r"(?<!_)_(?!\s)(.+?)(?<!\s)_(?!_)", r"\1", value)
    value = HTML_TAG.sub("", value)
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    return value.strip()


def markdown_sections(body: str) -> list[dict]:
    sections: list[dict] = []
    title = "Introduction"
    level = 1
    reference = "Introduction"
    buffer: list[str] = []

    def flush():
        nonlocal buffer
        text = normalise_text("\n".join(buffer)).strip()
        if text:
            sections.append({
                "id": f"section-{len(sections)+1}",
                "reference": reference,
                "title": title,
                "level": level,
                "text": text,
            })
        buffer = []

    for raw_line in body.splitlines():
        line = raw_line.rstrip()
        match = HEADING.match(line)
        if match:
            flush()
            level = min(5, len(match.group(1)))
            title = normalise_text(match.group(2))
            reference = title
        else:
            buffer.append(line)
    flush()

    if not sections:
        text = normalise_text(body)
        if text:
            sections.append({"id": "full-text", "reference": "Full text", "title": "Full text", "level": 1, "text": text})
    return sections


def parse_document(raw: str):
    match = FRONT_MATTER.match(raw)
    if not match:
        return None
    metadata = yaml.safe_load(match.group(1)) or {}
    if not isinstance(metadata, dict):
        return None
    body = raw[match.end():].strip()
    return metadata, body


def slug(value: str) -> str:
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value[:90] or hashlib.sha256(value.encode()).hexdigest()[:12]


def current_status(meta: dict) -> str:
    value = str(meta.get("status", "unknown")).strip().lower().replace("_", "-")
    mapping = {
        "in-force": "in-force", "in force": "in-force", "current": "in-force",
        "repealed": "repealed", "historical": "historical", "repeal": "repealed",
        "draft": "draft", "unknown": "unknown", "suspended": "suspended",
    }
    return mapping.get(value, "unknown")


def candidate_id(code: str, path: str, title: str) -> str:
    base = slug(Path(path).stem or title)
    digest = hashlib.sha256((code + ":" + path).encode()).hexdigest()[:8]
    return f"{code.lower()}-{base[:60]}-{digest}"


def repo_list() -> list[dict]:
    result = []
    page = 1
    while True:
        rows = get_json(f"{API}/orgs/LawCodex/repos?type=public&per_page=100&page={page}")
        if not rows:
            break
        result.extend(row for row in rows if isinstance(row, dict) and not row.get("archived"))
        if len(rows) < 100:
            break
        page += 1
    return result


def parse_one_repo(repo: dict, valid_codes: set[str], report: dict, catalog_by_code: dict):
    name = str(repo.get("name", "")).lower()
    code = name
    if code not in valid_codes or not re.fullmatch(r"[a-z]{2}", code):
        return
    branch = repo.get("default_branch") or "master"
    readme_url = f"{RAW}/LawCodex/{name}/{branch}/README.md"
    readme = get_text(readme_url) or ""
    permission, rights = reuse_permission(readme)
    if not permission:
        report["skippedRights"].append({"countryCode": code, "repository": f"LawCodex/{name}", "reason": "No clear redistributable licence/public-domain statement in README rights section.", "rightsExcerpt": rights[:400]})
        return

    # Prefer exact Constitution paths named in each country's own README.
    # This avoids a tree API request for repos that document their source files.
    candidates = []
    for item in re.findall(r"`([^`\n]+\.md)`", readme):
        path = item.strip().lstrip("./")
        if PATH_HINT.search(path) and path not in candidates:
            candidates.append(path)

    # Some repositories describe folders but omit exact Markdown paths.
    if not candidates:
        branch_info = get_json(f"{API}/repos/LawCodex/{name}/branches/{urllib.parse.quote(branch, safe='')}")
        tree_sha = (((branch_info or {}).get("commit") or {}).get("commit") or {}).get("tree", {}).get("sha")
        if not tree_sha:
            report["skippedRepositories"].append({"countryCode": code, "repository": f"LawCodex/{name}", "reason": "README did not name a Constitution file and branch tree SHA was unavailable."})
            return
        tree = get_json(f"{API}/repos/LawCodex/{name}/git/trees/{tree_sha}?recursive=1")
        if not isinstance(tree, dict):
            report["skippedRepositories"].append({"countryCode": code, "repository": f"LawCodex/{name}", "reason": "README did not name a Constitution file and repository tree was unavailable."})
            return
        tree_rows = tree.get("tree") or []
        if tree.get("truncated"):
            report["truncatedTrees"].append(f"LawCodex/{name}")
        for item in tree_rows:
            path = str(item.get("path", ""))
            if item.get("type") != "blob" or not path.lower().endswith(".md"):
                continue
            if PATH_HINT.search(path):
                candidates.append(path)
    for path in candidates:
        raw_url = f"{RAW}/LawCodex/{name}/{branch}/{urllib.parse.quote(path, safe='/')}"
        raw = get_text(raw_url)
        if not raw:
            continue
        parsed = parse_document(raw)
        if not parsed:
            continue
        meta, body = parsed
        if str(meta.get("type", "")).lower() != "constitution":
            continue
        jurisdiction = str(meta.get("jurisdiction", code)).lower()
        if jurisdiction not in (code, ""):
            report["skippedDocuments"].append({"countryCode": code, "path": path, "reason": f"Front matter jurisdiction mismatch: {jurisdiction}"})
            continue
        sections = markdown_sections(body)
        if not sections:
            report["skippedDocuments"].append({"countryCode": code, "path": path, "reason": "No readable body text."})
            continue
        title = str(meta.get("title") or Path(path).stem)
        doc_id = candidate_id(code, path, title)
        local_path = f"./data/legal/constitutions/{code}/{doc_id}.json"
        file_path = ROOT / local_path.removeprefix("./")
        file_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "schemaVersion": 1,
            "countryCode": code.upper(),
            "documentId": doc_id,
            "title": title,
            "originalLanguage": str(meta.get("language") or "und"),
            "sections": sections,
        }
        # Preserve manually reviewed content rather than replacing it with later third-party edits.
        write_new_text = True
        if file_path.exists():
            try:
                existing = json.loads(file_path.read_text(encoding="utf-8"))
                if existing.get("documentId") == doc_id and existing.get("sections"):
                    write_new_text = False
            except Exception:
                pass
        if write_new_text:
            file_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        source_url = str(meta.get("source") or "")
        if not source_url.startswith("https://"):
            source_url = ""
        status = current_status(meta)
        issuer = str(meta.get("publisher") or meta.get("issuing_authority") or "Issuing authority not stated in source front matter")
        document = {
            "documentId": doc_id,
            "title": title,
            "documentType": "Constitution",
            "issuingAuthority": issuer,
            "officialSourceUrl": source_url,
            "originalLanguage": str(meta.get("language") or "und"),
            "adoptionDate": str(meta.get("date") or ""),
            "effectiveDate": str(meta.get("effective_date") or ""),
            "lastAmended": str(meta.get("last_amended") or ""),
            "currentStatus": status,
            "verificationStatus": "candidate",
            "reusePermission": permission,
            "localTextPath": local_path,
            "sourceRepository": f"LawCodex/{name}",
            "sourceRepositoryPath": path,
            "sourceRepositoryUrl": f"https://github.com/LawCodex/{name}/blob/{branch}/{path}",
            "sourceRetrieved": str(meta.get("retrieved") or ""),
            "sourceRightsBasis": rights[:1400],
            "sourceNote": str(meta.get("note") or ""),
            "importedAt": "2026-12-13",
        }
        entry = catalog_by_code[code]
        docs = entry.setdefault("documents", [])
        if not any(item.get("documentId") == doc_id for item in docs):
            docs.append(document)
        if entry.get("coverageStatus") == "research-pending":
            entry["coverageStatus"] = "source-candidate-found"
        entry.setdefault("notes", "")
        entry["notes"] = "LawCodex discovery import added candidate source text; official currency and consolidation review remains required."
        report["importedDocuments"].append({"countryCode": code.upper(), "country": entry.get("name"), "documentId": doc_id, "title": title, "sourceRepository": f"LawCodex/{name}", "sourcePath": path, "status": status, "reusePermission": permission})
        time.sleep(0.15)


def main():
    if not TOKEN:
        print("WARNING: GITHUB_TOKEN is not set; unauthenticated API limits apply.", flush=True)
    world = json.loads(WORLD_PATH.read_text(encoding="utf-8"))
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    valid_codes = {str(row.get("alpha2", "")).lower() for row in world}
    by_code = {str(row.get("countryCode", "")).lower(): row for row in catalog.get("entries", [])}
    report = {
        "schemaVersion": 1,
        "updatedAt": "2026-12-13",
        "source": "LawCodex public GitHub repositories",
        "method": "Discover candidate Markdown documents with type: constitution; import only where the repository README explicitly states public-domain status or a redistributable licence. All imports remain candidates until Atlas verifies current legal status and text quality.",
        "repositoriesScanned": 0,
        "importedDocuments": [],
        "skippedRights": [],
        "skippedDocuments": [],
        "skippedRepositories": [],
        "truncatedTrees": [],
    }
    repositories = repo_list()
    print(f"DISCOVERED_REPOSITORIES {len(repositories)}", flush=True)
    for repo in repositories:
        if str(repo.get("name", "")).lower() not in valid_codes:
            continue
        report["repositoriesScanned"] += 1
        try:
            parse_one_repo(repo, valid_codes, report, by_code)
        except Exception as exc:
            report["skippedRepositories"].append({"repository": repo.get("full_name"), "reason": f"{type(exc).__name__}: {exc}"})
            print(f"SKIP_REPOSITORY {repo.get('name')} {type(exc).__name__}", flush=True)
    CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    countries = sorted({row["countryCode"] for row in report["importedDocuments"]})
    print(f"REPOSITORIES_SCANNED {report['repositoriesScanned']}", flush=True)
    print(f"COUNTRIES_WITH_TEXT {len(countries)}", flush=True)
    print(f"TEXT_DOCUMENTS_IMPORTED {len(report['importedDocuments'])}", flush=True)
    print(f"SKIPPED_RIGHTS {len(report['skippedRights'])}", flush=True)
    print(f"SKIPPED_DOCUMENTS {len(report['skippedDocuments'])}", flush=True)
    print(f"SKIPPED_REPOSITORIES {len(report['skippedRepositories'])}", flush=True)
    print("COUNTRIES " + ",".join(countries), flush=True)


if __name__ == "__main__":
    main()
