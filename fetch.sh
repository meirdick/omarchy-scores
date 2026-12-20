#!/usr/bin/env bash
# curl with a byte limit on what reaches the shell. curl's own --max-filesize
# counts compressed bytes before 8.20, so the output is cut here as well.
# Every argument goes to curl.
set -u
limit=8388608
out=$(mktemp) || exit 1
trap 'rm -f "$out"' EXIT
curl "$@" | head -c $((limit + 1)) >"$out"
status=${PIPESTATUS[0]}
if [ "$(stat -c %s "$out")" -gt "$limit" ]; then
  echo "response over $limit bytes" >&2
  exit 63
fi
cat "$out"
exit "$status"
