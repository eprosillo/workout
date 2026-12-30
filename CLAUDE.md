# Workout app

One person's workout planner and journal. Plain JavaScript with no build step. See README.md for how it works.

- **This repository is public.** Never put names, health or food details, email addresses, passcodes or keys in code, tests, docs or commits. Personal details go in `private/`, which Git ignores.
- Her data exists only on her phone (localStorage key `workout-v1`). Every change must keep old data working: add new fields in `upgrade` in `app/logic.js`, and test it with older data.
- Work on a branch. Run `npm test`, and check screens at 375 px wide in light and dark.
- Publish only when the owner asks: raise `VERSION` in `app/app.js` and `CACHE` in `app/sw.js` together, merge to main, push, then `npm run release`. Afterwards check that the live site shows the new version.
- New files in `app/` must be listed in `FILES` in `app/sw.js`, or the app won't work offline.
- Don't rename the repository or its owner. The app's address would change, and her data could be left behind.
- The app shouldn't focus on body weight or calories. The walk isn't part of the workout time.
- The AI chat is on hold and hidden.
