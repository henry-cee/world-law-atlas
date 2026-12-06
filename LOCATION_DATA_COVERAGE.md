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
