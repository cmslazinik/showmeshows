// Show Me Shows counters. No cookies and nothing personal: only counts.
//  traffic/<day>      visits, daily unique visitors, page views, city, where people came from, first page type
//  ev/<day>_<city>    what people did: ticket clicks, directions, saves, show/venue page views, featured views/clicks,
//                     Uber/Lyft ride clicks, each keyed "<venue key>|<show id>" so they add up per show and per venue.
(function () {
  var P = "projects/showmeshows-1d87d/databases/(default)/documents";
  var URL_ = "https://firestore.googleapis.com/v1/" + P + ":commit?key=AIzaSyBidytEHkkVgfcDJ9K0O7_DjisE_zxlJaA";
  var SL = { "st-louis": "stl", chicago: "chi", nashville: "nash", denver: "denver", "kansas-city": "kc", phoenix: "phx" };
  var KEYS = ["stl", "chi", "nash", "denver", "kc", "phx"];
  var TYPES = ["tk", "dr", "rd", "sv", "fv", "fc", "pg", "vp"];
  function off() { try { return !!navigator.webdriver || localStorage.getItem("sms-owner") === "1"; } catch (e) { return true; } }
  function day() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  function send(w) { try { fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes: [w] }), keepalive: true }).catch(function () {}); } catch (e) {} }
  var one = { integerValue: "1" };
  function bump(fields) {   // traffic/<day>: add 1 to each field
    send({ transform: { document: P + "/traffic/" + day(), fieldTransforms: fields.map(function (f) { return { fieldPath: f, increment: one }; }) } });
  }
  function clean(s) { return String(s || "-").toLowerCase().replace(/[^a-z0-9_.-]/g, "-").slice(0, 90) || "-"; }
  // ev(type, city, venueKey, showId)
  function ev(type, city, venue, show) {
    if (off() || TYPES.indexOf(type) < 0 || KEYS.indexOf(city) < 0) return;
    var k = clean(venue) + "|" + clean(show);
    send({ update: { name: P + "/ev/" + day() + "_" + city, fields: { last: { stringValue: type + "#" + k } } },
      updateMask: { fieldPaths: ["last"] },
      updateTransforms: [{ fieldPath: type + ".`" + k + "`", increment: one }] });
  }
  // once per browser tab session per (type, key)
  function evOnce(type, city, venue, show) {
    var id = "sms-e:" + type + ":" + city + ":" + venue + ":" + show;
    try { if (sessionStorage.getItem(id)) return; sessionStorage.setItem(id, "1"); } catch (e) {}
    ev(type, city, venue, show);
  }
  function pageView() { if (!off()) bump(["pv"]); }
  window.smsEv = ev; window.smsEvOnce = evOnce; window.smsPV = pageView;

  // links marked up by the static pages: <a data-ev="tk" data-c="stl" data-k="venue|show">
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("[data-ev]") : null;
    if (!a) return;
    var k = (a.getAttribute("data-k") || "-|-").split("|");
    ev(a.getAttribute("data-ev"), a.getAttribute("data-c"), k[0], k[1]);
  }, true);

  try {
    if (off()) return;
    var parts = location.pathname.split("/").filter(Boolean);
    var city = SL[parts[0]], land = "home";
    if (city) land = parts.length >= 3 ? "show" : parts.length === 2 ? "venue" : "city";
    else {
      var h = (location.hash || "").slice(1);
      city = KEYS.indexOf(h) >= 0 ? h : (KEYS.indexOf(localStorage.getItem("sms-city")) >= 0 ? localStorage.getItem("sms-city") : "stl");
    }
    // page meta from the static pages: <meta name="sms-ev" content="pg|stl|venue|show">
    var m = document.querySelector('meta[name="sms-ev"]');
    if (m) { var q = m.getAttribute("content").split("|"); ev(q[0], q[1], q[2], q[3]); }
    var fields = ["pv"];
    var today = day();
    if (localStorage.getItem("sms-day") !== today) { localStorage.setItem("sms-day", today); fields.push("u"); }
    if (!sessionStorage.getItem("sms-v")) {
      sessionStorage.setItem("sms-v", "1");
      var src = "direct", r = "";
      try { r = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ""; } catch (e) {}
      if (r && r.indexOf("showmeshows.net") < 0) {
        if (/(^|\.)google\./.test(r)) src = "google";
        else if (/(^|\.)bing\.com$/.test(r)) src = "bing";
        else if (/duckduckgo|yahoo|ecosia|brave|yandex|baidu|startpage|qwant/.test(r)) src = "search";
        else if (/instagram\.com$/.test(r)) src = "instagram";
        else if (/facebook\.com$|fb\.com$|fb\.me$/.test(r)) src = "facebook";
        else src = "other";
      }
      fields.push("total", "c_" + city, "s_" + src, "l_" + land);
    }
    bump(fields);
  } catch (e) {}
})();
