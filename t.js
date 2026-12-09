// Show Me Shows visit counter. Counts one visit per browser tab session into Firestore traffic/<day>.
// No cookies, no personal data: just the day, the city, where the visitor came from and what kind of page they landed on.
(function () {
  try {
    if (navigator.webdriver) return;
    if (localStorage.getItem("sms-owner") === "1") return;      // the site owner's own visits don't count
    if (sessionStorage.getItem("sms-v")) return;                 // already counted this visit
    sessionStorage.setItem("sms-v", "1");
    var SL = { "st-louis": "stl", chicago: "chi", nashville: "nash", denver: "denver", "kansas-city": "kc", phoenix: "phx" };
    var KEYS = ["stl", "chi", "nash", "denver", "kc", "phx"];
    var parts = location.pathname.split("/").filter(Boolean);
    var city = SL[parts[0]], land = "home";
    if (city) land = parts.length >= 3 ? "show" : parts.length === 2 ? "venue" : "city";
    else {
      var h = (location.hash || "").slice(1);
      city = KEYS.indexOf(h) >= 0 ? h : (KEYS.indexOf(localStorage.getItem("sms-city")) >= 0 ? localStorage.getItem("sms-city") : "stl");
    }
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
    var day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    var P = "projects/showmeshows-1d87d/databases/(default)/documents";
    var one = { integerValue: "1" };
    var body = { writes: [{ transform: { document: P + "/traffic/" + day, fieldTransforms: [
      { fieldPath: "total", increment: one }, { fieldPath: "c_" + city, increment: one },
      { fieldPath: "s_" + src, increment: one }, { fieldPath: "l_" + land, increment: one }] } }] };
    fetch("https://firestore.googleapis.com/v1/" + P + ":commit?key=AIzaSyBidytEHkkVgfcDJ9K0O7_DjisE_zxlJaA",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(function () {});
  } catch (e) {}
})();
