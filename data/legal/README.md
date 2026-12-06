# Extra Laws & Rules registry

The app reads the data/legal/registry.json file. The registry is deliberately empty until official sources and each instrument's current legal status have been checked. An empty registry is not evidence that no local laws exist.

Each item in jurisdictions[] uses:
- countryCode: ISO 3166-1 alpha-2 country/area code.
- jurisdictionId: stable location identifier used by World Law Atlas.
- jurisdictionName and jurisdictionType: name and local legal category.
- reviewStatus: not-researched, reviewed-sources, or reviewed-none.
- reviewedAt: ISO date of the latest official-source review.
- sources[]: official source entries with title, authority, url, verified and checkedAt.
- laws[]: entries with title, documentType, issuingAuthority, sourceUrl, verificationStatus, enactmentDate, effectiveDate, currentStatus, language and optional summary.

The public app only renders laws whose verificationStatus is verified and whose sourceUrl is HTTPS. A reviewStatus of reviewed-none is shown only when at least one source is marked verified and has an HTTPS URL. It must never be used as a substitute for a source review.

Country-level constitution and national-laws navigation remains available from every subnational page. No source is represented as verified merely because the navigation link exists.
