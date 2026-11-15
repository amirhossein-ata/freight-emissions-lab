# Default emission factors per transport mode

Research for issue #7. Researched 2026-11-15.

## Summary

An **emission factor** (also called an *emission intensity*) says how much greenhouse gas is emitted to move one tonne of cargo one kilometre. It is written as grams of CO2-equivalent per tonne-kilometre (g CO2e per tonne-km). "CO2-equivalent" folds methane and nitrous oxide into one number, weighted by how strongly each warms the planet.

Every factor comes in two scopes:

- **Tank-to-wheel**: only what comes out of the exhaust while the vehicle moves (burning the fuel).
- **Well-to-wheel**: tank-to-wheel **plus** the emissions from producing and delivering the fuel or electricity (extraction, refining, transport, power generation). This upstream part is called **well-to-tank**. So well-to-wheel = well-to-tank + tank-to-wheel.

ISO 14083 (the international standard for transport emissions, 2023) and the GLEC Framework (the industry method from Smart Freight Centre that implements it) both require **well-to-wheel** for reporting. Tank-to-wheel is still useful because it is the part a carrier controls directly.

Order of magnitude, cleanest to dirtiest, per tonne-km (well-to-wheel):

| Mode | Rough well-to-wheel | Relative to sea |
| --- | --- | --- |
| Container ship | ~9–20 g | 1x |
| Rail | ~7–35 g | ~2x |
| Heavy truck | ~70–100 g | ~10x |
| Air | ~630–1,500 g | ~100x |

## Seed-ready table

One row per mode, from the GLEC Framework v3.0 (the latest version whose full text is freely downloadable; see caveats). Values are rounded to one decimal place.

| mode | tank_to_wheel_g_per_tonne_km | well_to_wheel_g_per_tonne_km | source |
| --- | --- | --- | --- |
| sea | 7.7 | 8.9 | GLEC Framework v3.0 (2023), Module 2 Table 16, container vessels, industry average, dry container: 76.9 / 89.0 g CO2e per TEU-km, divided by GLEC's default 10 tonnes per TEU |
| road | 64.0 | 84.0 | GLEC Framework v3.0 (2023), Module 2 Table 9, Europe, articulated truck up to 44 t, diesel, average/mixed load (60% load factor, 17% empty running) |
| rail | 23.2 | 30.2 | GLEC Framework v3.0 (2023), Module 2 Table 4, Europe, diesel traction, average/mixed load |
| air | 646.0 | 817.0 | GLEC Framework v3.0 (2023), Module 2 Table 1 (air), unknown aircraft type (55% belly / 45% freighter), long-haul over 1,500 km |

A note on the sea row: GLEC publishes container factors per **TEU-km** (TEU = twenty-foot equivalent unit, one standard 20-foot container). To get per tonne-km, divide by the cargo mass in one TEU. GLEC says to use 10 tonnes per TEU when the real mass is unknown (6 for light cargo, 14.5 for heavy). The conversion is ours, not a value GLEC prints.

## What each factor depends on, with ranges

### Container sea freight

- **Ship size**: bigger ships are far more efficient per container. UK government 2025 factors (tank-to-wheel) run from 12.5 g per tonne-km for 8,000+ TEU ships to 36.3 g for ships under 1,000 TEU.
- **Trade lane**: GLEC v3.0 well-to-wheel ranges from 49.9 g per TEU-km (Asia to North Europe, huge ships) to 256 g per TEU-km (intra-South America) for dry containers, about 5–26 g per tonne-km at 10 t per TEU.
- **Reefer (refrigerated) containers** roughly double the factor (industry average 172.2 g per TEU-km well-to-wheel versus 89.0 for dry).
- **Load factor and cargo mass per TEU**: GLEC assumes 70% of slots filled; tonnes per TEU swings the per tonne-km number by more than 2x (6 to 14.5 t).
- **Fuel**: heavy fuel oil, very-low-sulphur fuel oil, marine diesel, LNG, or bio/e-fuels. The well-to-tank share for fossil marine fuel is around 14% of well-to-wheel.
- **Distance definition**: GLEC's end-user factors include a +15% uplift because ships sail further than the shortest route.

### Road freight (heavy truck)

- **Truck size**: GLEC Europe diesel, average load, well-to-wheel: about 315 g for a 3.5–7.5 t rigid truck down to 84 g for a 44 t articulated truck.
- **Load factor and empty running**: the same 44 t truck is 72 g fully loaded ("heavy") and 134 g lightly loaded (30%), well-to-wheel.
- **Region**: North American defaults (from US EPA SmartWay carrier data) are higher: "general" trucking 83 tank-to-wheel / 100 well-to-wheel; truckload dry van 78 / 94. GLEC tells you to add 22% to European values for Asia and Africa, and 12% for temperature-controlled trucks.
- **Fuel**: diesel, biodiesel (HVO), CNG, LNG, bio-LNG, or battery electric. Battery-electric trucks have zero tank-to-wheel; all their emissions are in well-to-tank (the power grid).
- **Cross-check**: UK government 2025, articulated over 33 t, average load: 77.0 tank-to-wheel, 95.0 well-to-wheel.

### Rail freight

- **Traction**: the biggest driver. GLEC Europe, average load: diesel 23.2 tank-to-wheel / 30.2 well-to-wheel; electric 0 tank-to-wheel / 7.0 well-to-wheel (at the 2020 EU grid mix). EU average when traction is unknown: 16 well-to-wheel (62% of EU track is electrified).
- **Grid mix** for electric trains: a coal-heavy grid can make electric rail worse than diesel; a hydro or nuclear grid makes it near zero.
- **Cargo type**: GLEC Europe diesel ranges from 19.9 (cereals) to 65.1 (cars) well-to-wheel, because light, bulky cargo fills wagons with little mass.
- **Region**: US diesel average (from railroad fuel reports to the Surface Transportation Board): 13.4 tank-to-wheel / 16.2 well-to-wheel. US trains are long and heavy, so they are efficient.
- **Cross-check**: UK government 2025 freight train: 27.8 tank-to-wheel, 34.7 well-to-wheel.

### Air freight

- **Distance**: take-off and climb burn a lot of fuel, so short flights are worse per tonne-km. GLEC unknown aircraft type: short-haul (under 1,500 km) 1,075 / 1,359; long-haul 646 / 817 (tank-to-wheel / well-to-wheel).
- **Belly freight versus freighter**: cargo in the hold of a passenger plane ("belly freight") versus a dedicated cargo plane. GLEC long-haul: belly 768 / 971, freighter 498 / 629.
- **How emissions are split between passengers and belly cargo** (IATA Recommended Practice 1678, aligned with ISO 14083) changes the belly figure a lot.
- **Non-CO2 effects** ("radiative forcing", the extra warming from contrails and high-altitude nitrogen oxides) are **excluded** by GLEC and ISO 14083. The UK government publishes factors both with and without it; with it, long-haul is about 1.7x higher (899 versus 531 g tank-to-wheel). Do not mix the two.
- **Fuel**: GLEC excludes sustainable aviation fuel from defaults to avoid double counting.

## Where real carrier-specific values come from

Defaults are a last resort. ISO 14083 and GLEC rank data quality as: primary data (the carrier's own fuel and cargo records) first, then modelled data, then defaults.

- **Ocean**: carriers report per-trade-lane factors through the **Clean Cargo** initiative (Smart Freight Centre), which is where GLEC's container defaults come from. Large carriers also publish their own calculators. EU MRV and IMO DCS fuel-consumption reports give per-ship data.
- **Road (North America)**: **US EPA SmartWay** collects fleet fuel and load data from carriers; partner carriers can give shippers carrier-specific g per tonne-mile.
- **Road (Europe)**: carrier fuel records, telematics, or modelled values from tools that use HBEFA (the European Handbook of Emission Factors for Road Transport).
- **Rail**: US Class I railroads publish ERTAC-method calculators; European operators publish their own, and **EcoTransIT World** models train-level values.
- **Air**: airlines report under **CORSIA** (the ICAO carbon scheme) and IATA RP 1678; the **ICAO Carbon Emissions Calculator** models per-route fuel burn.
- **Accredited tools**: Smart Freight Centre accredits calculators (for example EcoTransIT World) as GLEC/ISO 14083 conformant.

## Caveats

1. **GLEC version.** The latest version is **GLEC Framework v3.2 (October 2025)**. Its PDF on Smart Freight Centre's site returned "Access Denied" when fetched, and its detailed default values are in a spreadsheet available on request to Smart Freight Centre members and accredited tools. So the seed table uses **v3.0 (September 2023)**, read directly from the PDF. v3.2 was described by secondary sources as a minor revision: updated container factors (latest Clean Cargo report), North American road values (SmartWay 2024), some fuel factors, and new India values. Secondary listings of v3.2 (Climatiq) show long-haul belly air at 775 tank-to-wheel / 936 well-to-wheel, close to v3.0's 768 / 971. **Expect v3.2 numbers to differ by up to roughly 10% from the table above; they have not been verified against the v3.2 source.**
2. **Two respected sources disagree on sea.** GLEC container factors (about 8.9 g well-to-wheel at 10 t per TEU) are roughly half the UK government's (19.8 g). The difference is mostly the tonnes-per-TEU and load-factor assumptions. Treat container per tonne-km factors as uncertain by about 2x.
3. **Warming-potential basis.** GLEC v3 uses the IPCC's sixth assessment (AR6) weights for methane and nitrous oxide; the UK government factors use the fifth (AR5). The effect is small for fossil fuels but means the two sets are not strictly interchangeable.
4. **Electric modes.** For electric trains and trucks, tank-to-wheel is 0 by convention, and everything sits in well-to-tank. A single "rail" row hides this; a later version of the schema may want rail split by traction.
5. **Defaults already include empty running and average load.** Do not apply a second load-factor adjustment on top of a default.
6. **EcoTransIT World**: its methodology report (v4.1) was found but not read in detail; GLEC's European rail tables are themselves derived from it.

## Sources

- GLEC Framework v3.0 (Smart Freight Centre, September 2023), Module 2 default values, PDF mirrored by ECTA: https://knowledgeplatform.ecta.com/wp-content/uploads/2023/09/2023_GLEC_FRAMEWORK_v3.0_September.pdf
- GLEC Framework v3.2 (October 2025), official PDF (access denied when fetched): https://smart-freight-centre-media.s3.amazonaws.com/documents/GLEC_FRAMEWORK_v3.2_21_10_25_1.pdf
- GLEC programme page: https://www.smartfreightcentre.org/en/our-programs/global-logistics-emissions-council/
- UK government greenhouse gas conversion factors 2025 (full set, sheets "Freighting goods" and "WTT- delivery vehs & freight"): https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025
- ISO 14083:2023, Greenhouse gases: quantification and reporting of emissions arising from transport chain operations: https://www.iso.org/standard/78864.html
- EcoTransIT World methodology report v4.1: https://www.apllogistics.com/wp-content/uploads/2026/04/EcoTransIT_World_Methodology_Report_Version_4.1_V2.pdf
- Summary of v3.2 changes (secondary): https://searoutes.com/en/blog/glec-framework-v3-2-2025
- Clean Cargo (ocean carrier data): https://www.smartfreightcentre.org/en/our-programs/clean-cargo/
- US EPA SmartWay: https://www.epa.gov/smartway
