// Checks for URLs that come out of a third-party feed and are then handed to
// something that acts on them: the browser (a game's page) or an Image (a
// team's logo). This plugin runs unsandboxed inside the desktop shell, so a
// feed is never trusted to say where to go.
//
// The browser case matters most. omarchy-launch-browser passes its argument to
// the browser binary as-is, and Chromium reads any argument that starts with
// "--" as a switch, wherever it sits. A link must therefore be https, on a host
// this plugin knows, with no user-info part that would hide the real host.

// Sites a game or event page may open on. A host matches itself and any of its
// subdomains.
var PAGE_HOSTS = ["espn.com", "mlb.com", "nhl.com", "imsa.com", "alkamelcloud.com"]

// Hosts logos are drawn from. ESPN still writes some as http; those are
// upgraded rather than dropped.
var IMAGE_HOSTS = ["espncdn.com", "nhle.com", "mlbstatic.com"]

function hostAllowed(host, list) {
  for (var i = 0; i < list.length; i++) {
    var base = list[i]
    if (host === base) return true
    if (host.length > base.length && host.slice(-(base.length + 1)) === "." + base) return true
  }
  return false
}

// The URL in one canonical form when it passes, "" when it does not. Only a
// plain host is accepted: no user info, no port, no IP literal, nothing but
// printable ASCII after it.
function checked(url, hosts, upgradeHttp) {
  var text = String(url || "").trim()
  if (text === "" || text.length > 2048) return ""
  if (upgradeHttp && /^http:\/\//i.test(text)) text = "https://" + text.slice(7)
  var match = /^https:\/\/([A-Za-z0-9.-]+)(\/[\x21-\x7e]*)?$/.exec(text)
  if (!match) return ""
  var host = match[1].toLowerCase()
  if (host.charAt(0) === "." || host.indexOf("..") >= 0) return ""
  if (!hostAllowed(host, hosts)) return ""
  return "https://" + host + (match[2] || "/")
}

function safePageUrl(url) { return checked(url, PAGE_HOSTS, false) }
function safeImageUrl(url) { return checked(url, IMAGE_HOSTS, true) }

if (typeof module !== "undefined") {
  module.exports = {
    PAGE_HOSTS: PAGE_HOSTS, IMAGE_HOSTS: IMAGE_HOSTS,
    safePageUrl: safePageUrl, safeImageUrl: safeImageUrl, hostAllowed: hostAllowed
  }
}
