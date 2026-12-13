# World Law Atlas

A mobile-first global location and legal-information platform. Explore countries and jurisdictions, then use the AI interface for constitutional and legal research once the verified legal corpus and AI service are connected.

## Current application

The deployed first interface is organised around **two bottom tabs only: Home and AI**.

### Home
- Persistent smart location search on every page.
- Search across the global country / area directory.
- Continent and geographic-region browsing.
- Country profile pages with national constitution, national laws, subnational jurisdictions and local-place entry points.
- Nigeria hierarchy: country → 36 states plus FCT → state capital / populated place / LGA → ward.
- Country-specific worldwide state / province / region lists and place packs, loaded on demand.
- Global gazetteer pipeline built from GeoNames `allCountries.zip`, including more than five million populated-place records in the current snapshot.
- Supplementary geoBoundaries administrative units and Countries States Cities records, loaded by country after a validated refresh.
- Multilingual GeoNames alternate names and primary native-script names, searched through Unicode-aware prefix shards.
- Nigeria's separate 929-record cities500 extract is loaded into the initial location search index.
- Back navigation and breadcrumbs on location pages.
- Country, state and city / local-area dropdown selection.

### AI
- Chat-style research interface.
- Left-side conversation history drawer.
- New conversations, local history, delete and reopen conversation.
- Optional location context for a question.
- Clear preview messaging until a real legal-research service is connected.

### App experience
- Retains the navy-and-gold visual identity.
- Light, dark and system appearance modes.
- Responsive mobile layout and two-item bottom navigation.
- Installable PWA manifest and lightweight application-shell caching.

## Geographic data shipped

- `data/world-jurisdictions.json`: 250 country / area records. This includes territories and other country/area entries; it is not 250 sovereign states.
- `data/nigeria-administrative-divisions.json`: 37 state-level entities (36 states plus FCT), 774 LGAs and 8,799 wards.

**Nigeria terminology:** the application retains Nigeria's 36 states plus FCT, LGAs and wards as a distinct administrative hierarchy. The global GeoNames pack adds populated places across Nigeria and other countries. LGAs are local-government areas, not cities, and wards are administrative records. The global gazetteer is extensive but cannot guarantee every settlement is represented. See [DATA_SOURCES.md](DATA_SOURCES.md) for attribution, licences and limitations.

Full attribution and licensing details are in [DATA_SOURCES.md](DATA_SOURCES.md).

## Legal document and AI status

The repository does **not yet** contain a verified worldwide constitution corpus, national/subnational legislation corpus, live legal AI provider, semantic legal search index, email account system or autonomous official-source ingestion pipeline. The UI deliberately marks these functions as not connected yet. It does not invent laws or imply that missing documents do not exist.

A country-neutral constitution catalogue and **in-app local Constitution reader** now exist at [`data/legal/constitution-catalog.json`](data/legal/constitution-catalog.json). It tracks all 250 country/area entries from the Atlas directory using the same evidence standard. The reader opens structured text stored under `data/legal/constitutions/`; it has an in-page contents list, section navigation and text search, and does not redirect to an external reading website. The first rights-screened LawCodex import stored **85 candidate constitutional documents across 56 directory entries** after scanning 197 country repositories. Another 123 repositories were not imported because their README did not provide a clear permission/public-domain statement. **None of the 85 documents has yet been independently verified by Atlas as the current in-force consolidated text.** All remain visibly marked as candidate material, not verified current law. The other 194 directory entries still need constitution or constitutional-framework research and local text collection. A missing document is a coverage gap, not evidence that a jurisdiction has no constitution. Only official texts or other material with verified reuse permission may be stored locally. The local-text format and evidence requirements are enforced by `scripts/validate-constitution-catalog.py` and `.github/workflows/validate-constitution-catalog.yml`. The deeper laws-and-regulations phase must not be treated as started until every country/area has a verified current local text or a documented constitutional-framework outcome.

A production legal research system must retrieve authoritative sources, confirm jurisdiction and effective dates, preserve historical versions, distinguish binding laws from guidance, and attach precise citations to substantive answers.

## Planned platform architecture

1. **Jurisdiction registry:** countries, territories, states, provinces, regions, cities and local administrative areas.
2. **Document registry:** constitutions, amendments, Acts, regulations, court decisions and official guidance, with source, language, dates, legal status and licence metadata.
3. **Automated ingestion and verification:** discover permitted official sources, collect and parse material, compare versions, flag uncertainty and publish only after validation.
4. **Search:** full-text and semantic retrieval across the verified legal corpus.
5. **AI research:** retrieval-augmented answers grounded in the legal corpus, with pinpoint citations and explicit uncertainty.
6. **Shared delivery:** central data and services so verified updates become available to every user without reinstalling the app.
7. **User services:** optional accounts, saved research, bookmarks and synchronised history.

There is no public administrator dashboard in the product plan. Internal automated services still require secure monitoring, audit records, alerting, backups and a safe way to resolve failed ingestion jobs.

## Run locally

This is a static web application. Open `index.html` in a browser or serve the repository directory with any static HTTP server. No build step is required.

## GitHub Pages

The repository includes:
- `.github/workflows/pages.yml` — periodically rebuilds the worldwide GeoNames country packs and two-character search shards, then publishes the static application to GitHub Pages. Manual workflow dispatch can trigger a refresh.
- `.github/workflows/validate.yml` — checks JavaScript syntax and confirms required app-shell files exist.

GitHub Pages should use **Build and deployment → Source: GitHub Actions**.

## Legal and reliability notice

World Law Atlas is a legal-information and research product, not a substitute for advice from a qualified legal practitioner. Never present content as current or verified until its official source, jurisdiction, legal status and effective date have been checked.

## Project status

**Location-first interface and global gazetteer architecture — implemented.** The 2-tab UX, worldwide country/area directory, Nigeria's state/LGA/ward hierarchy, lazy country gazetteer packs, and global place-search shards are committed. The initial full GeoNames import must complete before the generated worldwide packs are published. Verified legal-document ingestion, live AI, authentication and APK packaging remain future implementation work.


## Worldwide gazetteer refresh

The full GeoNames `allCountries.zip` import is published through GitHub Actions. Each successful multi-source refresh also publishes country-specific geoBoundaries and CSC packs, multilingual alternate-name shards, and search manifests. The app loads country packs and matching search shards on demand. These sources are broad but do not guarantee that every settlement is represented; see [DATA_SOURCES.md](DATA_SOURCES.md).


Initial worldwide gazetteer refresh trigger: `[refresh-places]`.


## Geographic data and attribution

World Law Atlas combines separate source collections. GeoNames records are attributed under CC BY 4.0; geoBoundaries records retain the source licence attached to each boundary layer. The supplementary Countries States Cities Database collection is separately stored under ODbL 1.0. Its licence and original notices are available in `data/csc/notices/`, and its data packs/search indexes are available under `data/csc/` and `data/csc-search/`.

See [DATA_SOURCES.md](DATA_SOURCES.md) and [LOCATION_DATA_COVERAGE.md](LOCATION_DATA_COVERAGE.md) for source details and coverage limits.


## Multilingual geographic search

The location search includes a separate GeoNames alternate-name index. It supports language-tagged local spellings, aliases, preferred and short names, and historical names while linking each result to its original GeoNames place ID. See [DATA_SOURCES.md](DATA_SOURCES.md) for attribution and coverage limits.
