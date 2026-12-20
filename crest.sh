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

# PNG and JPEG by their first bytes. SVG only if nothing in it can reach out to
# another file or address.
acceptable() {
  local head
  head=$(head -c 4 "$1" | od -An -tx1 | tr -d ' \n')
  case "$head" in
    89504e47 | ffd8ff*) return 0 ;;
  esac
  grep -qi '<svg' "$1" || return 1
  ! tr '\n\t' '  ' <"$1" | grep -qiE \
    '<!DOCTYPE|<!ENTITY|<(image|script|foreignObject)\b|@import|href *= *["'\''] *[^#"'\'' ]|url\( *["'\'']? *[^#"'\'' )]|&#'
}

if [ "$1" = check ]; then
  acceptable "$2"
  exit
fi

url=$1 dest=$2
if [ -s "$dest" ]; then
  echo "$dest"
  exit 0
fi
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
