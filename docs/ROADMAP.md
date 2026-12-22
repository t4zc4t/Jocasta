# Roadmap

Jocasta is meant to be a free, open source research site for following what is happening in the world, where every conclusion can be traced back to the evidence behind it. This is a long project. The plan below is the order I want to build it in, and it will change as I learn what works.

## How it will run

No paid servers. Scheduled jobs on GitHub Actions fetch data from sources whose terms allow it, check it, and publish versioned data files. The website is static on GitHub Pages and reads those files in the browser. The same code also runs locally for offline research.

## Where it stands

Done so far:

- dashboard in two themes with a clustered map, search, filters, a date range and an event detail panel
- live deploy to GitHub Pages on every push
- evidence core in Python: sources, claims, evidence links and versioned events
- append-only SQLite store that can replay what was known on any past date
- read-only local API over the store, which the dashboard uses when it's running
- replay in the local dashboard: an "As of" date for the map, feed and event details
- a source registry and an importer for UCDP GED
- real UCDP data for 2024 and 2025 on the public site, built into static files on every deploy, evidence included
- a GDELT importer for recent fighting, assaults, mass violence and protests
- a strategic atlas from Wikidata: military air, sea and army bases, the main sea chokepoints, and running energy sites
- daily ship counts through 28 sea chokepoints from IMF PortWatch
- Dark Watch every 30 minutes: military aircraft that go dark, come back somewhere they couldn't have flown to, or lose GPS, plus GPS interference zones
- a Forces page with nuclear arsenals, military spending and personnel, and the latest year's arms deals from SIPRI
- pull requests with tests and a build check before anything reaches main

## Phases

### 1. Evidence core

The base everything else stands on. Sources with their licences, claims, links between claims and events, and full version history. Done, including the replay view and real data on the public site.

### 2. First real data

Start with one historical dataset whose licence clearly allows reuse: UCDP, now in for 2024 and 2025. Then GDELT for recent event discovery, now in too. Each source gets its terms checked first and written into its source record. Rate limits get respected and cached so jobs never hammer anyone.

### 3. Situational picture

Global event map, timelines, regional views, and a freshness and confidence label on everything shown. Duplicate reports collapse into one event, with the original source marked.

### 4. Strategic atlas

Publicly documented, permanent places only: bases, ports, airfields, chokepoints, undersea cables, energy and trade infrastructure. Plus treaties and sanctions. Every entry cites where it came from. Bases, chokepoints and energy sites are in. Undersea cables wait for a free source with full routes, and treaties and sanctions aren't started.

### 5. Observatories

Separate views for conflict, aviation and maritime trends, disasters and humanitarian crises, publicly reported cyber incidents, elections and diplomacy, arms transfers (SIPRI), and economic pressure like trade, commodities and currencies. Arms transfers, chokepoint traffic and Dark Watch for military aircraft are in. Ships wait for a free feed that shows warships.

### 6. Analyst tools

Investigation workspaces, an entity graph of states, organisations and events, before and after satellite comparison from free imagery (Sentinel-2), and a report builder that keeps citations attached.

### 7. Smarter layers

Change detection against regional baselines with a plain reason for every alert, scoring of independent corroboration versus copied reporting, multilingual news clustering, and an optional copilot that runs on a local model. None of this is required for the site to work.

### 8. Forecasting lab

Last on purpose. Regional forecasts tested only on past periods they never saw, compared against a simple baseline, with uncertainty shown and failures reported honestly.

## Research questions

- Can it tell independent corroboration apart from the same report repeated?
- Can regional baselines cut noisy alerts but keep the changes that matter?
- Does putting evidence first make checking claims faster?
- Can past assessments be rebuilt exactly from versioned records?
- Can a forecast beat a plain historical baseline on unseen periods?

## Lines it won't cross

- No tracking of private individuals, no people search.
- Live data only from free sources whose terms allow it, and only what's safe to publish.
- Map coordinates are rounded to about a kilometre.
- No country borders are drawn, since many are disputed. Place names don't imply any position on disputed territory.
- Every source is used within its licence, attribution and rate limits. Unknown terms are treated as "no".
- Nothing claims to be official or military grade intelligence.
