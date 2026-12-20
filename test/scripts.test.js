// The two shell helpers: what a crest file may contain, and the byte limit.
var cp = require("child_process")
var fs = require("fs")
var os = require("os")
var path = require("path")

var root = path.join(__dirname, "..")
var dir = fs.mkdtempSync(path.join(os.tmpdir(), "scores-"))
var failed = 0
function check(name, ok) { if (!ok) { failed++; console.log("FAIL " + name) } }

function accepts(content) {
  var file = path.join(dir, "f")
  fs.writeFileSync(file, content)
  return cp.spawnSync("bash", [path.join(root, "crest.sh"), "check", file]).status === 0
}
check("png", accepts(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10])))
check("plain svg", accepts('<svg><defs><g id="a"/></defs><use href="#a" fill="url(#b)"/></svg>'))
check("html", !accepts("<html></html>"))
check("svg with a file image", !accepts('<svg><image xlink:href="/etc/x.png"/></svg>'))
check("svg with a remote ref", !accepts('<svg><use\nhref="http://x/y.svg#a"/></svg>'))
check("svg with a css url", !accepts("<svg><style>a{fill:url(http://x)}</style></svg>"))
check("svg with an entity", !accepts('<!DOCTYPE svg><svg/>'))

// fetch.sh with a stand-in curl that writes more than the limit.
var bin = path.join(dir, "curl")
function run(bytes) {
  fs.writeFileSync(bin, "#!/bin/sh\nhead -c " + bytes + " /dev/zero\n", { mode: 0o755 })
  return cp.spawnSync("bash", [path.join(root, "fetch.sh")], {
    env: { PATH: dir + ":" + process.env.PATH }, maxBuffer: 32 * 1024 * 1024
  })
}
var small = run(100)
check("small body passes", small.status === 0 && small.stdout.length === 100)
var big = run(9000000)
check("big body is refused", big.status === 63 && big.stdout.length === 0)

fs.rmSync(dir, { recursive: true })
if (failed) process.exit(1)
console.log("OK — all assertions passed")
