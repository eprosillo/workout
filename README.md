# Workout

A single-user fitness planner and journal: two alternating strength workouts, a guided week planner, other activities, and daily notes. Data stays in the phone's browser storage. The optional AI chat is the only part that uses a server.

- Run: `npm start`, then open http://localhost:4173
- Test: `npm test`
- Her routine, exercises and tags: `app/seed.js` (used only the first time the app opens on a device)
- Rules (progression, swaps, generation): `app/logic.js`

To install it on a phone, host the `app/` folder at any https address, open it in Safari,
and choose Share, then Add to Home Screen. Use it from the icon: on iPhone, the icon
and the Safari tab keep separate data.

## Working on more than one computer

GitHub holds the shared copy. On a new computer, with Git, Node 22 or later and access to this repository:

1. `git clone https://github.com/eprosillo/workout.git`
2. In the new folder, `npm run setup`

Before you start working, `git pull`. When you stop, commit and `git push`, so the other computer can pick it up. `private/` never syncs; copy it across yourself.

## Publishing

1. Raise `CACHE` in `app/sw.js` and `VERSION` in `app/app.js` to the same new number.
2. Commit, merge to `main` and push.
3. `npm run release` runs the tests and puts `app/` on the live site. `npm run release -- --check` stops before publishing.

## AI chat (optional)

`server/` is a small Cloudflare Worker that holds the AI key and passes her messages to Claude. It accepts requests only from the app's address with the right passcode, and up to `DAILY_MESSAGES` a day. **The chat is on hold:** it's hidden in the app until `SERVER` in `app/chat.js` is filled in with the server's address (`https://workout-chat.eprosillo.workers.dev`).

1. In `server/`: `npm install`, then `npx wrangler login`.
2. `npx wrangler secret put ANTHROPIC_API_KEY`, then `npx wrangler secret put PASSCODE` (12 characters or more). Never put either in a file that gets committed.
3. `npm run deploy`, and put the address it prints in `SERVER`.

The AI only suggests changes. `tryChanges` in `app/logic.js` checks each one, and nothing is saved until she taps Apply.

## Hiking plan

Week tab, **Train for a hike**. A 35-week plan that ends on the day of the hike. `app/hike.js` holds the rules and `app/hikescreens.js` the screens.

- Sessions aren't stored. They're worked out from the hike date, her chosen weekdays and what she has logged, so they show up in Today, Week and the AI chat by themselves.
- `LONG` is the planned long walk for each week. She is never asked for more than 15% above her longest walk of the last four weeks.
- Every fourth week is easier: 2 sets, less cardio and a shorter long walk.
- `HINGE` is the deadlift path in Workout B. She confirms each step.
- The midweek strength session (from week 9) is a placeholder until its exercises are chosen.
- Trail details and check-ins stay on the phone, in the same saved data as everything else. The AI chat gets the hike date, the trail's distance, climb and altitude, and the last week of check-ins, but not the trail's name.

## Progress and recovery

`app/recovery.js`. Reps go from 8 to 10, then the weight goes up and reps drop back (to 6 after a big jump). One change a week, and none while her check-ins say she's still recovering. All-over aches offer a lighter week: 1 set, less weight, short walks and no running.

## Personal details

Health and food notes never go in this repository. She types them in **Profile, About me**, or loads a file with **Import a backup or details file**. The file looks like `{ "kind": "about-me", "about": { "goals": "", "health": "", "meals": "", "snacks": "", "avoid": "", "limit": "", "tips": "", "time": "12:30" }, "weights": [5, 10] }`. Keep it in `private/`, which Git ignores. The AI chat sees About me only if she turns that on.

## Backups

Everything is stored on her phone. The Today tab asks for a backup once there are three entries, then every two weeks while she keeps logging (`backupDue` in `app/logic.js`).
