# World Law Atlas

A mobile-first global legal information and research platform.

**Product principle:** one shared legal knowledge platform for all users, with a Constitution Library, Laws & Rules Library, AI Legal Research and cross-jurisdiction comparison.

## Current foundation

This first release establishes the public-facing application shell:

- Responsive desktop and mobile navigation
- Overview page and three product pillars
- Constitution and jurisdiction directory preview
- Laws and legal-topic discovery preview
- AI legal research interface with question composer
- Compare-jurisdictions setup interface
- Light, dark and system appearance modes
- PWA manifest and a small offline application shell
- GitHub Pages deployment workflow
- JavaScript syntax validation workflow

## Important data and AI status

The repository currently contains **no constitutional corpus, legislation database, live AI provider, legal search index, account system or automated source-monitoring service**. The interface labels these areas as previews until those services are implemented.

The preview deliberately does not invent legal answers or imply that a document is current. A production legal research system must retrieve source documents, verify jurisdiction and effective dates, preserve historical versions, and attach citations to every substantive answer.

## Planned platform architecture

1. **Jurisdiction registry:** countries, dependent territories, states, provinces, regions and local authorities, represented according to their actual legal structures.
2. **Document registry:** constitutions, amendments, Acts, regulations, court decisions and official guidance, with source, language, dates, status and licence metadata.
3. **Ingestion and verification pipeline:** discover permitted official sources, collect and parse material, compare versions, identify uncertainty and publish only after validation rules pass.
4. **Search:** full-text and semantic retrieval across the shared legal corpus.
5. **AI research:** retrieval-augmented answers grounded in the legal corpus, with pinpoint citations and explicit uncertainty.
6. **Shared delivery:** centrally maintained data and services so verified updates become available to all users without app reinstalls.
7. **User services:** optional accounts, saved research, bookmarks and synchronised history.

The product does not require a public administrator dashboard. Internal automated services still need secure monitoring, audit records, alerting, backups and a controlled way to resolve ingestion failures.

## Run locally

This is a static web application. Open `index.html` in a browser or serve the repository directory with any static HTTP server. No build step is required.

## GitHub Pages

The repository includes a GitHub Actions workflow at `.github/workflows/pages.yml`. In the repository settings, select **Settings → Pages → Build and deployment → Source: GitHub Actions** if GitHub has not already enabled workflow-based Pages deployment. Subsequent pushes to `main` trigger deployment.

The validation workflow checks JavaScript syntax and confirms that the static application shell files are present.

## Legal and reliability notice

World Law Atlas is intended as a legal information and research platform, not a substitute for advice from a qualified legal practitioner. Do not publish legal content as current or verified until its official source, jurisdiction, legal status and effective date have been checked.

## Project status

**Foundation interface — first implementation.** Legal content ingestion, source verification, live AI, authentication and production data services remain future implementation work.
