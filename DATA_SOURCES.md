# Data sources, attribution and coverage

World Law Atlas keeps legal documents separate from geographic navigation datasets. Geographic records help users select a jurisdiction; they do not establish what law applies there.

## Global country and area directory

- **Dataset:** `data/world-jurisdictions.json`
- **Source:** [mledoze/countries](https://github.com/mledoze/countries), the `countries.json` dataset.
- **Licence:** Open Database License (ODbL) 1.0. The source repository publishes its database under ODbL; this transformed database remains subject to the applicable database licence terms. See the source repository's LICENSE and the [ODbL text](https://opendatacommons.org/licenses/odbl/1-0/).
- **Transformation:** World Law Atlas selected commonly used country/area fields including names, ISO codes, geographic region, capital, flag and independent / UN-member indicators. The source dataset's order was sorted alphabetically.
- **Coverage:** 250 country/area entries in this snapshot. This is not a claim that there are 250 sovereign states. The directory includes territories and other country/area records. The UN M49 statistical classification is useful context, but statistical region groupings are not a statement about political status or recognition: [UN Statistics Division — M49](https://unstats.un.org/unsd/methodology/m49/).

## Nigeria administrative divisions

- **Dataset:** `data/nigeria-administrative-divisions.json`
- **Source:** [Open Admin Data — Nigeria Administrative Divisions](https://github.com/open-admin-data/nigeria-administrative-divisions).
- **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0). Attribution: **Open Admin Data — Nigeria Administrative Divisions (CC BY 4.0)**. [Licence text](https://creativecommons.org/licenses/by/4.0/).
- **Coverage in the source snapshot:** 37 state-level entities (36 states plus the Federal Capital Territory), 774 Local Government Areas and 8,799 wards. The source dataset reports a 2026-06-01 update.
- **Transformation:** The data is reshaped into a nested country → state/FCT → LGA → ward hierarchy. Geographic coordinates are retained where present. State capital names are included as a separate field for navigation.
- **Important terminology:** LGAs are Local Government Areas, not cities. Wards are ward-level administrative records, not a complete town, village or neighbourhood gazetteer. The interface labels these administrative levels explicitly.

## Nigeria state capital references

- **Reference:** [Independent National Electoral Commission (INEC) — State Offices](https://www.inecnigeria.org/about/state-offices/).
- Used as a cross-reference for Nigeria's state / FCT administrative structure and capital / office locations. The Federal Capital Territory is displayed as a territory, not as one of Nigeria's 36 states.

## Additional populated-place source identified, not yet imported

- **Dataset:** [GISGeeks — Nigeria Populated Places (GeoNames cities500)](https://gisgeeks.com/datasets/nigeria-populated-places).
- The published page describes 928 populated places (cities500: places with population of 500 or more plus administrative seats), release 1.0.0 dated 2026-11-14, under CC BY 4.0, derived from GeoNames.
- This dataset has been identified as a suitable additional city / town layer, but it is **not currently included** in the app's committed data file. The present Nigeria navigation includes state capitals plus the administrative LGA / ward hierarchy, and does not claim to enumerate every city, town or village.
- When imported, the exact fields, parent assignments and required attribution must be retained and checked.

## Data quality and legal status

- A geographic record is not evidence that a constitution, statute, bylaw or regulation exists.
- Country and subnational navigation coverage is distinct from legal-document coverage.
- No legal document should be labelled current or verified until its official source, jurisdiction, effective date, legal status and version have been checked.
- Place datasets have different scopes and thresholds. A populated-place extract is not necessarily an exhaustive register of every inhabited location.
