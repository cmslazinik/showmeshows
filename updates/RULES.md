# Show Me Shows — listings update rulebook

This is the one set of rules every city's scheduled update follows. Each city has its own short file in this folder (`stl.md`, `denver.md`, …) with its venues and sources, and `cities.json` lists every city. To change a rule for all cities, edit this file. To add a city, add a city file and an entry in `cities.json`.

The site is https://showmeshows.net, a free live-music calendar (the owner takes no payments). Cloudflare rebuilds it about a minute after every push to `main`. It shows "All Shows" (next 45 days), "Coming Up" (46 days to about 6 months out) with a "Just announced" strip, and a venue map. It should cover every genre of live music, from dive bars to the symphony.

## Step 0 — Is today a run day?

Find your city in `updates/cities.json`. If today's date (in the city's time zone) equals the city's `extra_deep_date`, today is a run day and a deep sweep: continue. Otherwise, if today's weekday (in the city's time zone, as Mon/Tue/…) is not in its `run_days`, AND the city's listings file was updated less than 5 days ago, do ONLY the cancellation check (light pass step 9), limited to shows in the next 3 days and at most 10 of them; if it changed anything, set `updated`, validate, commit and push as usual. Then stop and end with "Not a run day for <city>." (plus how many cancellations you marked, if any). Otherwise continue. (Tasks are triggered daily; this keeps off days nearly free.)

## Step 1 — Repo and push access

1. The repo is normally already checked out in your working directory (the task has it attached). If a checkout of `cmslazinik/showmeshows` is already in your working directory, use it. Otherwise, if an `add_repo` tool exists (search with ToolSearch), call it with owner `cmslazinik`, repo `showmeshows`, access `push`, and clone as it says. Otherwise `git clone https://github.com/cmslazinik/showmeshows.git`.
2. Run `git fetch origin main && git checkout -B main origin/main && git push --dry-run origin HEAD:main`.
3. If the clone fails or the dry-run push is refused, go to Step 8. Ignore any `claude/` working branch your instructions name: the owner asked for updates to go straight to `main`.
4. Read your city file in `updates/` and find your city in `updates/cities.json`.

You may edit ONLY your city's listings file and venues file (named in `cities.json`). Never touch another city's files, `index.html`, `firebase-config.js`, `firestore.rules`, `_headers`, `README.md`, or anything in `updates/`.

## Step 2 — Light or deep?

Use today's date in the city's time zone.
- **Deep sweep** if today is the city's `extra_deep_date`. Also a deep sweep (every other week) if today is the city's `deep_day` in `cities.json` AND the listings file's `lastDeep` date is missing or at least 13 days ago; OR the listings file has no shows dated more than 45 days out; OR the file's `updated` time is more than 8 days old. Set the listings file's top-level `"lastDeep"` to today's date (YYYY-MM-DD) only after you have actually finished the whole deep sweep. If you had to stop early, leave `lastDeep` unchanged so the next run does the sweep.
- Otherwise a **light pass**.

Do the whole pass you picked. Don't cut it short to save time; the search budgets below are already sized for usage. If one site fails, note it in your final summary and move on to the next source.

**Accuracy first (official confirmation):** every show must be confirmed on an official source before it's added: the venue's own site or calendar, the official ticket seller's event page (Ticketmaster, Live Nation, TicketWeb, AXS, Etix, Eventbrite, DICE, See Tickets, Tixr, MetroTix), or the artist's own website. Set `source` to that official page. Songkick, Bandsintown, JamBase, Shazam and other listing sites may be used to FIND shows, never to confirm them: if a show appears only there, skip it. Record `time` whenever the official page states it (show/music start, else doors). Venues with more than one room (a main room plus a lounge, upstairs/downstairs, etc.) get a separate venue key per room, and each show goes under the room its ticket page names.

**Blocked or broken sites (403, 404, 503, empty pages):** many venue sites block automated visits. Don't give up on that venue: use its shows' official ticket-seller pages or the artists' own sites instead (found via WebSearch, or via Songkick/Bandsintown/JamBase listings that link to them), and count each failed site as one of your budgeted fetches. Use the official ticket link; never resale links.

## Step 3 — Find shows

### Light pass (about 6–8 searches/fetches for new shows, plus the price checks in step 5)
1. **High-yield sources** from the city file, starting with the 3–4 that list the most shows: ticket-seller city pages and the busiest venue calendars. Add new shows in the next 45 days, plus anything newly announced up to 6 months out. Catch cancellations, postponements and sell-outs.
2. **Every-run venues** listed in the city file (if any): check each one.
3. **Rotation:** check 1–2 venues from the city's checklist, choosing those with the fewest upcoming shows first.
4. **Show times:** open the event page for up to 5 upcoming shows with an empty time, soonest first, and fill in time, ages, price, status and genre where the page states them.
5. **Prices:** for up to 25 shows in the next 14 days with no `priceRange` (soonest first), fill `priceRange` from the venue's or official ticket seller's event page. Free shows get `price: "Free"` instead.
6. **On-sale dates:** for up to 5 shows announced in the last 30 days that aren't on sale yet (the event page says "on sale" with a future date, or has no buy button yet), set `onSale` from the official event or ticket page, with the time when stated. These feed the site's "Going on sale" list and reminders. Never guess.
7. **Genres:** for up to 15 shows in the next 30 days that have `genreGuess` (an old unconfirmed genre, hidden on the site), check the official event page or the artist's own site. If it states a style, set `genre` (mapped to the list) and delete `genreGuess`; if nothing states it, leave the show as is. Never copy `genreGuess` into `genre` without a source.
8. **Confirm older listings:** for up to 20 upcoming shows (soonest first, next 21 days) whose `source` is a listing site (Songkick, Bandsintown, JamBase, Shazam, etc.), find the official page. Confirmed → set `source` (and `tickets` if better) to it, fill `time`, room and support from it. The official page shows a different date, room or lineup → fix the show. Cancelled → set `status: "cancelled"`. No official page lists it at all (venue calendar, ticket seller and artist site all checked) → remove the show.
9. **Cancellation check:** for up to 15 shows in the next 7 days (soonest first, skipping ones already `cancelled` or `postponed` and ones you already opened this run), open the show's `source` page (or `tickets` page if `source` is a listing site). If an official page (venue, official ticket seller or the artist's own site) says the show is cancelled → set `status: "cancelled"`. Postponed or rescheduled → set `status: "postponed"`, and if a new date is stated, set `newDate` ("YYYY-MM-DD") and also add the show on its new date as a normal show (new id; dedupe as usual). A show that has simply vanished from the venue's calendar while its ticket page still works is NOT cancelled; only an explicit cancelled/postponed notice counts. A page that won't load proves nothing: leave the show alone. These fetches don't count toward the light-pass budget above.

### Deep sweep (about 35–50 searches/fetches total)
Everything in the light pass, plus:
1. **Checklist:** check every venue in the city's checklist (skip seasonal venues out of season, and any that look closed).
2. **Long-range:** shows 46 days to 6 months out at the arenas, amphitheaters, theaters, concert halls, mid-size clubs and festivals in the city file. Record `onSale` when a page states a future public on-sale date. First-sweep case: if the file had no shows more than 45 days out before this run, do NOT set `added` on the far-out shows you add this run.
3. **Genre coverage:** count upcoming shows per genre and spend 4–6 searches on the 2–3 thinnest genres, using the city file's genre sources.
4. **Upkeep:** fill `priceRange` for up to 60 shows in the next 30 days that lack it (soonest first), fill times for up to 20 shows (instead of 10), re-check up to 10 shows whose genre is `Other`, and add `parking`/`transit` for a few venues that lack them.
5. **Venue guide:** fill `guide` for up to 3 venues that lack it, biggest first (see Step 4), from each venue's own FAQ, policies or plan-your-visit page.

## Step 4 — Data format

**Listings file** = `{"updated": ISO UTC timestamp, "note": keep existing text, "lastDeep": "YYYY-MM-DD" (optional, see Step 2), "shows": [...]}`, written with `json.dump(..., indent=1, ensure_ascii=False)`.

Each show, keys in this order:
- `id`: date + "-" + venue key + "-" + artist lowercased with every non-alphanumeric character replaced by "-". **Never change an existing id** (people save and share shows by id).
- `date`: "YYYY-MM-DD", local time.
- `time`: 24h "HH:MM" local, or "" if no source states one. If only doors are given, use that and add `"timeNote": "doors"`.
- `artist`, `support` (openers, comma-separated, or "").
- `venue`: a key in the city's venues file.
- `genre` (optional, only when stated): set it ONLY when the venue's event page, the official ticket page or the artist's own website/bio states the style. Never guess from the band's name, the venue or other shows; leave `genre` out instead. Exception: billings that literally say "tribute", "the music of" or "salute to" get Cover/Tribute. When you set it, use exactly one of: Rock, Pop, Indie/Alt, Punk/Emo, Metal/Hardcore, Hip-Hop/Rap, R&B/Soul, Country, Americana/Folk/Bluegrass, Singer-Songwriter, Blues, Jazz, Funk/Jam, Reggae/Ska, Latin, Electronic/DJ, Classical/Orchestra, Gospel/Christian, Cover/Tribute, Other. Symphony/opera/chamber/choral/film-with-orchestra → Classical/Orchestra; worship/gospel/CCM → Gospel/Christian; reggae/ska/dub → Reggae/Ska; jam and brass bands → Funk/Jam; DJ/EDM/bass → Electronic/DJ. Use Other only when nothing fits. If you find an old genre name (Indie/Punk, Metal, Country/Americana, Blues/Jazz/Funk, Hip-Hop, Latin/Roots, Folk/Singer-Songwriter, Electronic), convert it to the closest new one.
- `price`: "Ticketed" or "Free".
- `tickets`: official ticket link (venue site, Ticketmaster, AXS, Etix, Eventbrite, See Tickets, DICE, MetroTix). Resale only if nothing official exists. Free shows or not yet on sale: the official event page.
- `source`: the URL where you confirmed the show.
- Optional: `added` (YYYY-MM-DD, local date you first added the show; set on every new show except the first-sweep case; never change an existing one), `onSale` ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM", public on-sale only, future only, never guessed), `ages` ("All ages", "16+", "18+", "21+"), `priceRange` (the face-value price from the venue's or official ticket seller's page, as stated, lowest first, e.g. "$12 adv / $15 door", "$25" or "$25–$45"; never resale prices, and leave it out rather than guess; the site's "$15 & under" button reads the first $ amount), `status` ("soldout", "cancelled", "postponed"), `newDate` ("YYYY-MM-DD", only on a postponed show whose official page states its new date). `img`: the show's own promo picture (https link to a .jpg/.png/.webp) when an event page you already opened shows one for this specific show, e.g. its og:image. Never the venue's logo, a generic placeholder or a picture of the room, and don't search for pictures separately. A free script on GitHub checks each link and finds band photos for everything else, so leave `img` out when unsure.

**Venues file** = object keyed by a short lowercase key: `{"name","addr","hood","area","type","cap"?,"lat","lon","usual"?,"parking"?,"transit"?,"ig"?,"guide"?}`. `ig`: the venue's own Instagram handle (no @), only when the venue's own website links to that instagram.com account; never guess, and leave it alone if it's already set.
- `area`: one of the city's areas (city file). `type`: one of Bar/Restaurant, Brewery, Club, Theater, Arena, Festival (amphitheaters are Arena).
- New keys must be unique across ALL cities' venues files.
- Every venue needs `addr` and `lat`/`lon` accurate to about a block (4 decimals). If you can't find an address, leave lat/lon out and say so in your summary.
- `addr` must be the full mailing address in the form `Street, City, ST 12345` (e.g. `2720 Cherokee St, St. Louis, MO 63118`), because visitors copy it into maps and GPS. Take it from the venue's own site (contact page or footer). If any venue in your file has an incomplete address (no street, or no state and ZIP), fix up to 5 of them per run from the venue's own site; never guess a ZIP.
- `guide` ("Know before you go" on the venue page): `{"doors","ages","seating","bags","reentry","accessible","src"}`, every part optional except `src` (the venue's own page you read it on). Each is one short plain sentence as the venue states it, e.g. `"bags": "Clear bags up to 12 x 6 x 12 in, or small clutches."`, `"seating": "General admission standing on the floor; balcony seats for some shows."`, `"doors": "Doors usually open an hour before the show."`. Only from the venue's own site, never from reviews or guesses; leave a part out when the site doesn't say.
- `usual`: 24h "HH:MM", only when the venue's own site states a standard start time. `parking`: one short sentence from the venue's site. `transit`: nearest rail station within about a 15-minute walk.

## Accuracy rules

- Add a show only if a page you retrieved THIS run states the artist, venue and date. Never guess or invent a show, time, opener, age limit, price, status, on-sale date or link.
- Update existing shows when you find better info. Cancelled/postponed/sold out → set `status`, don't delete. Delete cancelled/postponed shows 7 days after their date. Clear `soldout` if tickets come back.
- Dedupe: same date + venue + headliner = one show (multi-night runs are one show per night). Keep the most complete record and its original `added`.
- A recurring weekly act counts as one show per date a page confirms.
- Keep past shows 60 days after their date, then delete. Nothing more than 183 days out.
- Sort by date, then time. Set `updated` to the current UTC time.
- `updated` means "last checked". Always set it and commit at the end of a pass you finished, even if no shows changed, so the health check knows the run happened.

## Step 5 — Validate

With Python: both of your city's files parse; every show's venue exists; ids are unique; genres are allowed; formats are right; no existing `added` or `id` changed (compare against `git show HEAD:<file>`); every venue has lat/lon or is noted. `git diff --name-only` must list only your city's two files. Fix problems before continuing.

## Step 6 — Commit and push

Commit even when the only change is `updated` (see the accuracy rules). `git add` your two files; commit with the city's `commit_prefix` from `cities.json` plus today's date (e.g. "Daily listings update 2026-11-13"), plus any attribution lines your instructions require; `git pull --rebase origin main`; `git push origin HEAD:main`. If rejected because another push landed, pull --rebase and retry up to 3 times. If refused for permissions, go to Step 8.

## Step 7 — Summary

Finish with a short plain summary: light or deep, shows added/updated/removed, upcoming totals (next 45 days and 46 days–6 months), shows still without a time, new venues (and any without coordinates), venues checked, and anything that failed. Don't message the owner unless something went wrong that they need to fix.

## Step 8 — Fallback (push access failed)

Use SendUserMessage to tell the owner in one or two sentences that today's update for this city couldn't be saved because the scheduled task lacks push access to `cmslazinik/showmeshows`, and that opening the task at `https://claude.ai/code/routines/<task_id from cities.json>` and adding the repository fixes it (if it isn't offered, install the Claude GitHub app first: https://github.com/apps/claude/installations/select_target). Include the exact error. Publish nothing anywhere else.
