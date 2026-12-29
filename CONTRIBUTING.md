# Before you change anything

Read this whole file before you touch the code, then the README. It applies to every change, small fixes too.

Everything down to "This project" is the shared part. It's worded the same in every one of my repos, sites, bots and extensions alike, so when a shared rule changes, change it in every repo's copy in the same go. A check in each repo compares this part with site-starter's copy and fails when they differ. The part from "This project" on belongs to this repo only: how changes go live here, its own decisions, a map of the code, what has broken before and a dated log of my decisions.

## When something breaks, or there are two ways to do it

Stop and ask me before going on. That covers a failing build, test or workflow, an API or site that refuses requests, data that looks wrong, and any choice between two approaches. Don't work around it quietly and tell me afterwards.

## Keeping this file current

- When I set a new rule, criteria or logic, write it into this file in the same task, in plain words. A rule for this repo goes under This project. A rule for every repo goes into the shared part of every repo's file, worded the same, starting with site-starter's copy.
- When the code's layout changes (a new folder, data file, workflow, page or shared helper), update the site map in the same commit.
- When something breaks and you find the cause, add a line under Watch out for, so it doesn't happen twice.
- Every decision I make gets a dated line in the decisions log at the end of this file, with the reason in a few words. The Decisions list holds only what's true now, so change it too when a decision replaces an old one.
- If anything you were told elsewhere disagrees with this file, ask me which one is right, then fix the wrong one.
- Every new project starts from the site-starter repo: this shared part, the rules check and an empty This project section.

## How changes go live

- Build on a preview first (a branch preview or a local run), check every page you touched, and only then show me.
- It goes live only when I say live.
- Commit messages are a few plain words starting with a capital letter, like "Add rankings page". No prefixes like feat: or fix:, no full stop, no body. A commit that only changes the look is "Minor UI patches".
- Commits are authored as Foraxsys with the account's noreply address. No co-author lines, tool names, session links or generated-by footers anywhere: commits, PRs, code, comments or the built site.
- Read the commit message and the diff back before every push.
- After fixing anything that runs by itself (a scheduled job, a workflow, a timer), run it by hand once straight away, watch it to the end and check what it wrote. Never wait for its next turn to find out.
- Keep libraries, actions and runtimes on their latest versions and check for known vulnerabilities.
- Images and charts carry no embedded generator metadata.

## Keeping the code clean

- Read the site map before adding anything. New code goes where its kind already lives, and a new file gets a plain, specific name, never something like utils2 or new.js.
- Reuse what's there: the shared helpers, pager, tabs, pickers and data loaders. Don't write a second version of something that exists or copy a block to tweak it, extend the original.
- One source for each piece of data and each rule. Where the same logic has to live in two places, the site map says so, and both change together.
- After replacing or moving a block, check that every name it used is still defined and that nothing else relied on what was removed.
- Take out dead code, unused files and debug output in the same change. No commented-out code left behind.
- Comments are short and plain. Files and functions stay focused on one job.
- A data job never replaces good data with less. A failed or partial fetch keeps the last good copy.
- When a script, stylesheet or data file changes shape, change its version or cache key so a browser never mixes old and new copies.
- Run the tests and a local preview before every push. A test that quietly skips counts as a failing one.
- Secrets live only in the repo's secrets, never in code or committed files.

## Page rules

They cover everything a project shows: site pages, popups, settings pages, panels and bot embeds. Where a rule only makes sense for a website, like page height, it applies to the sites. Check every page you changed against this list before showing it. When a page is edited, recheck the whole page, not only the part you edited.

Text
- Titles, short labels, bare numbers and one-line notes only. No intro paragraphs, explaining subtitles or method notes on screen, those go in the README.
- Short wording on every page, never the full wording for something obvious. A count goes in brackets after its name, Erangel (6), not "Erangel, 6 matches". A table heading is a word or the usual short form (Pts, Place, Kills). Text the page works without comes out.
- No leftover or placeholder text.
- Never name, list, link or credit data sources on screen. The only exceptions are a credit a licence legally requires, which I decide on, and the filing links on Market Study.
- No decorative foreign-language text.
- Never write the same name twice, like a tag next to its own name.

Layout
- No blank space. Cards side by side are the same height and fill their row, a lone last card takes the full row, the footer stays at the bottom.
- Cards stay a fixed size. Long lists page in place (‹ 1–8 of N ›), charts don't grow, no "Show all". Use one card with tabs or a switch instead of ragged grids or split pages.
- Every page is about the same height at desktop width, roughly 1,500 to 1,850px. Fill a thin page with useful side cards or merge it with another, don't leave it short or stretch it long.
- An empty chart or card drops out with one short line saying what's missing. A filter that leaves little data still fills the page, for example by showing every state together instead of a tab per state.
- Nothing repeats on a page, matching text in a row wraps the same way, nothing overlaps at any width.
- The header never scrolls sideways or gets cut off. When its links don't fit on one row, on phones and small tablets, it keeps only the logo with the name, the site-wide picker if there is one, and a menu button. The links to pages or sections open from it in a two-column panel under the header, the current one marked, with the theme switch below them. A tap outside, Escape or picking a link closes it. Check it at 320, 360 and 412px wide and in both themes.
- A site that doesn't have this phone menu yet gets it with its next change, whatever that change is.
- Cards show only what matters. Details already on an item's own page aren't repeated on its card.
- A redesign is a proper rethink, never a patch.

Data
- Accurate and consistent everywhere, no duplicates of one item, no stale states like a finished event still showing Live.
- Everything updates by itself, and every fix has to hold for all items without me checking each one.
- Show data on our own pages instead of linking out to other sites.
- Don't show anything that doesn't work right now: no empty feature boxes, no video or live parts when nothing is live.

Controls
- Pickers and dropdowns are custom and good looking, with logos where they help, search and keyboard support, each item shown once and sensible defaults. Never the browser default.
- No duplicate filters on a page.
- Charts adapt to how much data there is and react to filters.
- Rows and cards open their item on click.
- Live parts move by themselves at a sensible speed, with controls where they help.
- A loading animation only when a page really needs the time. Motion stays smooth.

Look
- Never generic or template looking.
- The homepage is attractive and smart, not crowded or repetitive.
- A polished footer with grouped page links.
- Icons, logos and artwork are artistic and original, never machine-made looking, and share images are rich, not bland. Show me a preview and get my OK before pushing any of them.

Security
- Strict security headers, right click and dev-tools shortcuts blocked, a console warning against pasting code.
- No personal details anywhere: no real names, gamer tags or personal addresses in pages, links or code.

## Suggest these first

Some choices depend on the project. For these, tell me in a line or two what you plan and wait for my OK: theme, a global filter, where data and logos come from, hiding inactive items, live features and refresh speed, video, and extras like share images, spoiler-free mode, a season recap, add to calendar or RSS. Smart ideas are welcome too, pitch them at the start and wait for my OK.

# This project

Jocasta is a free, open source strategic research workstation, live at t4zc4t.github.io/Jocasta.

## How changes go live here

- Every change goes on its own branch with a plain, specific name and comes in as a pull request, still small and daily. No direct pushes to main.
- PR titles are a few plain words like a commit message, the description one or two short lines.
- PRs are opened and merged in my browser, never through the API. Squash merge only, and the branch is deleted on merge.
- The Checks workflow (API tests and lint, web lint and build) has to pass before a PR is merged.
- I sometimes edit on GitHub, so fetch before you push.
- Every push to main deploys through the Deploy site workflow to GitHub Pages.

## Decisions

- Theme is the Dazai look, Port Mafia dark by default and Detective Agency light.
- No country border lines on the map, with the note that place names imply no position on disputed territory.
- Air and Sites layers are military only, nothing civil or commercial.
- The Energy layer shows nuclear power plants, LNG terminals, oil refineries and offshore wind farms from Wikidata, only ones that are running. No undersea cables, since no free source has their full routes.
- The old no live or operational positions rule is gone: use what is free and safe for the site.
- UCDP comes from the free CSV download, no token. Demo seed data only goes into an empty database.
- No on-screen credit for the nuclear data, its source stays in nuclear.toml and the README. Credits that a source's terms require, like GDELT's and adsb.fi's, stay.
- Forces data: do what's possible now, upgrade later.
- Arms deals come from SIPRI, the latest published year only, with SIPRI's credit line on the card as its terms require.
- On hold until I say: ships.
- Only UCDP 2024 and 2025 are loaded, older years are skipped.

## Site map

How it fits together: api/ is the evidence core (append-only SQLite store, every change a new version) with a read-only local API. On every deploy the Deploy site workflow imports UCDP and GDELT, builds the atlas, movement, forces and deals files and exports static monthly JSON into web/public/data. The dashboard in web/ reads the local API when it's running, the published files when it isn't, and sample data when neither is there.

Folders
- web/src/: App.tsx (the dashboard, its tabs and the phone menu), components/ (WorldMap, EventPanel, Forces, Deals, Chokepoints, DarkWatch, WatchMap, AtlasPlaces (the Atlas page's paged place list with its country and type ranking, built on the same list and ranking styles as Deals), the shared Pager and Picker that every paged list and dropdown uses, and MapGuard that wraps every map), lib/ (api.ts for the local API, published.ts for the static files, atlas.ts, theme.ts, dismiss.ts that closes the notes and phone menu on Escape or a tap outside), data/ (sample.ts demo records, fromApi.ts).
- api/src/jocasta/: store.py (the store and replay), event.py, claim.py, source.py (the models), app.py (the read-only API), export.py (static files), importers/ (UCDP, GDELT), atlas.py (military places and energy sites from Wikidata), movement.py (chokepoint traffic), forces.py (nuclear.toml plus World Bank numbers), deals.py (SIPRI arms deals), darkwatch.py, jamming.py and icao.py (Dark Watch), sources.toml (every source with its licence and terms), seed.py (demo data).
- api/tests/: the pytest tests.
- docs/ROADMAP.md: the long-term phases and the lines it won't cross.
- boot.cmd: one-click local launch on Windows.

Workflows
- Deploy site: on every push and twice a day (02:41 and 14:19 UTC), builds the data and the dashboard and publishes to GitHub Pages. Every atlas, movement, forces or deals file that builds cleanly is saved to the data-backup branch as one amended commit. When one of those jobs fails, the deploy puts back the copy from data-backup, or the live copy if the backup has none.
- Checks: on every pull request, runs the API tests and lint and the web lint and build.
- Dark watch: every 30 minutes, started by an outside timer on cron-job.org (22 and 52 past the hour, using a GitHub key that only has Actions access to this repo), with GitHub's own schedule kept as a backup. It keeps its state and feed on the watch-data branch as one amended commit, which the Movement page reads directly.

Running it
- web: npm install, npm run dev (Node 26).
- api: uv sync, uv run pytest, uv run uvicorn jocasta.app:app --host 127.0.0.1
- Or boot.cmd on Windows.

## Watch out for

- Never run uv inside the PC's api/ folder from another machine, it tries to rebuild the Windows .venv. Work on a separate copy with JOCASTA_DB pointing at the database.
- Big imports go into a local copy of the database first, writing SQLite over a network mount is very slow.
- SIPRI's terms only allow free use for less than a tenth of its database, so never load more than one year of deals.
- GitHub drops a lot of scheduled runs, so schedules are kept thin and every run is safe to repeat. Dark Watch ran only 4 to 6 times a day on GitHub's schedule alone, which is why the outside timer starts it.
- A GPS zone needs at least 2 aircraft with a poor fix. One odd receiver painted false zones before.
- A map that couldn't start, in a browser without WebGL, took the whole page down and left it blank. Every map sits inside MapGuard, so it drops to one line and the rest of the page stays.
- Every deploy builds the data from scratch, so a failed fetch used to drop that file from the live site. A World Bank timeout emptied the Forces page, and PortWatch's shared request limit (it answers with an error, not an empty list) emptied Movement. Failed jobs now put back the last good copy from the data-backup branch, and Movement retries a busy minute and never writes an empty file. Keeping only the live copy wasn't enough, since the live Movement file was already empty by then.

## Decisions log

- 2026-11: Direct commits to main while the base is built, PRs later.
- 2026-11: No border lines on the map, to stay clear of disputed territory.
- 2026-11: UCDP comes from the free CSV, no token. Dazai redesign of the frontend.
- 2026-12-13: Air and Sites layers are military only. No on-screen credit for the nuclear data. The old no live positions rule dropped.
- 2026-12-13: Dark Watch runs on GitHub Actions.
- 2026-12-14: Ships skipped for now.
- 2026-12-21: An outside timer (cron-job.org) starts Dark Watch every 30 minutes, since GitHub's schedule fired only 4 to 6 times a day. Older UCDP years skipped, they aren't important for the site now.
- 2026-12-21: Moved to branches and pull requests, squash merge only, with a Checks workflow that has to pass first.
- 2026-12-21: Build the arms deals tracker from SIPRI, ships from the Finland and Norway open feeds, and undersea cables and energy sites next. SIPRI's credit shows on the deals card since its terms require it.
- 2026-12-21: The shared rules' master copy moved to site-starter, which is public, so no repo names another project.
- 2026-12-22: Ships skipped for now, since no free feed shows warships.
- 2026-12-22: Energy sites go on the atlas from Wikidata, undersea cables skipped since only OpenStreetMap has routes and it needs an on-screen credit.
- 2026-12-22: Failed data jobs keep the live copy, after a World Bank timeout emptied the Forces page and PortWatch's request limit emptied Movement.
- 2026-12-22: Phone menu made a rule for every site, rows of header links were getting cut off on phones. This site gets it with its next change.
- 2026-12-22: Good data files are backed up on their own data-backup branch, so a failed source never leaves a page empty. Movement got its 28 chokepoints back from the 21 Dec build.
- 2026-12-27: A job that runs by itself gets run by hand once right after a fix, made a rule for every repo, waiting for the next turn leaves a bad fix standing for hours.
- 2026-12-30: Short labels, short table headings and no text a page works without made a rule for every repo, long wording for obvious things looked bad on the pages.
