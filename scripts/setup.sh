#!/bin/sh
# Run once on each computer after cloning.
cd "$(dirname "$0")/.." || exit 1
# Commits here are public, so use GitHub's private address instead of a real one.
git config user.name eprosillo
git config user.email 259745391+eprosillo@users.noreply.github.com
git config pull.ff only
mkdir -p private
node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null || { echo "Install Node 22 or later from https://nodejs.org, then run this again."; exit 1; }
npm test >/dev/null 2>&1 || { echo "Some tests fail. Run npm test to see which."; exit 1; }
echo "Ready. Run npm start, then open http://localhost:4173"
