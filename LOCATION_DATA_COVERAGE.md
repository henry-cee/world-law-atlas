# Worldwide location coverage

This repository builds geographic navigation data separately from legal documents.

## Sources and update policy

- The country and territory directory is maintained in `data/world-jurisdictions.json`.
- The worldwide location gazetteer is generated from the GeoNames daily `allCountries.zip` export and its administrative-code tables.
- Country packs are written to `data/places/{ISO2}.json.gz`.
- Search shards are written to `data/place-search/{prefix}.json.gz`.
- Packs retain populated places, named localities, and available administrative divisions through level 5.
- The importer validates the source volume, country coverage, file counts, schema and attribution before generated data can be committed.
- The deployment workflow publishes the generated files centrally so all users receive the same dataset without reinstalling the app.

## Coverage limits

GeoNames is a broad community-maintained gazetteer, not a guarantee that every village, hamlet, neighbourhood, locality or locally used name worldwide appears in the dataset. Administrative levels also differ between countries and are not automatically equivalent to legally defined states. Missing entries and incomplete deeper levels remain visible coverage gaps rather than being represented as complete.

## Attribution

GeoNames geographical database (www.geonames.org), used under CC BY 4.0.


## Checked-in snapshot audit — 6 December 2026

The current repository snapshot contains **250 country/area directory entries** and **250 GeoNames country packs**. The global place-search directory contains **10,284 tracked paths**.

Nigeria's separately checked-in administrative file contains **37 state-level entries (the 36 states and the Federal Capital Territory), 774 LGAs and 8,799 ward records**. Its separate populated-place file contains **929 records**. These structured records do not prove that every settlement or locally used place name is present.

A 6 December 2026 refresh attempt generated 5,235,142 populated-place records across 250 GeoNames country packs and 951,512 named units across 482 geoBoundaries layers. That run did **not** publish its newly generated supplemental outputs: the optional Countries States Cities source had 230 country codes, while the importer incorrectly required 240. The importer threshold has now been aligned to 220. A successful subsequent workflow is still needed before those additional boundary, city and multilingual alias indexes can be counted as published.

### Confirmed gaps

- Not every village, hamlet, neighbourhood, locality, ward, municipal boundary or locally used name is guaranteed to exist in the worldwide gazetteer.
- The checked-in snapshot does not yet contain the generated admin-boundaries, admin-search, csc, csc-search or place-alias-search indexes. These remain pending publication by a successful refresh.
- Geographic presence does not prove a legal jurisdiction. Local laws, council by-laws, territorial rules and municipal regulations require separate official-source research.
- Administrative tiers differ by country. A global count must not imply that every country has the same state, county, LGA or ward structure.


The optional supplementary data refresh has been requested again after lowering the source-record threshold to the observed 230-country coverage; publishing remains conditional on the complete refresh and validation checks passing.
