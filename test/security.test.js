// Run: node test/security.test.js   (from the plugin root)
//
// Feed data is untrusted. These cover every place it reaches something that
// acts on it: the browser's argv, an Image, the notification sender's argv,
// and curl's conditional request.
var U = require("../Urls.js")
var M = require("../Model.js")
var L = require("../Leagues.js")
M.useLeagues(L)

var failures = 0
function check(label, ok, detail) { if (!ok) { failures++; console.log("FAIL  " + label + (detail ? "  " + detail : "")) } }
function eq(label, actual, expected) { check(label, actual === expected, "got " + JSON.stringify(actual) + " want " + JSON.stringify(expected)) }

console.log("=== links opened in the browser ===")
eq("an ESPN game page", U.safePageUrl("https://www.espn.com/nba/game/_/gameId/401"), "https://www.espn.com/nba/game/_/gameId/401")
eq("an NHL game centre", U.safePageUrl("https://www.nhl.com/gamecenter/ott-vs-chi/2026/12/20/2026020577"),
   "https://www.nhl.com/gamecenter/ott-vs-chi/2026/12/20/2026020577")
eq("an MLB gameday", U.safePageUrl("https://www.mlb.com/gameday/745000"), "https://www.mlb.com/gameday/745000")
eq("an IMSA result", U.safePageUrl("https://imsa.results.alkamelcloud.com/Results/27_2027/03_x.CSV"),
   "https://imsa.results.alkamelcloud.com/Results/27_2027/03_x.CSV")
eq("a bare host gets a path", U.safePageUrl("https://espn.com"), "https://espn.com/")
;[
  ["a browser switch", "--gpu-launcher=/bin/sh"],
  ["a switch after a space", "https://www.espn.com/ --gpu-launcher=x"],
  ["plain http", "http://www.espn.com/nba"],
  ["file", "file:///etc/passwd"],
  ["javascript", "javascript:alert(1)"],
  ["an unknown host", "https://evil.example/x"],
  ["a look-alike host", "https://espn.com.evil.example/x"],
  ["a suffix look-alike", "https://notespn.com/x"],
  // What the NHL provider builds from "https://www.nhl.com" + gameCenterLink
  // when the link is "@evil.example/x".
  ["user info hiding the host", "https://www.nhl.com@evil.example/x"],
  ["a port", "https://www.espn.com:8443/x"],
  ["a newline", "https://www.espn.com/x\n--flag"],
  ["empty", ""],
  ["null", null]
].forEach(function(pair) { eq(pair[0] + " is refused", U.safePageUrl(pair[1]), "") })

console.log("\n=== logos ===")
eq("an ESPN logo", U.safeImageUrl("https://a.espncdn.com/i/teamlogos/nba/500/bos.png"), "https://a.espncdn.com/i/teamlogos/nba/500/bos.png")
eq("an http ESPN logo is upgraded", U.safeImageUrl("http://a.espncdn.com/i/teamlogos/nba/500/bos.png"), "https://a.espncdn.com/i/teamlogos/nba/500/bos.png")
eq("an NHL logo", U.safeImageUrl("https://assets.nhle.com/logos/nhl/svg/OTT_light.svg"), "https://assets.nhle.com/logos/nhl/svg/OTT_light.svg")
eq("a tracking pixel elsewhere", U.safeImageUrl("https://tracker.example/p.png"), "")
eq("a local file", U.safeImageUrl("file:///home/user/.ssh/id_ed25519"), "")
eq("plain http elsewhere is not upgraded into a pass", U.safeImageUrl("http://tracker.example/p.png"), "")
eq("no logo", U.safeImageUrl(""), "")
// Every league mark this plugin ships must still load.
Object.keys(L.CATALOG).forEach(function(slug) {
  var logo = L.logoFor(slug)
  if (logo !== "") eq(slug + " league mark passes", U.safeImageUrl(logo), logo)
})

console.log("\n=== notifications ===")
var argv = M.notificationArgv("G", "BOS score — BOS 3 · NYY 2", "Top 9th <b>bold</b>")
eq("the body is plain text", argv.indexOf("--body-text"), 3)
eq("the body follows --body-text", argv[4], "Top 9th <b>bold</b>")
eq("the headline is last", argv[argv.length - 1], "BOS score — BOS 3 · NYY 2")
var hostile = M.notificationArgv("G", "--icon=/tmp/x score — A 1 · B 0", "--exec")
check("a dashed headline cannot be an option", hostile[hostile.length - 1].charAt(0) !== "-", hostile[hostile.length - 1])
eq("but still reads the same", hostile[hostile.length - 1].replace("\u200b", ""), "--icon=/tmp/x score — A 1 · B 0")
eq("a dashed body is still only the body", hostile[hostile.length - 2], "--exec")
eq("no body, no --body-text", M.notificationArgv("G", "Title", "").indexOf("--body-text"), -1)
eq("the sender is the program", argv[0], "omarchy-notification-send")

console.log("\n=== conditional requests ===")
eq("nothing held: no If-None-Match", M.conditionalEtag({}, "nhl", "/c/x.etag"), "")
eq("held: compare", M.conditionalEtag({ nhl: [] }, "nhl", "/c/x.etag"), "/c/x.etag")
eq("another league held does not count", M.conditionalEtag({ nba: [] }, "nhl", "/c/x.etag"), "")
eq("no bucket at all", M.conditionalEtag(null, "nhl", "/c/x.etag"), "")

console.log("\n=== retired leagues ===")
;["wec", "elms", "lemans"].forEach(function(slug) {
  check(slug + " no longer resolves, so it is never polled", L.resolve(slug) === null)
  check(slug + " is not offered", L.BROWSE_ORDER.indexOf(slug) < 0)
  check(slug + " has no providers", L.providersFor(slug, {}).length === 0)
  check(slug + " still has a readable name", /no longer available/.test(L.displayName(slug)), L.displayName(slug))
})
check("imsa stays", L.resolve("imsa") !== null && L.providersFor("imsa")[0] === "endurance")
// A leftover follow must not break the card or the follow list.
var rows = M.buildRows({ route: "", follows: "lemans:24", followedLeagues: "wec", games: [], now: Date.now() })
check("today's card still builds", Array.isArray(rows) && rows.length > 0)
var list = M.buildRows({ route: "search", filter: "", follows: "lemans:24", followedLeagues: "wec", teams: [] })
check("the follow list still names them, so they can be unfollowed",
      list.some(function(r) { return r.kind === "league" && r.league === "wec" }))

console.log(failures === 0 ? "\nOK — all assertions passed" : "\n" + failures + " FAILURES")
process.exit(failures === 0 ? 0 : 1)
