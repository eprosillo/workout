import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from '../app/seed.js';
import * as L from '../app/logic.js';
import { readFileSync } from 'node:fs';

const MON = new Date(2026, 11, 28, 9);
function finished(db, id = 'A', over = {}) {
  const a = L.startSession(db, id, MON);
  for (const s of a.steps) while (!L.isDone(s)) s.log.push({ ...L.nextSlot(s), reps: s.reps, load: s.load });
  return { ...a, walkMin: 10, effort: 5, pain: 1, ...over };
}

test('hip thrust is 5 lb and logged per side', () => {
  const db = freshDb(), s = finished(db).steps.find(x => x.exId === 'hip-thrust');
  assert.equal(s.load, 5);
  assert.deepEqual(s.log.slice(0, 3).map(l => [l.set, l.side]), [[1, 'Left'], [1, 'Right'], [2, 'Left']]);
});
test('schedule: Monday A, then Friday B, then Monday A', () => {
  const db = freshDb();
  assert.equal(L.nextWorkout(db, MON).id, 'A');
  db.sessions.push(finished(db));
  assert.deepEqual([L.nextWorkout(db, MON).id, L.nextWorkout(db, MON).inDays], ['B', 4]);
  assert.equal(L.nextWorkout(db, new Date(2027, 0, 2)).id, 'A');
});
test('generated routines keep every block and never conflict, for every tag', () => {
  for (const tag of [...freshDb().profile.tagList, 'ALL']) for (let k = 0; k < 40; k++) {
    const db = freshDb();
    db.profile.limits = tag === 'ALL' ? [...db.profile.tagList] : [tag];
    const base = L.current(db.templates.A);
    base.warmup[0] = L.newItem(L.exById(db, 'cat-cow'));
    const r = L.generateRoutine(db, base);
    for (const b of L.BLOCKS) {
      assert.ok(r[b].length, `${tag} ${b}`);
      for (const i of r[b]) assert.ok(L.isSafe(L.exById(db, i.exId), db.profile), `${tag} ${i.exId}`);
      assert.equal(new Set(r[b].map(i => i.exId)).size, r[b].length);
    }
    assert.equal(r.walkMin, base.walkMin);
  }
});
test('generation respects equipment', () => {
  const db = freshDb(); db.profile.equipment = [];
  assert.ok(L.generateRoutine(db, L.current(db.templates.B)).main.every(i => L.exById(db, i.exId).equipment === 'none'));
});
test('swaps are safe and put the same area first', () => {
  const db = freshDb(); db.profile.limits = ['Deep knee bend'];
  const o = L.swapOptions(db, 'squat', ['rdl']);
  assert.equal(o[0].area, 'Legs');
  assert.ok(!o.some(e => ['split-squat', 'rdl', 'squat'].includes(e.id)));
});
test('saving appends a version and leaves the original alone', () => {
  const db = freshDb(), t = db.templates.A, orig = JSON.stringify(t.versions[0]);
  const d = structuredClone(L.current(t)); d.main[0].reps = 12;
  L.saveVersion(t, d, 'Edited'); d.main[0].reps = 99;
  assert.equal(L.current(t).main[0].reps, 12);
  assert.equal(JSON.stringify(t.versions[0]), orig);
});
test('progression only after a complete, comfortable workout', () => {
  const db = freshDb();
  assert.deepEqual(L.progressionFor(db, finished(db)).map(s => s.exId), ['hip-thrust', 'single-leg-sts']); // no dead bug, no heavier dumbbell for the press
  assert.equal(L.progressionFor(db, finished(db, 'A', { effort: 8 })).length, 0);
  assert.equal(L.progressionFor(db, finished(db, 'A', { pain: 3 })).length, 0);
  const s = finished(db); s.steps.find(x => x.exId === 'hip-thrust').log.pop();
  assert.ok(!L.progressionFor(db, s).some(x => x.exId === 'hip-thrust'));
});
test('accepting a suggestion makes one new version with one change', () => {
  const db = freshDb();
  db.suggestions = L.progressionFor(db, finished(db));
  L.acceptSuggestion(db, db.suggestions.find(s => s.exId === 'hip-thrust').id, 'load');
  const hip = L.current(db.templates.A).main[0];
  assert.deepEqual([hip.load, hip.reps, db.templates.A.versions.length, db.suggestions.length], [7, 6, 2, 1]);
});
test('CSV and backup', () => {
  const db = freshDb(); db.sessions.push(finished(db));
  assert.ok(L.toCsv(db).includes('Hip thrust,1,Left,10,reps,5 lb,10,5,1'));
  assert.ok(L.checkBackup(JSON.parse(JSON.stringify(db))));
  assert.throws(() => L.checkBackup({ schema: 1 }));
});
test('her routine matches what she gave', () => {
  const db = freshDb(), show = id => L.current(db.templates[id]).main.map(i => {
    const e = L.exById(db, i.exId); return `${e.name} ${i.sets}x${i.reps}${e.perSide ? ' side' : ''} ${L.fmtLoad(e.loadType, i.load)}`; });
  assert.deepEqual(show('A'), ['Hip thrust 3x10 side 5 lb', 'Single-leg sit to stand 3x10 side 5 lb', 'Dead bug with wall band 3x12 Light wall band', 'Chest press 3x10 10 lb']);
  assert.deepEqual(show('B'), ['Hip thrust 3x10 side 5 lb', 'Squat 3x8 10 lb', 'Half-kneeling windmill 3x8 side 5 lb', 'Bicep curl 3x8 7 lb']);
  for (const id of ['A', 'B']) {
    const v = L.current(db.templates[id]);
    assert.equal(v.walkMin, 15);
    for (const b of ['warmup', 'cooldown']) assert.equal(v[b].reduce((t, i) => t + i.sets * i.reps * (L.exById(db, i.exId).perSide ? 2 : 1), 0), 180);
  }
});
test('loads only move between dumbbells she owns', () => {
  assert.deepEqual([[5, 1], [7, 1], [10, 1], [7, -1], [5, -1]].map(([l, d]) => L.stepLoad('lb', l, d)), [7, 10, 10, 5, 0]);
  const db = freshDb();
  assert.ok(!L.progressionFor(db, finished(db)).some(s => s.exId === 'chest-press'));
  db.profile.weights.push(15); assert.equal(L.progressionFor(db, finished(db)).find(s => s.exId === 'chest-press').toLoad, 15);
});
test('fitting to time: walk, warm-up, cool-down and saved plan never change', () => {
  const db = freshDb();
  for (const id of ['A', 'B']) {
    const plan = L.current(db.templates[id]), before = JSON.stringify(db.templates);
    const own = [...L.current(db.templates.A).main, ...L.current(db.templates.B).main];
    let last = 0;
    for (let m = 10; m <= 60; m += 5) {
      const v = L.planFor(db, id, m), est = L.estimateMinutes(db, v);
      assert.deepEqual([v.warmup, v.cooldown, v.walkMin], [plan.warmup, plan.cooldown, 15]);
      assert.ok(est <= m, `${id} ${m} got ${est}`);
      assert.ok(est >= last, 'more time never means less work'); last = est;
      assert.ok(v.main.every(i => own.some(p => p.exId === i.exId && p.reps === i.reps && p.load === i.load && i.sets <= p.sets)), 'only her own exercises and amounts');
      assert.equal(new Set(v.main.map(i => i.exId)).size, v.main.length);
    }
    assert.equal(JSON.stringify(db.templates), before);
    assert.deepEqual(L.planFor(db, id, null), plan);
  }
});
test('the walk is not counted in workout time', () => {
  const db = freshDb(), v = structuredClone(L.current(db.templates.A)), est = L.estimateMinutes(db, v);
  v.walkMin = 60; assert.equal(L.estimateMinutes(db, v), est);
});
test('long days never bring in a conflicting exercise', () => {
  const db = freshDb(); db.profile.limits = ['Twisting'];
  assert.ok(!L.planFor(db, 'A', 60).main.some(i => i.exId === 'windmill'));
});
test('a comfortable short day keeps earlier suggestions, a painful one clears them', () => {
  const run = pain => {
    const db = freshDb(); L.updateSuggestions(db, finished(db));
    const a = L.startSession(db, 'A', MON, 20);
    for (const s of a.steps) while (!L.isDone(s)) s.log.push({ ...L.nextSlot(s), reps: s.reps, load: s.load });
    L.updateSuggestions(db, { ...a, effort: 4, pain }); return db.suggestions.length;
  };
  assert.deepEqual([run(0), run(6)], [2, 0]);
});

// A finished workout where main sets take `x` times as long as expected.
function timed(db, x, day = 1, tweak = () => {}) {
  const start = new Date(2026, 10, day, 9), a = L.startSession(db, 'A', start);
  let at = start.getTime();
  for (const s of a.steps) while (!L.isDone(s)) {
    const slot = L.nextSlot(s), first = !s.log.length;
    const sec = s.reps * (s.unit === 'sec' ? 1 : L.REP_SEC) + (slot.side === 'Left' ? 0 : s.rest) + (first ? L.SETUP_SEC : 0);
    at += sec * 1000 * (s.block === 'main' ? x : 1);
    s.log.push({ ...slot, reps: s.reps, load: s.load, at });
  }
  tweak(a);
  return { ...a, walkMin: 15, effort: 5, pain: 0, endedAt: new Date(at + 36e5).toISOString() };
}
const near = (a, b, e = .02) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('pace needs two timed workouts, then changes the estimate and the fit', () => {
  const db = freshDb(), plan = L.current(db.templates.A), base = L.estimateMinutes(db, plan), short = L.planFor(db, 'A', 20);
  db.sessions.push(timed(db, 1.5, 1));
  assert.equal(L.estimateMinutes(db, plan), base);
  db.sessions.push(timed(db, 1.5, 2));
  near(L.pace(db).main.x, 1.5); near(L.pace(db).fixed.x, 1);
  assert.equal(L.estimateMinutes(db, plan), 27);
  const fit = L.planFor(db, 'A', 20);
  assert.ok(L.estimateMinutes(db, fit) <= 20);
  assert.ok(fit.main.reduce((n, i) => n + i.sets, 0) < short.main.reduce((n, i) => n + i.sets, 0));
});
test('pace uses the middle of the last five, so one odd day does not matter', () => {
  const db = freshDb();
  [2, 2, 1.2, 1.2, 1.9, 1.2, 1.2].forEach((x, i) => db.sessions.push(timed(db, x, i + 1)));
  near(L.pace(db).main.x, 1.2); assert.equal(L.pace(db).main.n, 5);
});
test('interruptions, untimed and ticked-off workouts do not skew pace', () => {
  const db = freshDb();
  db.sessions.push(timed(db, 1, 1, a => { // phone put away for 40 minutes mid-workout
    const l = a.steps.flatMap(s => s.log); l.slice(12).forEach(x => x.at += 24e5); }));
  db.sessions.push(timed(db, 1, 2));
  near(L.pace(db).main.x, 1, .06);
  db.sessions.push(timed(db, 1, 3, a => a.steps.forEach(s => s.log.forEach(l => delete l.at))));
  db.sessions.push(timed(db, .05, 4));
  assert.equal(L.pace(db).main.n, 2);
});
test('workout time leaves out the walk', () => {
  const db = freshDb(), t = L.timing(timed(db, 1));
  assert.equal(Math.round((t.main.real + t.fixed.real) / 60), L.estimateMinutes(db, L.current(db.templates.A)));
});
test('her Monday is estimated at the 20 minutes it really took', () => {
  const db = freshDb(); assert.equal(L.estimateMinutes(db, L.current(db.templates.A)), 20);
});
test('an installed app gets the corrected rest once, as a new version', () => {
  const db = freshDb(); delete db.restChecked;
  for (const t of Object.values(db.templates)) t.versions[0].main.forEach(i => { i.rest = 60; });
  db.templates.A.versions[0].main[1].rest = 90;
  L.correctRest(db); L.correctRest(db);
  assert.deepEqual(L.current(db.templates.A).main.map(i => i.rest), [20, 90, 20, 20]);
  assert.deepEqual([db.templates.A.versions.length, db.templates.A.versions[0].main[0].rest], [2, 60]);
});
test('the app and its offline copy have the same version number', () => {
  const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
  assert.equal(read('app.js').match(/VERSION = (\d+)/)[1], read('sw.js').match(/workout-(\d+)'/)[1]);
});

const hurting = (db, ids, over, id = 'A') => { const s = finished(db, id, over); s.steps.forEach(x => { if (ids.includes(x.exId)) x.hurt = true; }); return s; };
test('a marked exercise is held back and the others still progress', () => {
  const db = freshDb(), names = s => L.progressionFor(db, s).map(x => x.exId);
  assert.deepEqual(names(hurting(db, ['hip-thrust'], { pain: 3 })), ['single-leg-sts']);
  assert.deepEqual(names(hurting(db, ['hip-thrust'], { pain: 0 })), ['single-leg-sts']);
  assert.deepEqual(names(hurting(db, [], { pain: 3 })), []);
  assert.deepEqual(names(hurting(db, ['hip-thrust'], { pain: 4 })), []);
  assert.deepEqual(names(hurting(db, ['hip-thrust'], { pain: 3, effort: 8 })), []);
});
test('pain on one day drops the waiting suggestion for that exercise on the other day too', () => {
  const db = freshDb();
  L.updateSuggestions(db, finished(db, 'B'));
  assert.ok(db.suggestions.some(s => s.templateId === 'B' && s.exId === 'hip-thrust'));
  L.updateSuggestions(db, hurting(db, ['hip-thrust'], { pain: 3 }));
  assert.ok(!db.suggestions.some(s => s.exId === 'hip-thrust'));
  assert.equal(db.suggestions.filter(s => s.templateId === 'B').length, 3);
});
test('pain list counts, clears after a pain-free day, and exports', () => {
  const db = freshDb(), at = d => ({ startedAt: `2026-12-${d}T09:00:00.000Z`, date: `2026-12-${d}` });
  db.sessions.push(hurting(db, ['hip-thrust'], { ...at(14), pain: 3 }), hurting(db, ['hip-thrust', 'dead-bug'], { ...at(21), pain: 3 }), finished(db, 'B', at(25)));
  assert.deepEqual(L.painList(db).map(r => [r.exId, r.hurt, r.done, r.last, r.latest]),
    [['hip-thrust', 2, 3, '2026-12-21', false], ['dead-bug', 1, 2, '2026-12-21', true]]);
  const csv = L.toCsv(db);
  assert.ok(csv.includes('Dead bug with wall band,1,,12,reps,Light wall band,10,5,3,yes'));
  assert.equal(new Set(csv.split('\n').map(r => r.split(',').length)).size, 1);
});

const TUE = new Date(2026, 11, 29, 18);
test('a past workout starts as the plan on the last scheduled day', () => {
  const db = freshDb(), p = L.startPast(db, 'A', TUE);
  assert.deepEqual([p.date, p.walkMin, p.steps.every(s => s.did)], ['2026-12-28', 15, true]);
  const s = L.savePast(db, { ...p, effort: 5, pain: 0, tookMin: 20 });
  assert.deepEqual(s.steps.find(x => x.exId === 'hip-thrust').log.map(l => [l.set, l.side, l.reps, l.load]),
    [[1, 'Left', 10, 5], [1, 'Right', 10, 5], [2, 'Left', 10, 5], [2, 'Right', 10, 5], [3, 'Left', 10, 5], [3, 'Right', 10, 5]]);
  assert.equal(L.ymd(new Date(s.startedAt)), '2026-12-28');
  assert.equal(db.suggestions.length, 2);
  assert.notEqual(L.startPast(db, 'A', TUE).date, '2026-12-28');
});
test('her changes are logged against the plan, and hold back what she did not finish', () => {
  const db = freshDb(), p = L.startPast(db, 'A', TUE), by = id => p.steps.find(s => s.exId === id);
  by('hip-thrust').got.sets = 2; by('dead-bug').did = false; by('dead-bug').hurt = true; by('chest-press').got.reps = 8;
  const s = L.savePast(db, { ...p, effort: 5, pain: 0 });
  assert.equal(s.steps.find(x => x.exId === 'hip-thrust').log.length, 4);
  assert.deepEqual([s.steps.find(x => x.exId === 'dead-bug').log.length, s.steps.find(x => x.exId === 'dead-bug').hurt], [0, false]);
  assert.deepEqual(db.suggestions.map(x => x.exId), ['single-leg-sts']);
});
test('the minutes she enters teach the app her pace', () => {
  const db = freshDb(), p = L.startPast(db, 'A', TUE), plan = L.current(db.templates.A);
  L.savePast(db, { ...p, effort: 5, pain: 0, tookMin: 27 }); L.savePast(db, { ...p, date: '2026-12-21', effort: 5, pain: 0, tookMin: 27 });
  assert.deepEqual([L.pace(db).main.n, L.pace(db).fixed.n], [2, 0]);
  assert.equal(L.estimateMinutes(db, plan), 27);
  L.savePast(db, { ...p, date: '2026-12-14', effort: 5, pain: 0 }); assert.equal(L.pace(db).main.n, 2);
});
test('adding an older workout leaves current suggestions alone', () => {
  const db = freshDb(), p = L.startPast(db, 'A', TUE);
  L.savePast(db, { ...p, effort: 5, pain: 0 }); L.savePast(db, { ...p, date: '2026-12-14', effort: 9, pain: 6 });
  assert.equal(db.suggestions.length, 2);
});

// Week of Mon 28 Dec 2026 to Sun 3 Jan 2027
const weekDb = () => { const db = freshDb('2026-12-28T09:00:00Z'); return db; };
const st = (db, date, today) => L.dayItems(db, date, today).planned.map(i => `${i.kind === 'strength' ? i.id : i.plan.type}:${i.status}`);
test('the week runs Monday to Sunday and across the new year', () => {
  for (const d of ['2026-12-28', '2026-12-31', '2027-01-03']) assert.deepEqual([L.weekOf(d)[0], L.weekOf(d)[6]], ['2026-12-28', '2027-01-03']);
});
test('weekly and one-off plans land on the right days', () => {
  const db = weekDb();
  L.savePlan(db, { type: 'Jog', min: 20, date: '2026-12-30', repeat: true }, '2026-12-29');
  L.savePlan(db, { type: 'Walk', min: 30, date: '2026-12-31', repeat: false }, '2026-12-29');
  const on = d => st(db, d, '2026-12-29');
  assert.deepEqual([on('2026-12-28'), on('2026-12-30'), on('2026-12-31'), on('2027-01-06'), on('2027-01-07'), on('2026-12-23')],
    [['A:missed'], ['Jog:planned'], ['Walk:planned'], ['Jog:planned'], [], []]);
});
test('logging the planned activity completes it, another one is extra', () => {
  const db = weekDb();
  L.savePlan(db, { type: 'Jog', min: 20, date: '2026-12-30', repeat: true }, '2026-12-29');
  L.saveActivity(db, { type: 'Walk', min: 25, date: '2026-12-30' });
  assert.deepEqual([st(db, '2026-12-30', '2026-12-31'), L.dayItems(db, '2026-12-30').extra.length], [['Jog:missed'], 1]);
  L.saveActivity(db, { type: 'Jog', min: 18, date: '2026-12-30' });
  assert.deepEqual([st(db, '2026-12-30', '2026-12-31'), L.dayItems(db, '2026-12-30').extra.length], [['Jog:done'], 1]);
});
test('changing or removing a weekly plan keeps earlier weeks as they were', () => {
  const db = weekDb();
  L.savePlan(db, { type: 'Run', min: 20, date: '2026-12-30', repeat: true }, '2026-12-28');
  L.savePlan(db, { id: db.plan[0].id, type: 'Run', min: 30, date: '2027-01-13', repeat: true }, '2027-01-10');
  const min = d => L.dayItems(db, d, '2027-01-10').planned.map(i => i.plan.min);
  assert.deepEqual([min('2026-12-30'), min('2027-01-06'), min('2027-01-13'), min('2027-01-20')], [[20], [20], [30], [30]]);
  L.removePlan(db, db.plan[1].id, '2027-01-20');
  assert.deepEqual([min('2027-01-13'), min('2027-01-20')], [[30], []]);
});
test('strength done on another day that week counts, and is not offered again', () => {
  const db = weekDb();
  db.sessions.push({ ...finished(db, 'B'), date: '2026-12-31', startedAt: '2026-12-31T09:00:00Z' });
  assert.deepEqual(st(db, '2027-01-01', '2026-12-31'), ['B:moved']);
  assert.deepEqual([L.nextWorkout(db, new Date(2026, 11, 31)).id, L.ymd(L.nextWorkout(db, new Date(2026, 11, 31)).date)], ['A', '2027-01-04']);
});
test('skipping a day takes it out of the count and the next workout', () => {
  const db = weekDb();
  L.toggleSkip(db, 'B', '2027-01-01');
  assert.deepEqual(st(db, '2027-01-01', '2026-12-29'), ['B:skipped']);
  assert.equal(L.nextWorkout(db, new Date(2026, 11, 29)).id, 'A');
  assert.equal(L.weekSummary(db, '2026-12-29', '2026-12-29').planned, 1);
  L.toggleSkip(db, 'B', '2027-01-01'); assert.deepEqual(db.skips, {});
});
test('week summary adds strength, its walk and other activities', () => {
  const db = weekDb();
  db.sessions.push({ ...finished(db), walkMin: 15, tookMin: 20 });
  L.saveActivity(db, { type: 'Walk', min: 30, date: '2026-12-29' }); L.saveActivity(db, { type: 'Elliptical', min: 25, date: '2027-01-02' }); L.saveActivity(db, { type: 'Run', min: 99, date: '2027-01-04' });
  const s = L.weekSummary(db, '2026-12-30', '2026-12-30');
  assert.deepEqual([s.minutes, s.done, s.planned, Object.fromEntries(s.by)], [90, 1, 2, { Strength: 20, Walk: 45, Elliptical: 25 }]);
});
test('data from version 8 upgrades and keeps everything', () => {
  const db = freshDb(); db.sessions.push(finished(db));
  for (const k of ['since', 'plan', 'activities', 'notes', 'skips']) delete db[k];
  const old = L.checkBackup(JSON.parse(JSON.stringify(db))); L.upgrade(old, '2026-12-29');
  assert.deepEqual([old.sessions.length, old.plan, old.activities, old.since], [1, [], [], '2026-12-29']);
  assert.equal(L.weekSummary(old, '2026-12-28', '2026-12-29').done, 1);
});
test('activities and notes export, and painful activities reach the pain list', () => {
  const db = weekDb();
  L.saveActivity(db, { type: 'Jog', min: 20, distance: 1.5, effort: 6, pain: 3, date: '2026-12-30' });
  db.notes['2026-12-30'] = 'Knee felt tight, slept badly';
  const csv = L.toCsv(db);
  assert.ok(csv.includes('activity,Jog,,,20,min,1.5 mi,,6,3,yes')); assert.ok(csv.includes('"Knee felt tight, slept badly"'));
  assert.deepEqual(L.painList(db).map(r => [r.name, r.hurt, r.done]), [['Jog', 1, 1]]);
});
test('a timer keeps time while the app is closed, and stops while paused', () => {
  assert.equal(L.elapsed({ ms: 60000, since: 1000 }, 1000 + 25 * 60000), 26 * 60000);
  assert.equal(L.elapsed({ ms: 60000, since: null }, 9e12), 60000);
});

const plan3 = { start: '2026-12-28', strength: [5, 1, 3], activities: [{ day: 2, type: 'Walk', min: 30 }, { day: 6, type: 'Elliptical', min: 25 }] };
test('three strength days alternate A, B, A and each is tracked separately', () => {
  const db = weekDb(); L.applyWeek(db, plan3);
  assert.deepEqual(L.daysOn(db, '2026-12-30'), { A: [1, 5], B: [3] });
  const next = d => { const n = L.nextWorkout(db, L.parseYmd(d)); return `${n.id} ${L.ymd(n.date)}`; };
  assert.equal(next('2026-12-28'), 'A 2026-12-28');
  db.sessions.push({ ...finished(db), date: '2026-12-28', startedAt: '2026-12-28T17:00:00Z' });
  assert.deepEqual([next('2026-12-28'), st(db, '2027-01-01', '2026-12-29')], ['B 2026-12-30', ['A:planned']]);
  db.sessions.push({ ...finished(db), date: '2026-12-31', startedAt: '2026-12-31T17:00:00Z' });
  assert.deepEqual(st(db, '2027-01-01', '2026-12-31'), ['A:moved']);
});
test('a new week replaces the repeating plan but not the past or one-offs', () => {
  const db = weekDb();
  L.savePlan(db, { type: 'Jog', min: 20, date: '2026-12-29', repeat: true }, '2026-12-28');
  L.savePlan(db, { type: 'Swim', min: 40, date: '2027-01-05', repeat: false }, '2026-12-28');
  L.applyWeek(db, { ...plan3, start: '2027-01-04' });
  assert.deepEqual([st(db, '2026-12-29', '2027-01-04'), st(db, '2026-12-30', '2027-01-04')], [['Jog:missed'], []]);
  assert.deepEqual(st(db, '2027-01-05', '2027-01-04'), ['Swim:planned', 'Walk:planned']);
  L.applyWeek(db, { start: '2027-01-11', strength: [2], activities: [] });
  assert.deepEqual([st(db, '2027-01-06', '2027-01-04'), st(db, '2027-01-12', '2027-01-04'), st(db, '2027-01-19', '2027-01-04')], [['B:planned'], ['A:planned'], ['A:planned']]);
  assert.deepEqual(st(db, '2026-12-29', '2027-01-04'), ['Jog:missed']);
});
test('no strength days means no next workout', () => {
  const db = weekDb(); L.applyWeek(db, { start: '2026-12-28', strength: [], activities: [] });
  assert.equal(L.nextWorkout(db, MON), null);
});
test('suggested days: right count, no repeats, cardio avoids strength while it can', () => {
  for (let s = 0; s <= 7; s++) for (let c = 0; c <= 7; c++) {
    const a = L.spreadStrength(s), b = L.spreadCardio(c, a);
    assert.deepEqual([new Set(a).size, new Set(b).size], [s, c]);
    if (s + c <= 7) assert.ok(!b.some(d => a.includes(d)), `${s} ${c}`);
  }
});
test('advice spots back-to-back strength, also Sunday to Monday, and rest days', () => {
  assert.deepEqual(L.weekAdvice([1, 3, 5], [2]), { backToBack: [], restDays: 3 });
  assert.deepEqual(L.weekAdvice([0, 1], [2, 3, 4, 5, 6]), { backToBack: [0], restDays: 0 });
});
test('version 9 strength days carry over', () => {
  const db = freshDb(); delete db.schedule; db.profile.days = { A: 2, B: 6 };
  L.upgrade(db); L.upgrade(db);
  assert.deepEqual([L.daysOn(db, '2026-12-29'), db.profile.days], [{ A: [2], B: [6] }, undefined]);
});

const { FIGURES, figure } = await import('../app/figures.js');
test('every main exercise and swap option has a sketch with two poses and two cues', () => {
  const db = freshDb(), ids = db.exercises.filter(e => e.area !== 'Mobility').map(e => e.id);
  assert.ok(ids.length > 20);
  for (const id of ids) {
    assert.deepEqual([FIGURES[id]?.pose.length, FIGURES[id]?.cue.length], [2, 2], id);
    for (const sq of [true, false]) for (const n of [0, 1]) assert.doesNotMatch(figure(id, n, sq), /NaN|undefined|Infinity/, id);
  }
  assert.deepEqual(Object.keys(FIGURES).filter(id => !ids.includes(id)), []);
});
test('version 12 bands become wall bands once, keeping loads, history and her own changes', () => {
  const db = freshDb(), old = { 'dead-bug': 'Dead bug with band', pallof: 'My Pallof', 'band-press': 'Standing band press' };
  delete db.wallBands; db.profile.equipment = ['bands', 'dumbbells'];
  db.exercises = db.exercises.filter(e => !e.id.startsWith('wall-') && e.id !== 'external-rotation');
  for (const [id, name] of Object.entries(old)) Object.assign(L.exById(db, id), { name, loadType: 'band', equipment: 'bands' });
  L.exById(db, 'band-press').loadType = 'lb';
  L.current(db.templates.A).main[2].load = 2;
  db.sessions.push(finished(db)); db.active = L.startSession(db, 'A');
  L.upgrade(db);
  const bug = L.exById(db, 'dead-bug');
  assert.deepEqual([bug.name, bug.loadType, L.fmtLoad(bug.loadType, L.current(db.templates.A).main[2].load)], ['Dead bug with wall band', 'wall', 'Medium wall band']);
  assert.deepEqual([L.exById(db, 'pallof').name, L.exById(db, 'band-press').loadType, L.exById(db, 'external-rotation')], ['My Pallof', 'lb', undefined]);
  assert.deepEqual([db.sessions[0], db.active].map(s => s.steps.find(x => x.exId === 'dead-bug').loadType), ['band', 'wall']);
  assert.equal(db.exercises.filter(e => e.id.startsWith('wall-')).length, 11);
  db.exercises = db.exercises.filter(e => e.id !== 'wall-row'); L.upgrade(db);
  assert.equal(L.exById(db, 'wall-row'), undefined);
});

const AT = '2026-12-29'; // a Tuesday
const tryAt = (db, ...c) => L.tryChanges(db, c, AT);
test('AI changes apply to a copy only, and read in plain words', () => {
  const db = weekDb(), before = JSON.stringify(db);
  const r = tryAt(db, { type: 'move', workout: 'B', from: '2027-01-01', to: '2026-12-30' }, { type: 'add', date: '2026-12-31', activity: 'Swim', minutes: 20 },
    { type: 'swap', workout: 'A', from: 'chest-press', to: 'band-press' });
  assert.deepEqual([r.lines, r.dropped, r.week], [['Move Workout B from Friday 01/01 to Wednesday 12/30', 'Add Swim, 20 min, on Thursday 12/31', 'Workout A: Wall band chest press instead of Chest press, from now on'], 0, '2026-12-31']);
  assert.equal(JSON.stringify(db), before);
  assert.deepEqual([st(r.next, '2026-12-30', AT), st(r.next, '2027-01-01', AT), st(r.next, '2027-01-08', AT)], [['B:planned'], [], ['B:planned']]);
  const n = L.nextWorkout(r.next, L.parseYmd(AT)); assert.deepEqual([n.id, L.ymd(n.date)], ['B', '2026-12-30']);
  assert.equal(r.next.templates.A.versions.length, db.templates.A.versions.length + 1);
  const back = L.tryChanges(r.next, [{ type: 'move', workout: 'B', from: '2026-12-30', to: '2027-01-01' }], AT);
  assert.deepEqual([back.next.moves, st(back.next, '2027-01-01', AT)], [[], ['B:planned']]);
});
test('AI changes that break a rule are left out', () => {
  const db = weekDb(); db.profile.limits = ['Kneeling'];
  const bad = [
    { type: 'add', date: '2026-12-28', activity: 'Walk', minutes: 20 }, { type: 'add', date: '2027-02-31', activity: 'Walk', minutes: 20 }, { type: 'add', date: '2026-12-30', activity: 'Walk', minutes: 9999 },
    { type: 'add', date: '2026-12-30', activity: ' ', minutes: 5 }, { type: 'add', date: '2026-12-30', activity: 'Workout A', minutes: 20 }, { type: 'move', workout: 'B', from: '2027-01-01', to: '2027-01-05' }, { type: 'move', workout: 'A', from: '2027-01-01', to: '2027-01-02' },
    { type: 'skip', date: '2026-12-30', id: 'A' }, { type: 'swap', workout: 'A', from: 'dead-bug', to: 'windmill' }, { type: 'swap', workout: 'A', from: 'dead-bug', to: 'made-up' }, { type: 'swap', workout: '__proto__', from: 'dead-bug', to: 'pallof' },
    { type: 'week', start: 'today', strength: [1, 1], activities: [] }, { type: 'week', start: 'today', strength: [1], activities: [{ day: 9, activity: 'Walk', minutes: 10 }] }, { type: 'constructor' }, null, 'x'];
  const r = tryAt(db, ...bad);
  assert.deepEqual([r.lines, r.dropped], [[], bad.length]);
  assert.deepEqual(L.tryChanges(db, 'nope', AT).lines, []);
});
test('AI can replace the repeating week and skip a day', () => {
  const db = weekDb();
  const r = tryAt(db, { type: 'week', start: 'monday', strength: [2, 5], activities: [{ day: 3, activity: 'Walk', minutes: 30 }] }, { type: 'skip', date: '2027-01-01', id: 'B' });
  assert.deepEqual([st(r.next, '2027-01-05', AT), st(r.next, '2027-01-06', AT), st(r.next, '2027-01-01', AT)], [['A:planned'], ['Walk:planned'], ['B:skipped']]);
});
test('the AI sees only what it needs: no notes unless allowed, only safe exercises', () => {
  const db = weekDb(); db.notes['2026-12-28'] = 'private note'; db.profile.limits = ['Kneeling'];
  const c = L.chatContext(db, {}, AT);
  assert.ok(!JSON.stringify(c).includes('private note'));
  assert.ok(JSON.stringify(L.chatContext(db, { notes: true }, AT)).includes('private note'));
  assert.ok(!c.exercisesSheCanUse.some(e => e.id === 'windmill'));
  assert.ok(JSON.stringify(c).length < 14000, String(JSON.stringify(c).length));
});

test('backup reminder: once there is something to lose, then every two weeks of use', () => {
  const db = freshDb(), log = date => db.activities.push({ id: date, type: 'Walk', min: 20, date });
  log('2027-01-04'); log('2027-01-05'); assert.equal(L.backupDue(db, '2027-01-05'), false);
  log('2027-01-06'); assert.equal(L.backupDue(db, '2027-01-06'), true);
  db.backupLater = '2027-01-09'; assert.deepEqual(['2027-01-08', '2027-01-09'].map(d => L.backupDue(db, d)), [false, true]);
  db.backupLater = null; db.lastBackup = '2027-01-09'; assert.equal(L.backupDue(db, '2027-01-30'), false); // nothing new
  log('2027-01-12'); assert.deepEqual(['2027-01-22', '2027-01-23'].map(d => L.backupDue(db, d)), [false, true]);
});
