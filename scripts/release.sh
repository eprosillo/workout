#!/bin/sh
# Puts app/ from main on the live site. Add --check to stop before publishing.
cd "$(dirname "$0")/.." || exit 1
stop() { echo "Not published: $1"; exit 1; }
[ "$(git branch --show-current)" = main ] || stop "switch to main first."
[ -z "$(git status --porcelain)" ] || stop "commit your changes first."
git fetch -q origin || stop "GitHub can't be reached."
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || stop "main differs from GitHub. Run git pull, then git push."
git diff --quiet origin/gh-pages main:app && { echo "Nothing to publish. The live site already matches."; exit 0; }
num() { sed -n "$1" | head -1; }
new=$(num 's/^const VERSION = \([0-9]*\).*/\1/p' < app/app.js)
old=$(git show origin/gh-pages:app.js | num 's/^const VERSION = \([0-9]*\).*/\1/p')
[ "$new" -gt "$old" ] || stop "raise VERSION in app/app.js and CACHE in app/sw.js above $old."
npm test >/dev/null 2>&1 || stop "some tests fail. Run npm test to see which."
site=$(git subtree split -q --prefix app main) || stop "the site could not be built."
[ "$1" = --check ] && { echo "Version $new is ready to publish. Version $old is live."; exit 0; }
git push -q origin "${site}:refs/heads/gh-pages" || stop "GitHub refused the update."
echo "Version $new is on its way. It's usually live within two minutes."
