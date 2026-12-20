#!/usr/bin/env bash
# Fetch one team crest into the cache and print the file's path.
#
# The image loader follows redirects and reads any size, so it is never given a
# remote address. This fetches with a byte limit and no redirects, then checks
# what arrived. The caller has already checked the host (Urls.js).
#
#   crest.sh <https url> <destination>
#   crest.sh check <file>
set -u
limit=1048576

# PNG only: one image, self-contained, and its size is in the header. A file
# must be within the byte limit and at most 1024 px on each side.
side=1024
acceptable() {
  local header width height
  [ -f "$1" ] && [ ! -L "$1" ] && [ "$(stat -c %s "$1")" -le "$limit" ] || return 1
  header=$(head -c 24 "$1" | od -An -v -tx1 | tr -d ' \n')
  # Signature, then the IHDR chunk (13 bytes) with width and height.
  [ "${header:0:32}" = 89504e470d0a1a0a0000000d49484452 ] && [ ${#header} -eq 48 ] || return 1
  width=$((16#${header:32:8}))
  height=$((16#${header:40:8}))
  [ "$width" -ge 1 ] && [ "$width" -le "$side" ] && [ "$height" -ge 1 ] && [ "$height" -le "$side" ]
}

if [ "$1" = check ]; then
  acceptable "$2"
  exit
fi

url=$1 dest=$2
# A cached file gets the same checks as a new one.
if acceptable "$dest"; then
  echo "$dest"
  exit 0
fi
rm -f -- "$dest"
mkdir -p "$(dirname "$dest")" || exit 1
tmp=$(mktemp "$dest.XXXXXX") || exit 1
trap 'rm -f "$tmp"' EXIT
# No -L: a redirect is a failure, so the address that was checked is the one read.
curl -fsS -g --proto =https --max-time 12 --max-filesize "$limit" -- "$url" |
  head -c $((limit + 1)) >"$tmp"
[ "${PIPESTATUS[0]}" -eq 0 ] || exit 1
[ "$(stat -c %s "$tmp")" -le "$limit" ] || exit 1
acceptable "$tmp" || exit 1
mv "$tmp" "$dest" && echo "$dest"
