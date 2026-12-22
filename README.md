# Jocasta

A free, open source research site for following what's happening in the world, where every conclusion can be traced back to the evidence behind it.

Live: https://t4zc4t.github.io/Jocasta/

The name comes from the fictional AI in Marvel. This is an independent project and isn't affiliated with or endorsed by Marvel.

## The idea

Most dashboards show you a dot on a map and expect you to trust it. I want Jocasta to show where every record came from, whether other sources back it up independently or just repeat it, and what was known on any earlier date. Evidence first, everything else after.

## Where it stands

Still early. Real data comes from two sources: the UCDP Georeferenced Event Dataset for 2024 and 2025, and the last 30 days of GDELT. The public site shows them from static data files, and your own machine can run the full local API on top of them.

What works today:

- a dashboard in two themes with a world map, search, filters and a date range, deployed to GitHub Pages on every push
- map points that group into clusters, so thousands of events stay readable
- a detail panel for each event showing the evidence behind it and every version of the record
- an evidence core in Python with sources, claims, evidence links and versioned events
- an append-only SQLite store that refuses edits and deletes, and can replay what was known at any past moment
- an "As of" date on the local dashboard that replays the map, feed and event details to a past day
- a read-only local API over that store, which the dashboard picks up when it's running
- an importer for UCDP GED that rounds every position to about 11 km
- a data export that the site build runs, so the public site shows real events, their history and their evidence without a server
- an importer for GDELT 2.0 that keeps fighting, assaults, mass violence and protests, and leaves the rest of its feed out
- a strategic atlas from Wikidata: air bases and military radar stations, naval bases, submarine bases and naval dockyards, army bases, barracks, garrisons and missile bases, the main sea chokepoints, and energy sites (nuclear power plants, LNG terminals, oil refineries and offshore wind farms)
- daily ship traffic through 28 sea chokepoints from IMF PortWatch, on the Movement page
- Dark Watch on the Movement page: military aircraft that suddenly stop broadcasting, come back somewhere they couldn't have flown to, or lose their GPS fix
- a Forces page with nuclear arsenals per country, military spending and personnel for 175 countries, and the latest year's arms deals

The full plan is in [docs/ROADMAP.md](docs/ROADMAP.md).

## How it works

Every record goes through three steps:

1. **Observe.** A record is captured with a timestamp from a source listed in `api/src/jocasta/sources.toml`, along with that source's licence and terms.
2. **Corroborate.** It's traced back to where it came from, and other sources are checked for agreement that's actually independent, not one report repeated.
3. **Assess.** A judgement is recorded with its uncertainty. Nothing is ever overwritten: a change is a new version, so you can still see what was known on any earlier date.

Where the data comes from on screen:

- **Local data.** The local API is running on your machine, so the dashboard reads the evidence store directly, including the evidence behind each event. The "As of" box replays the dashboard as it was known at the end of a past day.
- **Published data.** No API, so the dashboard reads the monthly data files the GitHub Pages build makes. On every deploy it downloads UCDP GED, imports the years set in the workflow, pulls the newest GDELT files into a cache it keeps between runs (`--keep-days 30`) and runs `python -m jocasta.export`. These files carry the events, their history and the evidence behind them.
- **Demonstration.** Neither is there, so it shows synthetic sample records.

A few rules the map follows:

- Nothing is a live feed, and there are no live or operational positions. The site rebuilds every day (and on every push), so GDELT is at most about a day old and goes back 30 days.
- Positions from both sources are rounded to about 11 km.
- The Type and Source boxes narrow the map and feed to conflict or protest events, and to one source.
- The Air, Sea, Sites and Energy layers are the strategic atlas: permanent, publicly documented places. Air, Sea and Sites are military only (air bases, naval air stations and military radar stations on Air; naval bases, submarine bases, naval dockyards and the main chokepoints on Sea; army bases, barracks, garrisons, camps and missile bases on Sites), built from Wikidata (CC0) by `python -m jocasta.atlas` on every deploy. Each layer clusters in its own colour. Places with an end date on Wikidata (closed bases and the like) are dropped, positions are rounded to about 1 km, and police or gendarmerie barracks, outposts, forward operating bases and listening stations are left out. Energy holds nuclear power plants, LNG terminals, oil refineries and offshore wind farms, and drops any that Wikidata marks as closed, planned, cancelled or still being built. Undersea cables aren't on it, since no free source has their full routes. The map opens on events only, the Atlas page switches to the four atlas layers.
- The Movement page shows ships per day through each chokepoint, the last 7 days against the past year, from IMF PortWatch (`python -m jocasta.movement`). These are counts from satellite AIS, never single ships, and PortWatch runs about a week behind. Sources: UN Global Platform; IMF PortWatch (portwatch.imf.org).
- Dark Watch runs every 30 minutes from `.github/workflows/darkwatch.yml` (`python -m jocasta.darkwatch`) and keeps its state and feed on the `watch-data` branch, which the Movement page reads directly. It pulls every aircraft tagged military from adsb.fi open data (personal, non-commercial use, credited and linked on the page) and logs three kinds of event: **went dark** (was airborne above 10,000 ft and over 120 kt, then vanished while at least three other aircraft within 100 nm of its last position are still heard, so it isn't just out of range), **back** (a dark aircraft reappears, with how long it was gone and how far it moved, flagged when that would need more than 1,300 km/h) and **GPS lost** (its position integrity drops from good to zero mid-flight, the usual sign of jamming or spoofing). Each aircraft also gets the state its ICAO 24-bit address block is allocated to (`icao_blocks.toml`, from the ICAO Annex 10 allocation table), which says where it's registered, not who flies it. Every run also looks at up to 10 areas about 250 nm wide and counts every aircraft above 10,000 ft by its NACp (position accuracy). Like [gpsjam.org](https://gpsjam.org), a 1 x 1 degree square is a **GPS interference zone** when at least 2% of the aircraft over it in the last 24 hours report a poor fix (NACp below 8), and a strong one from 10%, with at least 20 aircraft counted and at least 2 of them reporting a poor fix. Military-flagged aircraft are left out of that count since many send a zero fix all the time. Areas are picked where military aircraft lost their fix or zones were already found, two from a list of places with long running interference (the Baltic, Gulf of Finland, Finnmark, Black Sea, Eastern Mediterranean, Lebanon, Syria and Iraq, Persian Gulf, Caucasus, Korea, Myanmar) taking turns, plus a few going round the world each run. Events and zones show on the Movement page map. Only aircraft that broadcast can be seen at all, and many military aircraft rarely do. Ships and submarines aren't covered yet. Positions in the feed are rounded to about 11 km and registrations are never published.
- The Forces page is built by `python -m jocasta.forces`. Warhead estimates for early 2026 follow the Federation of American Scientists' Status of World Nuclear Forces and live in `api/src/jocasta/nuclear.toml`, with first test years, delivery systems and treaty status. Spending and personnel come from the World Bank's World Development Indicators (CC BY 4.0, which takes them from IISS and SIPRI), latest year per country; personnel figures are older than spending. The Arms deals card comes from the SIPRI Arms Transfers Database through `python -m jocasta.deals`: the transfer register for the latest full year SIPRI has published (every deal with an order or delivery that year), ranked by SIPRI trend-indicator value (TIV) of what was delivered. SIPRI updates once a year in March, so the register is cached and only fetched when a new year may be out. Only one year is kept and SIPRI's comments are left out, which stays within SIPRI's fair use terms (non-commercial, under a tenth of the database, SIPRI named), and the card carries SIPRI's credit line as its terms require.
- GDELT is coded by machine from news, so its events stay unverified, and its claims only "mention" an event. Rows with the same day, rounded place and kind of event are merged into one event, with each news report kept as its own claim. Actor names are left out, since they can be private people.
- No country borders are drawn, and place names imply no position on any disputed territory.

## Layout

```
web/    the dashboard (React, TypeScript, Vite, MapLibre)
api/    the evidence core and local API (Python, uv, FastAPI, SQLite)
docs/   roadmap and notes
```

## Running it

On Windows, double-click `boot.cmd`. It sets everything up, loads some demo records, starts the API and the dashboard, and opens it in your browser. Close the two small windows it opens to stop it.

To do it by hand instead:

The dashboard needs Node 26 or newer:

```
cd web
npm install
npm run dev
```

The evidence core needs [uv](https://docs.astral.sh/uv/), which installs the right Python by itself:

```
cd api
uv sync
uv run pytest
uv run uvicorn jocasta.app:app --host 127.0.0.1
```

To pull the last hour of GDELT into your local store (raise `--files` for more, each file is 15 minutes):

```
uv run python -m jocasta.importers.gdelt --files 4
```

With both running, the sidebar card on the dashboard shows the API as online. The API docs are at http://127.0.0.1:8000.


## License

The code is MIT licensed, see [LICENSE](LICENSE). That doesn't change the terms of any third party data, maps or other material it uses, which keep their own licences.

## Disclaimer

Jocasta is a research project built from public, lawfully accessible information. The data may be incomplete, delayed, wrong or biased. An observation isn't proof of its cause, and a forecast isn't a certainty. Nothing here is official or military grade intelligence.
