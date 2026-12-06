# World Law Atlas

A mobile-first global location and legal-information platform. Explore countries and jurisdictions, then use the AI interface for constitutional and legal research once the verified legal corpus and AI service are connected.

## Current application

The deployed first interface is organised around **two bottom tabs only: Home and AI**.

### Home
- Persistent smart location search on every page.
- Search across the global country / area directory.
- Continent and geographic-region browsing.
- Country profile pages with national constitution, national laws, subnational jurisdictions and local-place entry points.
- Nigeria test hierarchy: country → 36 states plus FCT → state capital / populated place / LGA → ward.
- 929 GeoNames populated-place records, mapped to all 37 state-level entities and available in state pages, dropdown selection and global search.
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

**Nigeria terminology:** state capitals are listed separately. The populated-place layer contains 929 GeoNames `cities500` entries (population above 500 or administrative seats down to PPLA4); it is not every settlement. LGAs are local-government areas, not cities, and wards are administrative records, not a complete gazetteer of towns, villages or neighbourhoods. See [DATA_SOURCES.md](DATA_SOURCES.md) for the source, licence, retrieval date and limitations.

Full attribution and licensing details are in [DATA_SOURCES.md](DATA_SOURCES.md).

## Legal document and AI status

The repository does **not yet** contain a verified worldwide constitution corpus, national/subnational legislation corpus, live legal AI provider, semantic legal search index, email account system or autonomous official-source ingestion pipeline. The UI deliberately marks these functions as not connected yet. It does not invent laws or imply that missing documents do not exist.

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
- `.github/workflows/pages.yml` — periodically refreshes the GeoNames Nigeria populated-place index, publishes the static application to GitHub Pages on pushes to `main`, and supports manual data refresh through workflow dispatch.
- `.github/workflows/validate.yml` — checks JavaScript syntax and confirms required app-shell files exist.

GitHub Pages should use **Build and deployment → Source: GitHub Actions**.

## Legal and reliability notice

World Law Atlas is a legal-information and research product, not a substitute for advice from a qualified legal practitioner. Never present content as current or verified until its official source, jurisdiction, legal status and effective date have been checked.

## Project status

**Location-first interface and geographic directory — implemented.** The 2-tab UX, worldwide country/area directory, Nigeria's 37 state-level entities, 774 LGAs, 8,799 wards and 929 populated-place records are committed. Verified legal-document ingestion, live AI, authentication and production legal-source automation remain future implementation work.
