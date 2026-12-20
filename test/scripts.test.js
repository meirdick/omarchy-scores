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
function png(width, height, extra) {
  var b = Buffer.alloc(24 + (extra || 0))
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b)
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}
check("png", accepts(png(500, 500)))
check("png at the limit", accepts(png(1024, 1024)))
check("too wide", !accepts(png(1025, 10)))
check("too tall", !accepts(png(10, 100000)))
check("zero size", !accepts(png(0, 10)))
check("too many bytes", !accepts(png(10, 10, 1048576)))
check("signature only", !accepts(png(10, 10).subarray(0, 8)))
check("jpeg", !accepts(Buffer.from([0xff, 0xd8, 0xff, 0xe0])))
check("svg", !accepts("<svg/>"))

// A cached file that fails is removed, not returned. The URL is unreachable.
var cached = path.join(dir, "cached.png")
fs.writeFileSync(cached, png(5000, 5000))
var res = cp.spawnSync("bash", [path.join(root, "crest.sh"), "https://127.0.0.1:1/x.png", cached])
check("bad cache is refused", res.status !== 0 && String(res.stdout) === "" && !fs.existsSync(cached))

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
