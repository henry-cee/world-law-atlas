# Data sources, attribution and coverage

World Law Atlas separates geographic navigation datasets from legal documents. A location record helps users choose a jurisdiction; it does not establish which law applies there.

## Global country and area directory

- **Dataset:** `data/world-jurisdictions.json`
- **Source:** [mledoze/countries](https://github.com/mledoze/countries), the `countries.json` dataset.
- **Licence:** Open Database License (ODbL) 1.0. See the source repository's LICENSE and the [ODbL text](https://opendatacommons.org/licenses/odbl/1-0/).
- **Transformation:** World Law Atlas selected country/area names, ISO codes, geographic region, capital, flag and independent / UN-member indicators, then sorted the entries alphabetically.
- **Coverage:** 250 country/area entries in this snapshot. This is not a claim that there are 250 sovereign states. Territories and other country/area records are included. The [UN M49 classification](https://unstats.un.org/unsd/methodology/m49/) is a statistical geography scheme, not a statement about political status or recognition.

## Nigeria administrative divisions

- **Dataset:** `data/nigeria-administrative-divisions.json`
- **Source:** [Open Admin Data — Nigeria Administrative Divisions](https://github.com/open-admin-data/nigeria-administrative-divisions).
- **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0). Attribution: **Open Admin Data — Nigeria Administrative Divisions (CC BY 4.0)**. [Licence text](https://creativecommons.org/licenses/by/4.0/).
- **Coverage in the source snapshot:** 37 state-level entities (36 states plus the Federal Capital Territory), 774 Local Government Areas and 8,799 wards. The source dataset reports a 2026-06-01 update.
- **Transformation:** Data is reshaped into a nested country → state/FCT → LGA → ward hierarchy. Coordinates are retained where present. State capital names are maintained separately.
- **Important terminology:** LGAs are Local Government Areas, not cities. Wards are ward-level administrative records, not a complete town, village or neighbourhood gazetteer.

## Nigeria populated places

- **Dataset:** `data/nigeria-populated-places.json`
- **Source:** [GeoNames geographical database](https://www.geonames.org/) and its [official export directory](https://download.geonames.org/export/dump/).
- **Source files:** `cities500.zip`, `admin1CodesASCII.txt` and `admin2Codes.txt`. The official GeoNames readme describes the tab-delimited fields and states that `cities500` covers places with population above 500 or administrative seats down to PPLA4. The extract is updated daily.
- **Licence and attribution:** Creative Commons Attribution 4.0 (CC BY 4.0). Attribution: **GeoNames geographical database (www.geonames.org), used under CC BY 4.0.** The GeoNames data is provided “as is”, without a warranty of accuracy, timeliness or completeness. See the [GeoNames export/readme](https://download.geonames.org/export/dump/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Coverage in the committed snapshot:** 929 Nigeria populated-place records, retrieved 2026-12-06. State names are normalised to the canonical state labels used by the Nigeria administrative navigation. LGA names are attached where the source admin2 mapping can be matched.
- **Limitations:** This is a populated-place gazetteer with a population / administrative-seat threshold; it is not an exhaustive list of every city, town, village, hamlet, neighbourhood or inhabited place in Nigeria. Some records may not have an LGA match or population value. City-level coverage must not be presented as complete.

## Nigeria state capital reference

- **Reference:** [Independent National Electoral Commission (INEC) — State Offices](https://www.inecnigeria.org/about/state-offices/).
- Used as a cross-reference for state / FCT administrative structure and capital / office locations. The Federal Capital Territory is displayed as a territory, not as one of Nigeria's 36 states.

## Data quality and legal status

- A geographic record is not evidence that a constitution, statute, bylaw or regulation exists.
- Country, subnational and populated-place navigation coverage is distinct from legal-document coverage.
- No legal document should be labelled current or verified until its official source, jurisdiction, effective date, legal status and version have been checked.
- Place datasets have different scopes and thresholds. A populated-place extract is not an exhaustive register of every inhabited location.


## Worldwide gazetteer and administrative divisions

- **Datasets:** `data/places/{ISO2}.json.gz` country packs and `data/place-search/{prefix}.json.gz` global search shards, built by `scripts/refresh-world-gazetteer.py`.
- **Source:** [GeoNames full worldwide gazetteer](https://www.geonames.org/export/) — official daily `allCountries.zip`, plus `admin1CodesASCII.txt` and `admin2Codes.txt` from the [GeoNames export server](https://download.geonames.org/export/dump/).
- **Scope:** all GeoNames populated-place records (feature class P), selected administrative features (A/ADM*), and named localities (L/LCTY). This includes substantially more than the cities500 population-threshold extract.
- **Licence and attribution:** CC BY 4.0. Attribution: **GeoNames geographical database (www.geonames.org), used under CC BY 4.0.** The official readme says the data is supplied as-is without warranty or representation of accuracy, timeliness or completeness. See the [official GeoNames readme](https://download.geonames.org/export/dump/readme.txt) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **App delivery:** records are partitioned into compressed per-country packs and two-character search shards. The app fetches the relevant country pack when a country is opened and the matching search shard as a query is typed, avoiding an upfront download of the entire world dataset.
- **Coverage policy:** this is a broad global gazetteer of named features present in GeoNames, not a guarantee that every settlement, neighbourhood, locality or locally named place on Earth is represented. GeoNames itself explicitly disclaims completeness. Users can report missing locations for future source review.
- **Administrative hierarchy:** country packs retain GeoNames first-level divisions (level 1), second-level divisions (level 2), and available third-, fourth- and fifth-level divisions (levels 3–5). The level names and legal meaning differ by country; the application labels them as administrative divisions rather than assuming every first-level area is legally a "state". The level-2 and deeper division codes use complete parent paths so child navigation remains attached to the correct parent.
- **Legal distinction:** geographical features and administrative names are not legal documents and do not establish jurisdiction, boundaries, legal status or applicable laws. Legal content must be researched and verified separately.



## Worldwide subnational administrative boundary names

- **Datasets:** `data/admin-boundaries/{ISO2}.json.gz` country packs and `data/admin-search/{prefix}.json.gz` search shards, built by `scripts/refresh-geoboundaries.py`.
- **Source:** [geoBoundaries gbOpen API](https://www.geoboundaries.org/api), using the current release metadata endpoints for ADM1 through ADM5. The source provides administrative boundary names and identifiers; World Law Atlas stores the names and selected metadata, not polygon geometry.
- **Scope:** available first- through fifth-level administrative units. Names from ADM1 through ADM5 are placed in searchable administrative indexes; the country page exposes the supplied level 2–5 lists separately from the state hierarchy unless a safe cross-source parent match is available. Availability varies by country and level; the API catalogue itself describes the current metadata coverage and download availability.
- **Per-layer licensing:** each layer retains its own `boundaryLicense`, `licenseDetail`, `licenseSource`, `boundarySource`, and source URL. Licences are not collapsed into a single blanket licence. Users should check the displayed source licence before reusing data outside the application.
- **Attribution:** geoBoundaries (William & Mary geoLab); primary data providers are recorded separately for each layer. The API documents the boundary metadata fields and download URLs.
- **Important distinction:** geoBoundaries ADM levels are administrative classifications, not a universal statement that an area is legally a state, province or city. The application presents the source's administrative level and local canonical name without assuming identical legal powers across countries.


## Countries States Cities Database (supplementary ODbL collection)

- **Source project:** [dr5hn/countries-states-cities-database](https://github.com/dr5hn/countries-states-cities-database).
- **Release policy:** the importer discovers the newest non-prerelease upstream export release that contains the required city and county assets; it currently falls back to the pinned `v6.3.0-export.1` snapshot. The associated state list is fetched from the matching source tag.
- **Data files:** `data/csc/{ISO2}.json.gz` and `data/csc-search/{prefix}.json.gz`; the generated source manifest is `data/csc-search/manifest.json`.
- **Coverage:** source records for countries, state/subnational divisions, county-level or intermediate administrative units, cities, towns, localities and other place types. The source's own `level`, `type`, `parent_id`, `state_id`, and `county_id` values are retained where supplied.
- **Licence:** Open Database License 1.0 (ODbL 1.0). The CSC packs and search indexes are kept as a separate ODbL dataset, not silently merged into GeoNames or geoBoundaries. The exact licence and accompanying source notices are preserved in `data/csc/notices/`; review them before reusing individual data.
- **Attribution:** Contains information from Countries States Cities Database, made available under the Open Database License (ODbL). https://github.com/dr5hn/countries-states-cities-database
- **Changes:** records are normalised, partitioned by ISO alpha-2 country, and indexed for search. Original upstream IDs, local names, supplied translations and parent IDs are retained where available.
- **Coverage caution:** record totals do not prove that every village, neighbourhood or municipality is included. Classification and depth differ by country; the data is a supplementary source and individual links are not inferred when the source does not provide them.


## GeoNames multilingual alternate names

- **Source:** [GeoNames alternateNamesV2](https://download.geonames.org/export/dump/alternateNamesV2.zip), refreshed with the GeoNames dump.
- **Purpose:** adds language-tagged alternate, preferred, short, colloquial and historical names for the GeoNames records already present in the place packs. These are search aliases pointing to an existing GeoNames place ID, not duplicate places.
- **Output:** `data/place-alias-search/{prefix}.json.gz` and `data/place-alias-search/manifest.json`.
- **Licence and attribution:** GeoNames CC BY 4.0; GeoNames attribution is preserved in the manifest and repository documentation.
- **Metadata retained:** alternate-name ID, GeoNames ID, language code, source name, preferred/short/colloquial/historic flags and historical validity dates.
- **Coverage caution:** alternate names are community-contributed and are not guaranteed to contain every local spelling or language variant. The primary place record remains the authority for location attributes.
