#!/usr/bin/env bash
# Regression tests for check-render.mjs. Run in a directory that has Playwright installed.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/../../skills/design-system-iterate/scripts/check-render.mjs"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
failures=0

check() { # description, expected exit code, actual exit code
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1 (expected $2, got $3)"; failures=$((failures + 1)); fi
}

good="$(node "$script" "$out" "$here/fixtures/good.html" 2>&1)"
check "good fixture has no findings" 0 $?
[ "$failures" -eq 0 ] || echo "$good"

bad="$(node "$script" "$out" "$here/fixtures/bad.html" 2>&1)"
check "bad fixture has findings" 1 $?
for expected in '"Too faint" contrast' '"Small and thin" is only 14px' 'shorter than 44px: Tiny' 'horizontal overflow'; do
  printf '%s' "$bad" | grep -qF -- "$expected"
  check "reports: $expected" 0 $?
done

[ -f "$out/good-390.png" ] && [ -f "$out/good-1200.png" ]
check "saves a screenshot at each width" 0 $?

node "$script" >/dev/null 2>&1
check "wrong usage exits with 2" 2 $?

[ "$failures" -eq 0 ] || exit 1
