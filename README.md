# Workout

A single-user fitness planner and journal: two alternating strength workouts, a guided week planner, other activities, and daily notes. No accounts and no server: data stays in the phone's browser storage.

- Run: `npm start`, then open http://localhost:4173
- Test: `npm test`
- Her routine, exercises and tags: `app/seed.js` (used only the first time the app opens on a device)
- Rules (progression, swaps, generation): `app/logic.js`

To install it on a phone, host the `app/` folder at any https address, open it in Safari,
and choose Share, then Add to Home Screen. Use it from the icon: on iPhone, the icon
and the Safari tab keep separate data.

On every release, bump `CACHE` in `app/sw.js` and `VERSION` in `app/app.js` to the same number.
