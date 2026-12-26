#!/bin/bash
# Bundle and run every tests/*.test.ts. Uses a throwaway Taskwarrior database; never your own.
cd "$(dirname "$0")/.." || exit 2
node_modules/.bin/tsc -noEmit -skipLibCheck || exit 1
S=$(mktemp -d); mkdir -p "$S/data" "$S/hooks"
printf 'data.location=%s/data\nconfirmation=off\nhooks=1\nhooks.location=%s/hooks\n' "$S" "$S" > "$S/taskrc"
fail=0
for t in tests/*.test.ts; do
  out="$S/$(basename "$t" .test.ts).cjs"
  node_modules/.bin/esbuild "$t" --bundle --platform=node --format=cjs --alias:obsidian=./tests/stub-obsidian.mjs --outfile="$out" --log-level=error || { fail=1; continue; }
  echo "== $t"
  TW_BIN=$(command -v task) TW_SANDBOX="$S" TASKRC="$S/taskrc" TASKDATA="$S/data" node "$out" 2>&1 | grep -E "✗|passed" ; [ "${PIPESTATUS[0]}" = 0 ] || fail=1
done
rm -rf "$S"; exit $fail
