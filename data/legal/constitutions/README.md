# Constitution text storage

This directory stores the actual constitutional text displayed by the World Law Atlas country pages. The app reads these files locally; Constitution reading must not redirect to Constitute or another external site.

## Equal coverage

The source of truth for coverage is `../constitution-catalog.json`. It contains one entry for every item in `data/world-jurisdictions.json`. Do not prioritize a country, omit a difficult country, or mark a blank entry as proof that no constitution exists. Independent states, dependent territories, and other areas must be researched according to their real constitutional arrangements.

## Local file format

For every document approved for publication, use a path of this form:

`data/legal/constitutions/<COUNTRY_ALPHA2>/<DOCUMENT_ID>.json`

Example structure (the values below are schema examples, not legal text):

```json
{
  "schemaVersion": 1,
  "countryCode": "XX",
  "documentId": "XX-constitution-current",
  "title": "Official title of the constitutional instrument",
  "originalLanguage": "en",
  "sections": [
    {
      "id": "preamble",
      "reference": "Preamble",
      "title": "Preamble",
      "level": 1,
      "text": "The complete section text goes here."
    },
    {
      "id": "article-1",
      "reference": "Article 1",
      "title": "Article 1 — ...",
      "level": 1,
      "text": "The complete article text goes here."
    }
  ]
}
```

The corresponding entry in `data/legal/constitution-catalog.json` must include:

- `documentId` matching the file
- `title`, `documentType`, `issuingAuthority`
- `officialSourceUrl` (HTTPS), `originalLanguage`
- `adoptionDate` and/or `effectiveDate`, plus amendment/consolidation details
- `currentStatus` (`in-force`, `historical`, `repealed`, `draft`, etc.)
- `lastVerified` and `verificationStatus: "verified"`
- `reusePermission`: `public-domain`, `open-license`, or `permission-granted`
- `localTextPath` pointing to this JSON file

## Evidence and publication rules

1. Prefer the official gazette, legislature, government legal repository or constitutional court.
2. Verify that the text is the current consolidated version and check all amendments, commencement and repeal information.
3. Preserve the authoritative original language. Clearly label separately verified translations.
4. Never invent missing wording, silently combine versions, or mark a secondary index as the official source.
5. Do not locally republish a translation or source text unless its reuse rights permit it. For link-only/copyright-restricted source material, keep it unpublished as local text and record the gap; do not add an outbound reading button to the country page.
6. Historical texts and drafts must not be labelled current.
7. If a jurisdiction has no single codified constitution, record the verified constitutional framework and its constituent instruments in the catalogue rather than fabricating a single document.
8. Run `python scripts/validate-constitution-catalog.py`. The GitHub Actions validator also checks that every verified local document file exists, matches its catalogue identity, and contains readable sections.

## Reader behaviour

The in-app reader provides a contents list, article/section navigation and search over the locally stored text. It renders text as escaped plain text, not as trusted HTML. It displays source information as text; it does not redirect users to another website.
