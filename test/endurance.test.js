// Run: node test/endurance.test.js
//
// Fixtures are real captures: the result links from IMSA's index page, and a
// genuine race classification.
var fs = require("fs")
var E = require("../Endurance.js")

var failures = 0
function check(label, ok, detail) { if (!ok) { failures++; console.log("FAIL  " + label + (detail ? "  " + detail : "")) } }
function eq(label, actual, expected) { check(label, actual === expected, "got " + JSON.stringify(actual) + " want " + JSON.stringify(expected)) }

var now = Date.now()
function fixture(name) { return fs.readFileSync(__dirname + "/../fixtures/endurance/" + name, "utf8") }

console.log("=== index parsing ===")
var sessions = E.parseIndex(fixture("imsa-index.txt"), "imsa")
var best = E.pickLatest(sessions)
console.log("  imsa  classifications=" + sessions.length +
            " latest: " + (best ? best.event + " / " + E.prettySession(best) : "none"))
check("imsa finds classifications", sessions.length > 0)
check("imsa picks one", best !== null)
// The whole point is the race, not the third practice session.
check("imsa picks a race", /race/i.test(best.session + " " + best.file), best.session)
check("imsa builds a URL", E.classificationUrl("imsa", best).indexOf("https://imsa.results.alkamelcloud.com/Results/") === 0)
// Only the 03_ family is a classification; 23_Analysis and 26_Weather are not.
sessions.forEach(function(s) { check("imsa only takes classifications", /^03_/.test(s.file), s.file) })

// A race split into hours must resolve to the last one, or the standings are
// whatever they were an hour before the finish. Links are URL-encoded on the
// page, as they are here.
var hourly = E.parseIndex([
  "Results/15_2026/03_DAYTONA/1_IMSA/202601251340_Race/06_Hour%206/03_Classification_Race_Hour%206.CSV",
  "Results/15_2026/03_DAYTONA/1_IMSA/202601251340_Race/24_Hour%2024/03_Classification_Race_Hour%2024.CSV",
  "Results/15_2026/03_DAYTONA/1_IMSA/202601251340_Race/Hour%2012/03_Classification_Race_Hour%2012.CSV"
].join("\n"), "imsa")
eq("hour folders are read", hourly.map(function(s) { return s.hour }).join(","), "6,24,12")
eq("the final hour wins", E.pickLatest(hourly).hour, 24)

console.log("\n=== retired championships ===")
// The WEC, ELMS and Le Mans sites stopped publishing a public index in
// December 2026. Their slugs must be gone, not half-working.
;["wec", "elms", "lemans"].forEach(function(slug) {
  check(slug + " is not a championship", E.championship(slug) === null)
  eq(slug + " has no index", E.indexUrl(slug), "")
})

console.log("\n=== hostile links ===")
// A scraped link is part of a curl argument. Only the published shape passes.
var good = "Results/27_2027/00_Daytona%20International%20Speedway/01_IMSA/202612100900_Session%201/03_Results_Session%201.CSV"
check("a real link passes", E.isSafeHref(good))
;[
  ["curl glob range", "Results/x/[1-100000]/03_a.CSV"],
  ["curl glob set", "Results/x/{a,b}/03_a.CSV"],
  ["parent directory", "Results/../../etc/03_a.CSV"],
  ["encoded parent directory", "Results/%2e%2e/03_a.CSV"],
  ["absolute URL", "https://evil.example/Results/03_a.CSV"],
  ["option", "--output=/tmp/x Results/03_a.CSV"],
  ["not a CSV", "Results/x/03_a.php"],
  ["query string", "Results/x/03_a.CSV?x=1"]
].forEach(function(pair) { check(pair[0] + " is refused", !E.isSafeHref(pair[1]), pair[1]) })
var hostile = E.parseIndex('<a href="Results/x/[1-9]/202601010000_Race/03_a.CSV">x</a>', "imsa")
eq("a glob link is not even listed", hostile.length, 0)
eq("no URL for a hostile entry", E.classificationUrl("imsa", { href: "Results/[1-9]/03_a.CSV" }), "")

console.log("\n=== classification parsing ===")
var rows = E.parseClassification(fixture("imsa-race.csv"))
console.log("  imsa entries=" + rows.length + "  winner: #" + rows[0].number + " " + rows[0].team)
check("imsa parses rows", rows.length > 0)
eq("imsa starts at P1", rows[0].position, 1)
check("imsa names the winner", rows[0].team !== "")
check("imsa has a car number", rows[0].number !== "")
// Positions must ascend; the file order is not guaranteed.
for (var i = 1; i < rows.length; i++)
  check("imsa positions ascend", rows[i].position >= rows[i - 1].position)
// The BOM: without stripping it the first column name is "﻿POSITION"
// and every lookup misses, yielding zero rows.
check("imsa survives the BOM", rows[0].position === 1)
check("IMSA lists drivers", rows[0].drivers.length >= 2, JSON.stringify(rows[0].drivers))
check("IMSA carries a class", rows[0].cls !== "")
check("IMSA carries laps", rows[0].laps !== "")
check("IMSA carries a gap for P2", rows[1].gap !== "")

console.log("\n=== is it a classification at all ===")
check("the real file is", E.looksLikeClassification(fixture("imsa-race.csv")))
// What the results hosts answer for a missing file: a 200 HTML page.
check("an HTML page is not", !E.looksLikeClassification('<!doctype html><html><head><title>Loading...</title></head></html>'))
check("an empty body is not", !E.looksLikeClassification(""))
check("a header with no rows is not", !E.looksLikeClassification("POSITION;NUMBER;TEAM\n"))

console.log("\n=== normalized game ===")
var game = E.toGame("imsa", best, rows, now)
console.log("  \"" + game.name + "\"  [" + game.sessionLabel + "]  " + game.state)
game.leaders.forEach(function(l) { console.log("    " + l.order + ". " + l.name + "  " + l.detail) })
check("it is an event", game.isEvent === true)
// Results, never live. Anything else would make the poller treat it as live.
eq("always final", game.state, "FINAL")
eq("three leaders", game.leaders.length, 3)
check("winner shows the class", game.leaders[0].detail === rows[0].cls)
check("the rest show a gap", game.leaders[1].detail !== game.leaders[2].detail,
      "both read " + game.leaders[1].detail)
check("no team sides", game.home.abbr === "" && game.away.abbr === "")
check("start time parsed from the folder stamp", game.startUtc > 0)
check("no rows is no game, not an empty final", E.toGame("imsa", best, [], now) === null)

var followed = E.toGame("imsa", best, rows, now, [rows[rows.length - 1].number])
check("a followed car is shown wherever it finished",
      followed.leaders.some(function(l) { return l.followed === true }))

console.log("\n=== bad input ===")
eq("empty CSV", E.parseClassification("").length, 0)
eq("headers only", E.parseClassification("POSITION;NUMBER").length, 0)
eq("garbage CSV", E.parseClassification("not;a;classification").length, 0)
eq("empty index", E.parseIndex("", "imsa").length, 0)
eq("index with no results", E.parseIndex("<html><body>nothing</body></html>", "imsa").length, 0)
check("nothing to pick returns null", E.pickLatest([]) === null)
check("unknown championship has no index", E.indexUrl("nope") === "")
check("imsa has one", E.indexUrl("imsa").indexOf("https://") === 0)
eq("event names are cleaned", E.cleanEventName("04_SAO PAULO"), "Sao Paulo")
eq("a bad stamp is zero", E.stampToMs("nope"), 0)

console.log(failures === 0 ? "\nOK — all assertions passed" : "\n" + failures + " FAILURES")
process.exit(failures === 0 ? 0 : 1)
