// Builds the site into dist/ (Cloudflare's build command runs this).
// 1) Copies the app (index.html, data, fonts) as before.
// 2) Writes plain HTML pages Google can read: one per city and one per venue,
//    each listing upcoming shows with schema.org MusicEvent data, plus sitemap.xml and robots.txt.
// The interactive site at / is unchanged; these pages link into it.

import fs from "node:fs";
import path from "node:path";

const SITE = "https://showmeshows.net";
const OUT = "dist";
const ROOT = process.cwd();

const CITIES = [
  { key: "stl", slug: "st-louis", name: "St. Louis", long: "St. Louis & the Metro East", hash: "#stl", tz: "America/Chicago",
    listings: "listings.json", venues: "venues.json", images: "images.json",
    region: { "Metro East": "IL" }, defRegion: "MO",
    areaNames: { City: "St. Louis City", "The Grove": "The Grove (Manchester Ave)", County: "St. Louis County", "St. Charles": "St. Charles", "Metro East": "Metro East (IL)" } },
  { key: "denver", slug: "denver", name: "Denver", long: "Denver, Boulder & Red Rocks", hash: "#denver", tz: "America/Denver",
    listings: "listings-denver.json", venues: "venues-denver.json", images: "images-denver.json", region: {}, defRegion: "CO", areaNames: {} },
  { key: "kc", slug: "kansas-city", name: "Kansas City", long: "Kansas City & Lawrence", hash: "#kc", tz: "America/Chicago",
    listings: "listings-kc.json", venues: "venues-kc.json", images: "images-kc.json",
    region: { "Kansas Side": "KS", Lawrence: "KS" }, defRegion: "MO", areaNames: { KCMO: "KC & Missouri side", "Kansas Side": "Kansas side" } },
  { key: "chi", slug: "chicago", name: "Chicago", long: "Chicago & the suburbs", hash: "#chi", tz: "America/Chicago",
    listings: "listings-chi.json", venues: "venues-chi.json", images: "images-chi.json", region: {}, defRegion: "IL",
    areaNames: { Downtown: "Loop, River North & West Loop", "Chicago Suburbs": "Suburbs" } },
  { key: "nash", slug: "nashville", name: "Nashville", long: "Nashville, Franklin & Madison", hash: "#nash", tz: "America/Chicago",
    listings: "listings-nash.json", venues: "venues-nash.json", images: "images-nash.json", region: {}, defRegion: "TN",
    areaNames: { "Downtown Nashville": "Downtown, Broadway & the Gulch", "Nashville Suburbs": "Opryland & suburbs" } },
  { key: "phx", slug: "phoenix", name: "Phoenix", long: "Phoenix, Tempe, Mesa & Scottsdale", hash: "#phx", tz: "America/Phoenix",
    listings: "listings-phx.json", venues: "venues-phx.json", images: "images-phx.json", region: {}, defRegion: "AZ",
    areaNames: { "East Valley": "East Valley (Tempe, Mesa)", "West Valley": "West Valley (Glendale)" } },
];

/* ---------- helpers ---------- */
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8")); } catch (e) { return null; } };
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "venue";
const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const artistKey = n => norm(String(n).replace(/\s*[:(\[].*$/, ""));
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch (e) { return ""; } };
function write(rel, content) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); }

function todayIn(tz) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function addDays(iso, n) { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function offsetFor(tz, iso, time) { // e.g. "-06:00" for that local date/time
  const guess = new Date(`${iso}T${time || "12:00"}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(guess).map(p => [p.type, p.value]));
  const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  const mins = Math.round((asLocal - guess.getTime()) / 60000), sign = mins < 0 ? "-" : "+", a = Math.abs(mins);
  return sign + String(Math.floor(a / 60)).padStart(2, "0") + ":" + String(a % 60).padStart(2, "0");
}
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function longDate(iso) { const d = new Date(iso + "T12:00:00Z"); return `${DOW[d.getUTCDay()]}, ${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; }
function fmtTime(t) { if (!t) return ""; let [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return m ? `${h}:${String(m).padStart(2, "0")} ${ap}` : `${h} ${ap}`; }
function splitAddr(addr, fallbackCity) {
  const parts = String(addr || "").split(",").map(s => s.trim()).filter(Boolean);
  let region = "", postal = "";
  const m = parts.length ? parts[parts.length - 1].match(/^([A-Z]{2})(?:\s+(\d{5}))?$/) : null;
  if (m && parts.length >= 3) { region = m[1]; postal = m[2] || ""; parts.pop(); }
  return parts.length >= 2 ? { street: parts.slice(0, -1).join(", "), locality: parts[parts.length - 1], region, postal } : { street: parts[0] || "", locality: fallbackCity, region, postal };
}

/* ---------- 1) copy the app ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(ROOT)) {
  if (f === "index.html" || f === "firebase-config.js" || f === "t.js" || f === "sw.js" || f === "manifest.webmanifest" || f === "_headers" || f.endsWith(".json") || /^google[0-9a-f]+\.html$/.test(f)) fs.copyFileSync(f, path.join(OUT, f));
}
fs.cpSync("fonts", path.join(OUT, "fonts"), { recursive: true });
fs.cpSync("icons", path.join(OUT, "icons"), { recursive: true });
if (fs.existsSync("flyers")) fs.cpSync("flyers", path.join(OUT, "flyers"), { recursive: true });
// Instagram videos for Buffer to pick up (showmeshows.net/social/<name>.mp4). Not linked from the site.
if (fs.existsSync("social")) fs.cpSync("social", path.join(OUT, "social"), { recursive: true });

/* ---------- 2) pages ---------- */
const CSS = `
@font-face{font-family:Anton;src:url(/fonts/anton-400.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Special Elite";src:url(/fonts/special-elite-400.woff2) format("woff2");font-display:swap}
@font-face{font-family:Archivo;src:url(/fonts/archivo-400.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:Archivo;src:url(/fonts/archivo-700.woff2) format("woff2");font-weight:700;font-display:swap}
:root{--paper:#0B0B0B;--card:#121211;--ink:#F2EFE6;--muted:#A9A497;--line:#3B3934;--pink:#FF3D8B;--tape:#D9D2B6}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 Archivo,system-ui,sans-serif}
a{color:var(--ink)} a:hover{color:var(--pink)}
.wrap{max-width:880px;margin:0 auto;padding:22px 18px 60px}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:26px}
.logo{font-family:Anton,Impact,sans-serif;font-size:34px;text-transform:uppercase;text-decoration:none;line-height:1}
.logo b{background:var(--pink);color:#0B0B0B;padding:0 6px;font-weight:400}
.cta{font-family:Anton,Impact,sans-serif;text-transform:uppercase;background:var(--pink);color:#0B0B0B;text-decoration:none;padding:8px 14px;display:inline-block;transform:rotate(-1.5deg)}
.cta:hover{color:#0B0B0B;background:var(--ink)}
.topr{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.merch{font-family:Anton,Impact,sans-serif;text-transform:uppercase;color:var(--pink);text-decoration:none;padding:6px 10px;border:2px solid var(--pink)}
.merch:hover{background:var(--pink);color:#0B0B0B}
h1{font-family:Anton,Impact,sans-serif;text-transform:uppercase;font-size:clamp(34px,7vw,60px);line-height:.95;margin:0 0 10px;font-weight:400}
h2{font-family:Anton,Impact,sans-serif;text-transform:uppercase;font-size:26px;font-weight:400;margin:30px 0 10px;border-bottom:2px dashed var(--line);padding-bottom:6px}
.lede{color:var(--muted);font-family:"Special Elite",monospace;margin:0 0 14px}
.crumbs{font-family:"Special Elite",monospace;font-size:14px;color:var(--muted);margin-bottom:10px}
.crumbs a{color:var(--muted)}
ul.shows{list-style:none;margin:0;padding:0}
ul.shows li{border:2px solid var(--ink);background:var(--card);padding:12px 14px;margin:0 0 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center}
.a{font-weight:700;font-size:19px;line-height:1.2}
.m{font-family:"Special Elite",monospace;font-size:14px;color:var(--muted)}
.t{font-family:Anton,Impact,sans-serif;text-transform:uppercase;background:var(--pink);color:#0B0B0B;text-decoration:none;padding:5px 10px;white-space:nowrap;grid-row:span 2}
.t:hover{background:var(--ink);color:#0B0B0B}
.tag{display:inline-block;border:2px dashed var(--muted);padding:0 6px;font-size:12px;margin-left:6px}
.st{color:var(--pink);font-weight:700}
.vlist{columns:2;column-gap:28px;padding-left:18px;font-family:"Special Elite",monospace}
.vlist li{margin:0 0 6px;break-inside:avoid}
.cities{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}
.cities a{border:2px dashed var(--ink);padding:4px 10px;text-decoration:none;font-family:Anton,Impact,sans-serif;text-transform:uppercase}
.vinfo{border:2px solid var(--ink);background:var(--card);padding:12px 14px;font-family:"Special Elite",monospace;font-size:15px}
footer{margin-top:40px;border-top:2px dashed var(--line);padding-top:14px;font-family:"Special Elite",monospace;font-size:13px;color:var(--muted)}
@media (max-width:560px){.vlist{columns:1}ul.shows li{grid-template-columns:1fr}.t{grid-row:auto;justify-self:start}}
`;

function page({ title, desc, canonical, body, jsonld = [], ogImage = "", ev = "" }) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Show Me Shows">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canonical}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : ""}<meta name="theme-color" content="#0B0B0B">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="preload" href="/fonts/anton-400.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
${ev ? `<meta name="sms-ev" content="${esc(ev)}">\n` : ""}<script src="/t.js" defer></script>
</head><body><div class="wrap">
<header class="top"><a class="logo" href="/">Show me <b>shows</b></a><span class="topr"><a class="merch" href="https://show-me-shows-shop.fourthwall.com">Merch</a><a class="cta" href="/">Open the full calendar →</a></span></header>
${body}
<footer>
<div class="cities">${CITIES.map(c => `<a href="/${c.slug}/">${esc(c.name)}</a>`).join("")}</div>
<p>Show Me Shows lists every live show we can find, updated every week from venue calendars. Times and prices can change, so check the ticket link before you go. Is your show missing? <a href="/#submit">Add it free</a>. Bands, venues and sponsors: <a href="/advertise/">advertise with us</a> or email <a href="mailto:info@showmeshows.net">info@showmeshows.net</a></p>
</footer>
</div></body></html>
`;
}

function eventLd(s, v, c, img) {
  const loc = splitAddr(v.addr, c.name);
  const start = s.time ? `${s.date}T${s.time}:00${offsetFor(c.tz, s.date, s.time)}` : s.date;
  const ev = {
    "@context": "https://schema.org", "@type": "MusicEvent",
    name: s.artist + (s.support ? " with " + s.support : ""),
    startDate: start,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: s.status === "cancelled" ? "https://schema.org/EventCancelled" : s.status === "postponed" ? "https://schema.org/EventPostponed" : "https://schema.org/EventScheduled",
    location: { "@type": "MusicVenue", name: v.name, address: { "@type": "PostalAddress", streetAddress: loc.street, addressLocality: loc.locality, addressRegion: loc.region || c.region[v.area] || c.defRegion, ...(loc.postal ? { postalCode: loc.postal } : {}), addressCountry: "US" } },
    performer: [{ "@type": "MusicGroup", name: s.artist }].concat(s.support ? String(s.support).split(/\s*(?:,|&|\band\b)\s*/).filter(x => x && x.length < 60).slice(0, 3).map(n => ({ "@type": "MusicGroup", name: n })) : []),
    url: s._url ? SITE + s._url : `${SITE}/${c.slug}/${v.slug}/`,
  };
  if (typeof v.lat === "number") ev.location.geo = { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lon };
  if (img) ev.image = [img];
  const tix = safeUrl(s.tickets);
  const pm = String(s.priceRange || "").match(/\$\s?(\d+(?:\.\d+)?)/);
  if (tix || s.price === "Free") ev.offers = { "@type": "Offer", url: tix || `${SITE}/${c.slug}/${v.slug}/`, ...(pm && s.price !== "Free" ? { price: pm[1], priceCurrency: "USD" } : {}), availability: s.status === "soldout" ? "https://schema.org/SoldOut" : "https://schema.org/InStock", ...(s.price === "Free" ? { price: "0", priceCurrency: "USD" } : {}) };
  return ev;
}

const uberUrl = v => `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${v.lat}&dropoff[longitude]=${v.lon}&dropoff[nickname]=${encodeURIComponent(v.name)}${v.addr ? `&dropoff[formatted_address]=${encodeURIComponent(v.addr)}` : ""}`;
const lyftUrl = v => `https://lyft.com/ride?id=lyft&destination[latitude]=${v.lat}&destination[longitude]=${v.lon}`;
const rideLinks = (v, c, k) => typeof v.lat === "number" ? `Get a ride: <a href="${esc(uberUrl(v))}" rel="noopener nofollow" target="_blank" data-ev="rd" data-c="${c.key}" data-k="${esc(k)}">Uber ↗</a> · <a href="${esc(lyftUrl(v))}" rel="noopener nofollow" target="_blank" data-ev="rd" data-c="${c.key}" data-k="${esc(k)}">Lyft ↗</a>` : "";
const GUIDE_ROWS = [["doors", "Doors"], ["ages", "Ages"], ["seating", "Seating"], ["bags", "Bags"], ["reentry", "Re-entry"], ["accessible", "Accessibility"]];
function guideHtml(v) {
  const g = v.guide || {}, rows = GUIDE_ROWS.filter(([k]) => g[k]).map(([k, l]) => [l, g[k]]);
  if (v.parking) rows.push(["Parking", v.parking]);
  if (!rows.length) return "";
  return `<h2>Know before you go</h2><div class="vinfo">${rows.map(([l, t]) => `<b>${l}:</b> ${esc(t)}`).join("<br>")}${g.src ? `<br><span class="m">From <a href="${esc(g.src)}" rel="noopener nofollow" target="_blank">the venue's site</a>. Policies change, so check before you go.</span>` : ""}</div>`;
}
// Artist pages (/artists/<slug>/): every act with an upcoming show, except generic nights (open mic, karaoke, trivia...)
const GENERIC_ACT = /\b(open mic|open jam|jam session|karaoke|trivia|bingo|dj night|private event|closed|tba|tbd|brunch|happy hour|line dancing|dance lessons?|comedy night|drag (show|brunch)|game night|watch party|songwriters? night|open \w+ jam|kids jam|new faces night|ladies night|industry night)\b|\b(sundays|mondays|tuesdays|wednesdays|thursdays)$|presents$/i;
const artistName = n => String(n || "").replace(/\s*[:(\[].*$/, "").replace(/\s+[-–—]\s+.*$/, "").replace(/\s+/g, " ").trim();
const artistUrl = n => { const a = artistName(n); return a.length >= 2 && !GENERIC_ACT.test(a) && slugify(a) !== "venue" ? `/artists/${slugify(a).slice(0, 80).replace(/-$/, "")}/` : ""; };
const ARTIST_SHOWS = new Map();
function showLi(s, v, c, withVenue) {
  const tix = safeUrl(s.tickets) || safeUrl(s.source);
  const st = s.status === "soldout" ? "Sold out" : s.status === "cancelled" ? "Cancelled" : s.status === "postponed" ? "Postponed" : "";
  const meta = [withVenue ? `<a href="/${c.slug}/${v.slug}/">${esc(v.name)}</a>` : "", esc(fmtTime(s.time)), withVenue ? esc(v.hood || "") : ""].filter(Boolean).join(" · ");
  return `<li><div class="a">${s._url ? `<a href="${s._url}">${esc(s.artist)}</a>` : esc(s.artist)}${s.support ? ` <span class="m">with ${esc(s.support)}</span>` : ""}${st ? ` <span class="st">${st}</span>` : ""}</div>${tix ? `<a class="t" href="${esc(tix)}" rel="noopener nofollow" target="_blank" data-ev="tk" data-c="${c.key}" data-k="${esc(v.key + "|" + s.id)}">${s.price === "Free" ? "Free · info" : "Tickets"}</a>` : ""}<div class="m">${meta}${s.genre && s.genre !== "Other" ? `<span class="tag">${esc(s.genre)}</span>` : ""}</div></li>`;
}

const urls = [{ loc: SITE + "/", pri: "1.0" }];
let pages = 0;
let advShows = 0, advVenues = 0;
for (const c of CITIES) {
  const V = read(c.venues) || {}, L = read(c.listings) || { shows: [] }, IM = read(c.images) || { artists: {}, shows: {} };
  const today = todayIn(c.tz), horizon = addDays(today, 120);
  // venue slugs, unique per city
  const used = new Set();
  for (const [k, v] of Object.entries(V)) { let sl = slugify(v.name); while (used.has(sl)) sl += "-" + slugify(k).slice(0, 8); used.add(sl); v.slug = sl; v.key = k; }
  const shows = (L.shows || []).filter(s => s && s.date >= today && V[s.venue] && s.status !== "cancelled")
    .sort((a, b) => (a.date + (a.time || "99")).localeCompare(b.date + (b.time || "99")));
  const imgOf = s => { const a = IM.artists?.[artistKey(s.artist)], sh = IM.shows?.[s.id]; return (sh && sh.img) || (a && a.img) || ""; };
  const usedShow = new Set();
  for (const s of shows) { const v = V[s.venue]; let sl = (slugify(s.artist).slice(0, 70).replace(/-$/, "") || "show") + "-" + s.date; while (usedShow.has(v.slug + "/" + sl)) sl += "-" + (s.time || "x").replace(":", ""); usedShow.add(v.slug + "/" + sl); s._url = `/${c.slug}/${v.slug}/${sl}/`; }

  // ---- city page ----
  const soon = shows.filter(s => s.date <= horizon);
  const byDate = new Map(); for (const s of soon) { if (!byDate.has(s.date)) byDate.set(s.date, []); byDate.get(s.date).push(s); }
  const venueList = Object.values(V).filter(v => shows.some(s => s.venue === v.key)).sort((a, b) => a.name.localeCompare(b.name));
  const cityBody = `<p class="crumbs"><a href="/">Show Me Shows</a> › ${esc(c.name)}</p>
<h1>Live music in ${esc(c.name)}</h1>
<p class="lede">${soon.length} upcoming shows across ${venueList.length} venues in ${esc(c.long)}: clubs, bars, theaters, arenas and festivals. Updated every week.</p>
<p><a class="cta" href="/${c.hash}">Search, filter and map ${esc(c.name)} shows →</a></p>
${[...byDate].map(([d, list]) => `<h2>${esc(longDate(d))}</h2><ul class="shows">${list.map(s => showLi(s, V[s.venue], c, true)).join("")}</ul>`).join("\n")}
<h2>${esc(c.name)} venues</h2>
<ul class="vlist">${venueList.map(v => `<li><a href="/${c.slug}/${v.slug}/">${esc(v.name)}</a> <span class="m">${esc(v.hood || "")}</span></li>`).join("")}</ul>`;
  const cityLd = [{ "@context": "https://schema.org", "@type": "CollectionPage", name: `Live music in ${c.name}`, url: `${SITE}/${c.slug}/` }]
    .concat(soon.slice(0, 120).map(s => eventLd(s, V[s.venue], c, imgOf(s))));
  write(`${c.slug}/index.html`, page({
    title: `Live music in ${c.name} this week: concerts & shows tonight | Show Me Shows`,
    desc: `Every live music show in ${c.long}: ${soon.length} upcoming concerts at ${venueList.length} venues, with times and ticket links. Updated every week.`,
    canonical: `${SITE}/${c.slug}/`, body: cityBody, jsonld: cityLd }));
  urls.push({ loc: `${SITE}/${c.slug}/`, pri: "0.9" }); pages++;
  advShows += shows.length; advVenues += venueList.length;

  // ---- venue pages ----
  for (const v of Object.values(V)) {
    const vs = shows.filter(s => s.venue === v.key);
    const area = c.areaNames[v.area] || v.area;
    const body = `<p class="crumbs"><a href="/">Show Me Shows</a> › <a href="/${c.slug}/">${esc(c.name)}</a> › ${esc(v.name)}</p>
<h1>${esc(v.name)}</h1>
<p class="lede">Upcoming shows and concerts at ${esc(v.name)}${v.hood ? ` in ${esc(v.hood)}` : ""}, ${esc(c.name)}.</p>
<div class="vinfo">${esc(v.addr || "")}${v.type ? ` · ${esc(v.type)}` : ""}${v.cap ? ` · about ${esc(v.cap)} capacity` : ""}${area ? ` · ${esc(area)}` : ""}${v.transit ? `<br>Getting there: ${esc(v.transit)}` : ""}${typeof v.lat === "number" ? `<br><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.name + " " + (v.addr || ""))}" rel="noopener nofollow" target="_blank" data-ev="dr" data-c="${c.key}" data-k="${esc(v.key)}|-">Directions ↗</a> · ${rideLinks(v, c, v.key + "|-")}` : ""}</div>
${guideHtml(v)}
<h2>Upcoming shows${vs.length ? ` (${vs.length})` : ""}</h2>
${vs.length ? `<ul class="shows">${vs.map(s => showLi({ ...s, artist: s.artist }, v, c, false).replace('<div class="m">', `<div class="m">${esc(longDate(s.date))} · `)).join("")}</ul>` : `<p class="lede">No shows listed right now. Check back soon, or <a href="/${c.hash}">see everything on in ${esc(c.name)}</a>.</p>`}
<p style="margin-top:22px"><a class="cta" href="/${c.hash}">More ${esc(c.name)} shows →</a></p>`;
    const ld = [{ "@context": "https://schema.org", "@type": "MusicVenue", name: v.name, url: `${SITE}/${c.slug}/${v.slug}/`,
      address: { "@type": "PostalAddress", ...(() => { const a = splitAddr(v.addr, c.name); return { streetAddress: a.street, addressLocality: a.locality, addressRegion: a.region || c.region[v.area] || c.defRegion, ...(a.postal ? { postalCode: a.postal } : {}) }; })(), addressCountry: "US" },
      ...(typeof v.lat === "number" ? { geo: { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lon } } : {}) }]
      .concat(vs.slice(0, 60).map(s => eventLd(s, v, c, imgOf(s))));
    write(`${c.slug}/${v.slug}/index.html`, page({
      title: `${v.name} shows & concerts${vs.length ? ` (${vs.length} upcoming)` : ""} | ${c.name} | Show Me Shows`,
      desc: `Upcoming concerts at ${v.name}${v.hood ? ` (${v.hood})` : ""} in ${c.name}${vs.length ? `: ${vs.slice(0, 3).map(s => s.artist).join(", ")}${vs.length > 3 ? " and more" : ""}` : ""}. Dates, times and ticket links.`,
      canonical: `${SITE}/${c.slug}/${v.slug}/`, body, jsonld: ld, ev: `vp|${c.key}|${v.key}|-` }));
    urls.push({ loc: `${SITE}/${c.slug}/${v.slug}/`, pri: vs.length ? "0.7" : "0.4" }); pages++;
  }
}

/* ---------- show pages (one per upcoming show) ---------- */
let showPages = 0;
for (const c of CITIES) {
  const V = read(c.venues) || {}, L = read(c.listings) || { shows: [] }, IM = read(c.images) || { artists: {}, shows: {} };
  const today = todayIn(c.tz);
  const used = new Set();
  for (const [k, v] of Object.entries(V)) { let sl = slugify(v.name); while (used.has(sl)) sl += "-" + slugify(k).slice(0, 8); used.add(sl); v.slug = sl; v.key = k; }
  const shows = (L.shows || []).filter(s => s && s.date >= today && V[s.venue] && s.status !== "cancelled")
    .sort((a, b) => (a.date + (a.time || "99")).localeCompare(b.date + (b.time || "99")));
  const usedShow = new Set();
  for (const s of shows) { const v = V[s.venue]; let sl = (slugify(s.artist).slice(0, 70).replace(/-$/, "") || "show") + "-" + s.date; while (usedShow.has(v.slug + "/" + sl)) sl += "-" + (s.time || "x").replace(":", ""); usedShow.add(v.slug + "/" + sl); s._url = `/${c.slug}/${v.slug}/${sl}/`; }
  const imgOf = s => { const a = IM.artists?.[artistKey(s.artist)], sh = IM.shows?.[s.id]; return (sh && sh.img) || (a && a.img) || ""; };
  for (const s of shows) {
    const v = V[s.venue], img = imgOf(s), tix = safeUrl(s.tickets) || safeUrl(s.source);
    const aUrl = artistUrl(s.artist);
    if (aUrl) { if (!ARTIST_SHOWS.has(aUrl)) ARTIST_SHOWS.set(aUrl, []); ARTIST_SHOWS.get(aUrl).push({ s, v, c, img, tix }); }
    const when = longDate(s.date) + (s.time ? ` at ${fmtTime(s.time)}` : "");
    const yr = s.date.slice(0, 4);
    const st = s.status === "soldout" ? "Sold out" : s.status === "postponed" ? "Postponed" : "";
    const more = shows.filter(x => x.venue === s.venue && x.id !== s.id).slice(0, 6);
    const sameDay = shows.filter(x => x.date === s.date && x.venue !== s.venue).slice(0, 6);
    const facts = [
      ["When", esc(when) + (s.time ? "" : " (time not announced yet)")],
      ["Where", `<a href="/${c.slug}/${v.slug}/">${esc(v.name)}</a>${v.addr ? `<br>${esc(v.addr)}` : ""}`],
      s.support ? ["With", esc(s.support)] : null,
      s.priceRange || s.price === "Free" ? ["Price", s.price === "Free" ? "Free" : esc(s.priceRange)] : null,
      s.ages ? ["Ages", esc(s.ages)] : null,
      s.genre && s.genre !== "Other" ? ["Genre", esc(s.genre)] : null,
      st ? ["Status", st] : null,
    ].filter(Boolean);
    const body = `<p class="crumbs"><a href="/">Show Me Shows</a> › <a href="/${c.slug}/">${esc(c.name)}</a> › <a href="/${c.slug}/${v.slug}/">${esc(v.name)}</a></p>
<h1>${esc(s.artist)}</h1>
<p class="lede">${esc(s.artist)} live at ${esc(v.name)}${v.hood ? ` (${esc(v.hood)})` : ""} in ${esc(c.name)} on ${esc(when)}.</p>
<div class="vinfo">${facts.map(([k, val]) => `<b>${k}:</b> ${val}`).join("<br>")}${aUrl ? `<br><a href="${aUrl}">All upcoming ${esc(artistName(s.artist))} shows →</a>` : ""}</div>
<p>${tix ? `<a class="cta" href="${esc(tix)}" rel="noopener nofollow" target="_blank" data-ev="tk" data-c="${c.key}" data-k="${esc(v.key + "|" + s.id)}">${s.price === "Free" ? "Event info ↗" : "Tickets ↗"}</a> ` : ""}<a class="cta" href="/#show-${encodeURIComponent(s.id)}">Open in the calendar →</a></p>
${typeof v.lat === "number" || v.addr ? `<p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.name + " " + (v.addr || ""))}" rel="noopener nofollow" target="_blank" data-ev="dr" data-c="${c.key}" data-k="${esc(v.key + "|" + s.id)}">Directions to ${esc(v.name)} ↗</a>${typeof v.lat === "number" ? `<br>${rideLinks(v, c, v.key + "|" + s.id)}` : ""}</p>` : ""}
${more.length ? `<h2>More at ${esc(v.name)}</h2><ul class="shows">${more.map(x => showLi(x, v, c, false).replace('<div class="m">', `<div class="m">${esc(longDate(x.date))} · `)).join("")}</ul>` : ""}
${sameDay.length ? `<h2>Also on ${esc(longDate(s.date))} in ${esc(c.name)}</h2><ul class="shows">${sameDay.map(x => showLi(x, V[x.venue], c, true)).join("")}</ul>` : ""}`;
    write(s._url.slice(1) + "index.html", page({
      title: `${s.artist} at ${v.name}, ${c.name}: ${longDate(s.date)}, ${yr} | Show Me Shows`,
      desc: `${s.artist} live at ${v.name} in ${c.name} on ${when}${s.support ? `, with ${s.support}` : ""}. Times, ${s.price === "Free" ? "free entry" : "tickets"}, address and directions.`,
      canonical: SITE + s._url, body, jsonld: [eventLd(s, v, c, img)], ogImage: img, ev: `pg|${c.key}|${v.key}|${s.id}` }));
    urls.push({ loc: SITE + s._url, pri: "0.6" }); showPages++;
  }
}
console.log(`show pages: ${showPages}`);

/* build stamp for the admin status panel */
fs.mkdirSync(path.join(OUT, "updates"), { recursive: true });
fs.copyFileSync("updates/cities.json", path.join(OUT, "updates", "cities.json"));
fs.writeFileSync(path.join(OUT, "build.json"), JSON.stringify({ built: new Date().toISOString(), commit: process.env.WORKERS_CI_COMMIT_SHA || "" }) + "\n");

/* ---------- 2b) advertise page (for bands, venues, bars and sponsors) ---------- */
{
  const n = x => x.toLocaleString("en-US");
  const mail = (subj) => `mailto:info@showmeshows.net?subject=${encodeURIComponent(subj)}`;
  const body = `<p class="crumbs"><a href="/">Show Me Shows</a> › Advertise</p>
<h1>Put your show in front of people looking for one</h1>
<p class="lede">Show Me Shows lists every live show we can find in ${CITIES.map(c => esc(c.name)).join(", ").replace(/, ([^,]*)$/, " and $1")}. Right now that's ${n(advShows)} upcoming shows at ${n(advVenues)} venues. It's free for fans, and the people using it are already deciding where to go tonight.</p>
<div class="adv">
<div class="adv-card"><span class="adv-tag">Always free</span><h2>Add your show</h2>
<p>Bands, venues, bars and promoters can add any live show in our cities at no cost. It goes on the calendar, the map and its own page that Google can find.</p>
<p><a class="cta" href="/#submit">Add a show free →</a></p><p class="note">Or just email your flyers to <a href="mailto:info@showmeshows.net?subject=Show%20flyer">info@showmeshows.net</a> and we'll add every show on them, usually within a day.</p></div>
<div class="adv-card hot"><span class="adv-tag">Best for a big night</span><h2>Featured show</h2>
<ul><li><strong>$15:</strong> pinned to the top of its city's calendar with a pink ★ Featured badge, and highlighted on the map, until show day (up to a week)</li><li><strong>$40:</strong> all of that, plus a post on our Instagram, <a href="https://www.instagram.com/_showmeshows_/">@_showmeshows_</a>, tagging you</li><li>Fans go straight to your official ticket link</li></ul>
<p><a class="cta" href="https://buymeacoffee.com/showmeshows/e/609191">Feature a show, $15 →</a></p>
<p><a class="cta" href="https://buymeacoffee.com/showmeshows/e/609192">Featured + Instagram post, $40 →</a></p>
<p class="note">Add your show free first, then check out. We confirm within a day.</p></div>
<div class="adv-card"><span class="adv-tag">For venues, bars &amp; brands</span><h2>Sponsored post</h2>
<p>An Instagram post made by us about your venue, bar, festival or series: your lineup, your specials, your big night. Marked as a paid partnership, the way Instagram requires.</p>
<p><a class="cta" href="${mail("Sponsored post")}">Ask about a sponsored post →</a></p></div>
</div>
<h2>How it works</h2>
<ul class="adv-steps"><li>Email <a href="mailto:info@showmeshows.net">info@showmeshows.net</a> or DM <a href="https://www.instagram.com/_showmeshows_/">@_showmeshows_</a> with your show or idea.</li><li>We reply with dates and rates. (For a Featured show, just use the checkout above.)</li><li>You see and approve every post before it goes out.</li></ul>
<h2>Our promises</h2>
<ul class="adv-steps"><li>Paid placements are always labeled. Free listings stay free.</li><li>Ticket links go to the official seller only, never resale.</li><li>We never post fake reviews or fake numbers.</li></ul>`;
  const css = `<style>.crumbs{font-family:"Special Elite",monospace;font-size:13px;color:var(--muted)}.adv{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin:24px 0}.adv-card{border:2px solid var(--ink);background:var(--card);padding:16px 18px;position:relative}.adv-card h2{border:0;margin:6px 0 8px;padding:0}.adv-card.hot{border-color:var(--pink);box-shadow:6px 6px 0 var(--pink)}.adv-card ul{padding-left:18px;margin:0 0 12px}.adv-card li{margin:0 0 6px}.adv-tag{font-family:"Special Elite",monospace;font-size:12px;text-transform:uppercase;color:var(--muted)}.hot .adv-tag{color:var(--pink)}.adv-steps li{margin:0 0 8px}</style>`;
  write("advertise/index.html", page({
    title: "Advertise with Show Me Shows: featured shows & sponsored posts",
    desc: `Get your show seen by people looking for live music in ${CITIES.map(c => c.name).join(", ")}. Free listings, featured shows and sponsored Instagram posts.`,
    canonical: `${SITE}/advertise/`, body: css + body }));
  urls.push({ loc: `${SITE}/advertise/`, pri: "0.5" }); pages++;
}

/* ---------- 2c) artist pages ---------- */
let artistPages = 0;
for (const [url, list] of ARTIST_SHOWS) {
  list.sort((a, b) => (a.s.date + (a.s.time || "99")).localeCompare(b.s.date + (b.s.time || "99")));
  const names = new Map(); for (const x of list) { const n = artistName(x.s.artist); names.set(n, (names.get(n) || 0) + 1); }
  const name = [...names].sort((a, b) => b[1] - a[1])[0][0];
  const cities = [...new Set(list.map(x => x.c.name))];
  const cityTxt = cities.length > 1 ? cities.slice(0, -1).join(", ") + " and " + cities[cities.length - 1] : cities[0];
  const img = (list.find(x => x.img) || {}).img || "";
  const genre = (list.find(x => x.s.genre && x.s.genre !== "Other") || {}).s?.genre || "";
  const first = list[0];
  const rows = list.map(({ s, v, c, tix }) => `<li><div class="a"><a href="${s._url}">${esc(longDate(s.date))}</a>${s.status === "soldout" ? ` <span class="st">Sold out</span>` : s.status === "postponed" ? ` <span class="st">Postponed</span>` : ""}</div>${tix ? `<a class="t" href="${esc(tix)}" rel="noopener nofollow" target="_blank" data-ev="tk" data-c="${c.key}" data-k="${esc(v.key + "|" + s.id)}">${s.price === "Free" ? "Free · info" : "Tickets"}</a>` : ""}<div class="m"><a href="/${c.slug}/${v.slug}/">${esc(v.name)}</a> · ${esc(c.name)}${s.time ? " · " + esc(fmtTime(s.time)) : ""}${s.support ? ` · with ${esc(s.support)}` : ""}</div></li>`).join("");
  const q = encodeURIComponent(name);
  const body = `<p class="crumbs"><a href="/">Show Me Shows</a> › Artists › ${esc(name)}</p>
<h1>${esc(name)}</h1>
<p class="lede">${list.length === 1 ? `${esc(name)} plays ${esc(first.v.name)} in ${esc(first.c.name)} on ${esc(longDate(first.s.date))}.` : `${list.length} upcoming ${esc(name)} shows in ${esc(cityTxt)}.`} Times, venues and official ticket links${genre ? ` · ${esc(genre)}` : ""}.</p>
${img ? `<p><img src="${esc(img)}" alt="${esc(name)}" loading="lazy" onerror="this.parentNode.remove()" style="max-width:100%;max-height:320px;border:2px solid var(--ink)"></p>` : ""}
<h2>Upcoming shows</h2>
<ul class="shows">${rows}</ul>
<p>Listen: <a href="https://open.spotify.com/search/${q}" rel="noopener nofollow" target="_blank">Spotify ↗</a> · <a href="https://music.apple.com/us/search?term=${q}" rel="noopener nofollow" target="_blank">Apple Music ↗</a></p>
<p style="margin-top:22px"><a class="cta" href="/${first.c.hash}">More shows in ${esc(first.c.name)} →</a></p>`;
  const ld = [{ "@context": "https://schema.org", "@type": "MusicGroup", name, url: SITE + url, ...(img ? { image: img } : {}), ...(genre ? { genre } : {}),
    event: list.slice(0, 30).map(({ s, v, c, img: im }) => { const e = eventLd(s, v, c, im); delete e["@context"]; return e; }) }];
  write(url.slice(1) + "index.html", page({
    title: `${name} tickets & upcoming shows${list.length === 1 ? `: ${first.c.name}, ${longDate(first.s.date)}` : ` in ${cityTxt}`} | Show Me Shows`,
    desc: `${name} live: ${list.slice(0, 3).map(x => `${x.v.name} (${x.c.name}) ${longDate(x.s.date)}`).join("; ")}${list.length > 3 ? " and more" : ""}. Times, venues and official ticket links.`,
    canonical: SITE + url, body, jsonld: ld, ogImage: img }));
  urls.push({ loc: SITE + url, pri: "0.6" }); artistPages++;
}
console.log(`artist pages: ${artistPages}`);

/* ---------- 3) sitemap + robots ---------- */
const now = new Date().toISOString().slice(0, 10);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${now}</lastmod><changefreq>daily</changefreq><priority>${u.pri}</priority></url>`).join("\n")}
</urlset>
`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /social/\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`Built ${pages} city/venue pages, ${showPages} show pages and a sitemap with ${urls.length} URLs.`);
