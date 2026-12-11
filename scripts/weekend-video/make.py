#!/usr/bin/env python3
"""Make a "This weekend in <city>" Instagram video (1080x1350 MP4) from the site's listings.

Usage (from the repo root):
  python3 scripts/weekend-video/make.py stl            # next/current weekend
  python3 scripts/weekend-video/make.py chi --date 2026-12-18

Writes social/weekend-<slug>-<friday>.mp4 and social/weekend-<slug>-<friday>.json
(the caption and picks). Needs: python3, playwright (chromium), ffmpeg.
The video uses only the site's own text and design: no photos of any kind.
"""
import argparse, asyncio, datetime as dt, json, math, os, re, subprocess, sys
from zoneinfo import ZoneInfo

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CITIES = {
 "stl":   {"name":"St. Louis",  "slug":"st-louis",    "tz":"America/Chicago", "files":("listings.json","venues.json","images.json"),
           "tags":"#stlmusic #stlouis #stlconcerts #livemusicstl #stlevents"},
 "chi":   {"name":"Chicago",    "slug":"chicago",     "tz":"America/Chicago", "files":("listings-chi.json","venues-chi.json","images-chi.json"),
           "tags":"#chicagomusic #chicagoconcerts #livemusicchicago #chicagoevents"},
 "nash":  {"name":"Nashville",  "slug":"nashville",   "tz":"America/Chicago", "files":("listings-nash.json","venues-nash.json","images-nash.json"),
           "tags":"#nashvillemusic #nashvilleconcerts #musiccity #nashvilleevents"},
 "denver":{"name":"Denver",     "slug":"denver",      "tz":"America/Denver",  "files":("listings-denver.json","venues-denver.json","images-denver.json"),
           "tags":"#denvermusic #denverconcerts #livemusicdenver #redrocks"},
 "kc":    {"name":"Kansas City","slug":"kansas-city", "tz":"America/Chicago", "files":("listings-kc.json","venues-kc.json","images-kc.json"),
           "tags":"#kcmusic #kansascity #kcconcerts #livemusickc"},
 "phx":   {"name":"Phoenix",    "slug":"phoenix",     "tz":"America/Phoenix", "files":("listings-phx.json","venues-phx.json","images-phx.json"),
           "tags":"#phoenixmusic #phoenixconcerts #azmusic #phxevents"},
}

def load(name, default):
    try:
        with open(os.path.join(ROOT, name)) as f: return json.load(f)
    except Exception: return default

def fmt_time(t):
    if not t or not re.match(r"^\d{2}:\d{2}$", t): return ""
    h, m = map(int, t.split(":")); ap = "AM" if h < 12 else "PM"; h = h % 12 or 12
    return f"{h} {ap}" if m == 0 else f"{h}:{m:02d} {ap}"

def weekend(today):
    wd = today.weekday()  # Mon=0
    if wd >= 4: start = today                       # Fri/Sat/Sun: rest of this weekend
    else: start = today + dt.timedelta(days=4 - wd)  # Mon–Thu: the coming Friday
    fri = start - dt.timedelta(days=max(0, start.weekday() - 4))
    sun = fri + dt.timedelta(days=2)
    return fri, start, sun

def handles():
    """Instagram handles for artists, kept in social/handles.json as {"artists": {"<lowercase name>": "handle"}}."""
    h = load(os.path.join("social", "handles.json"), {"artists": {}})
    return {k.lower(): v.lstrip("@") for k, v in (h.get("artists") or {}).items() if v}

def ig(h):
    h = (h or "").strip().lstrip("@")
    return f" (@{h})" if re.fullmatch(r"[A-Za-z0-9._]{1,30}", h) else ""

def pick_shows(key, today):
    c = CITIES[key]; lf, vf, imf = c["files"]
    shows = load(lf, {"shows": []})["shows"]; venues = load(vf, {}); imgs = load(imf, {"shows": {}, "artists": {}})
    fri, start, sun = weekend(today)
    lo, hi = start.isoformat(), sun.isoformat()
    wk = [s for s in shows if lo <= s.get("date", "") <= hi and s.get("status") != "cancelled"]
    def has_pic(s):
        v = imgs.get("shows", {}).get(s.get("id"))
        return isinstance(v, dict) and bool(v.get("img"))
    def score(s):
        v = venues.get(s.get("venue"), {})
        return (1000 if s.get("featured") else 0) + math.log10((v.get("cap") or 150) + 10) * 100 + (60 if has_pic(s) else 0) + (25 if s.get("time") else 0)
    ranked = sorted(wk, key=score, reverse=True)
    days = sorted({s["date"] for s in wk})
    picks, used_venues = [], set()
    # round-robin across days so Fri, Sat and Sun all show up
    by_day = {d: [s for s in ranked if s["date"] == d] for d in days}
    while len(picks) < 6 and any(by_day.values()):
        for d in days:
            while by_day[d]:
                s = by_day[d].pop(0)
                if s.get("venue") in used_venues: continue
                picks.append(s); used_venues.add(s.get("venue")); break
            if len(picks) >= 6: break
    picks.sort(key=lambda s: (s["date"], s.get("time") or "99"))
    free = sum(1 for s in wk if s.get("price") == "Free")
    cheap = sum(1 for s in wk if s.get("price") != "Free" and re.search(r"\$\s?(\d+(?:\.\d+)?)", s.get("priceRange") or "")
                and float(re.search(r"\$\s?(\d+(?:\.\d+)?)", s["priceRange"]).group(1)) <= 15)
    nven = len({s.get("venue") for s in wk})
    return fri, start, sun, wk, picks, free, cheap, nven, venues

def build(key, today):
    c = CITIES[key]
    fri, start, sun, wk, picks, free, cheap, nven, venues = pick_shows(key, today)
    H = handles()
    if len(wk) < 3 or len(picks) < 3:
        return None
    mon = lambda d: d.strftime("%b")
    rng = f"{mon(start)} {start.day}–{sun.day}" if start.month == sun.month else f"{mon(start)} {start.day} – {mon(sun)} {sun.day}"
    extra_bits = []
    if free: extra_bits.append(f"{free} free")
    if cheap: extra_bits.append(f"{cheap} at $15 & under")
    extra_bits.append(f"{nven} venues")
    data = {
        "city": c["name"], "range": rng, "stamp": rng.upper(),
        "picks": [{"day": dt.date.fromisoformat(s["date"]).strftime("%a, %b ") + str(int(s["date"][8:])),
                   "time": fmt_time(s.get("time")), "artist": s["artist"],
                   "venue": venues.get(s.get("venue"), {}).get("name", s.get("venue", "")),
                   "venue_key": s.get("venue"), "venue_ig": venues.get(s.get("venue"), {}).get("ig", ""),
                   "artist_ig": H.get(s["artist"].lower(), "")} for s in picks],
        "total": len(wk), "extra": " · ".join(extra_bits) + ". Every genre.",
        "tagline": f"Every live show in {c['name']}, with times and tickets. Free, updated all week.",
        "url": f"SHOWMESHOWS.NET/{c['slug'].upper()}",
    }
    lines = "\n".join(f"• {p['day']}: {p['artist']}{ig(p['artist_ig'])} at {p['venue']}{ig(p['venue_ig'])}" for p in data["picks"])
    caption = (f"This weekend in {c['name']} 🎸 {len(wk)} live shows {rng}. A few we'd go to:\n\n{lines}\n\n"
               f"Every show, with times and tickets: link in bio → showmeshows.net/{c['slug']}\n\n"
               f"#livemusic #concerts #showmeshows {c['tags']}")
    return data, caption, fri

async def render(data, out_path):
    from playwright.async_api import async_playwright
    tmp = out_path[:-4] + ".tmp.mp4"
    fps = 30
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1080, "height": 1350})
        await pg.add_init_script("window.DATA=" + json.dumps(data) + ";")
        await pg.goto("file://" + os.path.join(ROOT, "scripts", "weekend-video", "template.html"))
        await pg.evaluate("document.fonts.ready"); await pg.wait_for_timeout(400)
        dur = await pg.evaluate("window.DUR")
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                               "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp],
                              stdin=subprocess.PIPE)
        for f in range(int(fps * dur)):
            await pg.evaluate(f"setT({f/fps},{f})")
            ff.stdin.write(await pg.screenshot(type="jpeg", quality=92))
        await b.close()
    ff.stdin.close()
    if ff.wait() != 0: sys.exit("ffmpeg failed")
    os.replace(tmp, out_path)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("city", choices=list(CITIES)); ap.add_argument("--date", help="treat this date (YYYY-MM-DD) as today")
    ap.add_argument("--no-render", action="store_true")
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo(CITIES[a.city]["tz"])).date()
    res = build(a.city, today)
    if not res:
        print(json.dumps({"ok": False, "reason": "fewer than 3 shows this weekend"})); return
    data, caption, fri = res
    os.makedirs(os.path.join(ROOT, "social"), exist_ok=True)
    base = f"weekend-{CITIES[a.city]['slug']}-{fri.isoformat()}"
    out = os.path.join(ROOT, "social", base + ".mp4")
    if not a.no_render: asyncio.run(render(data, out))
    meta = {"ok": True, "city": CITIES[a.city]["name"], "video": "social/" + base + ".mp4",
            "url": f"https://showmeshows.net/social/{base}.mp4", "caption": caption, "cover_ms": 2500, "picks": data["picks"], "total": data["total"]}
    with open(os.path.join(ROOT, "social", base + ".json"), "w") as f: json.dump(meta, f, indent=1, ensure_ascii=False)
    print(json.dumps(meta, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
