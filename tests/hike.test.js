import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from '../app/seed.js';
import * as L from '../app/logic.js';
import * as H from '../app/hike.js';

const GOAL = { date: '2027-09-04' }, TODAY = '2026-12-30';
const started = (over = {}, today = TODAY) => { const db = freshDb('2026-12-20T12:00:00Z'); H.startHike(db, { goal: GOAL, days: { ...H.DEFAULT_DAYS }, routine: true, keep: false, ...over }, today); return db; };
const week = (db, d, today = TODAY) => L.weekOf(d).map(x => L.dayItems(db, x, today).planned.map(i => i.plan?.type ?? `Workout ${i.id}`).join('+'));
const walk = (db, date, min, more = {}) => L.saveActivity(db, { type: 'Long walk', min, date, ...more });

test('35 weeks: starts Monday January 4, months line up with the phases', () => {
  assert.equal(H.hikeStart(GOAL.date), '2027-01-04');
  const at = d => H.phaseOf(H.weekNo(GOAL.date, d))?.name;
  assert.deepEqual(['2027-01-04', '2027-02-28', '2027-03-01', '2027-05-02', '2027-05-03', '2027-08-01', '2027-08-02', '2027-09-04'].map(at),
    ['Base', 'Base', 'Build', 'Build', 'Mountain practice', 'Mountain practice', 'Peak and rest', 'Peak and rest']);
  assert.equal(H.LONG.length, 35);
});
test('long walks: January as written, never up more than 15%, easier weeks about 70%, last big one mid-August', () => {
  assert.deepEqual(H.LONG.slice(0, 4), [60, 65, 70, 50]);
  let top = 60;
  H.LONG.slice(0, 32).forEach((m, i) => { const n = i + 1; if (H.isEasy(n)) assert.ok(m / top > .65 && m / top < .75, `week ${n}`); else { assert.ok(m <= top * 1.15, `week ${n}`); top = m; } });
  assert.equal(L.addDays(H.hikeStart(GOAL.date), 31 * 7 + 6), '2027-08-15');
  assert.equal(H.LONG[31], Math.max(...H.LONG));
});
test('a January week matches the brief', () => {
  const db = started();
  assert.deepEqual(week(db, '2027-01-04'), ['Workout A', 'Walk and jog', 'Pilates', 'Walk', 'Workout B', 'Walk and jog', 'Long walk']);
  assert.deepEqual([0, 1, 2, 3].map(n => H.hikeItem(db, 'hike-cardio', L.addDays('2027-01-05', n * 7), TODAY).parts.filter(p => p.name === 'Jog').length), [4, 4, 5, 3]);
  assert.deepEqual(L.current(db.templates.A).main.map(i => i.exId), ['hip-thrust', 'single-leg-sts', 'dead-bug', 'db-row']);
  assert.deepEqual(L.current(db.templates.B).main.map(i => i.exId), ['hip-thrust', 'squat', 'windmill', 'good-morning']);
});
test('nothing changes before week 1, and her own weekly plans end when it starts', () => {
  const db = freshDb('2026-12-20T12:00:00Z');
  L.savePlan(db, { type: 'Swim', min: 30, date: '2026-12-30', repeat: true }, TODAY);
  H.startHike(db, { goal: GOAL, days: { ...H.DEFAULT_DAYS } }, TODAY);
  assert.equal(week(db, TODAY)[2], 'Swim'); assert.ok(!week(db, '2027-01-06').join().includes('Swim'));
});
test('from March there is a midweek strength day and Pilates moves to Thursday', () => {
  assert.deepEqual(week(started(), '2027-03-01').slice(2, 4), ['Midweek strength', 'Pilates']);
});
test('hike week: no strength the day before, the hike on its day, nothing after', () => {
  const db = started();
  assert.deepEqual(week(db, '2027-09-04'), ['Workout A', 'Uphill walk', 'Midweek strength', 'Pilates', '', 'Hike', '']);
  assert.equal(L.dayItems(db, '2027-09-07', TODAY).planned.filter(i => i.plan?.hike).length, 0);
});
test('the long walk follows what she really walked', () => {
  const db = started(), t = '2027-02-15'; // week 7, plan says 90
  walk(db, '2027-01-10', 60);
  assert.equal(H.longWalks(db, '2027-01-11')[2].min, 65);
  walk(db, '2027-01-31', 55);
  assert.equal(H.longWalks(db, t)[7].min, 60);
  walk(db, '2027-02-14', 75);
  assert.equal(H.longWalks(db, t)[7].min, 85);
  db.activities.at(-1).pain = 5;
  assert.equal(H.longWalks(db, t)[7].min, 75);
  walk(db, '2027-02-13', 300);
  assert.ok(H.longWalks(db, t)[7].min <= 90);
});
test('short walks and hill days are not long walks', () => {
  const db = started(), t = '2027-02-17';
  walk(db, '2027-02-14', 80);
  for (const type of ['Walk', 'Uphill walk']) L.saveActivity(db, { type, min: 30, date: '2027-02-16' });
  const long = H.longWalks(db, t); assert.deepEqual([long[7].done, long[7].min, long[8].min], [0, 90, 65]);
});
test('logging matches sessions, a long walk counts on another day, optional ones are never missed', () => {
  const db = started(), t = '2027-01-12';
  walk(db, '2027-01-09', 60);
  L.saveActivity(db, { type: 'Jog', min: 30, date: '2027-01-05' });
  const st = (d, id) => L.dayItems(db, d, t).planned.find(i => i.id === id)?.status;
  assert.equal(st('2027-01-10', 'hike-long'), 'moved'); assert.equal(st('2027-01-05', 'hike-cardio'), 'done');
  assert.equal(st('2027-01-06', 'hike-flex'), undefined); assert.equal(st('2027-01-09', 'hike-light'), 'missed');
  assert.equal(L.dayItems(db, '2027-01-09', t).extra.length, 1);
  assert.equal(L.weekSummary(db, '2027-01-09', t).minutes, 90);
  assert.deepEqual([L.weekSummary(db, '2027-01-09', t).done, L.weekSummary(db, '2027-01-09', t).planned], [2, 5]);
});
test('a session moves within its week only, and can be moved back', () => {
  const db = started();
  assert.ok(H.moveHike(db, 'hike-long', '2027-01-10', '2027-01-09', TODAY));
  assert.ok(week(db, '2027-01-09')[5].includes('Long walk'));
  assert.ok(!H.moveHike(db, 'hike-long', '2027-01-09', '2027-01-12', TODAY));
  assert.ok(H.moveHike(db, 'hike-long', '2027-01-09', '2027-01-10', TODAY)); assert.equal(db.moves.length, 0);
});
test('easier weeks have 2 sets and leave the saved workout alone', () => {
  const db = started();
  assert.ok(L.planFor(db, 'A', null, '2027-01-25').main.every(i => i.sets === 2));
  assert.ok(L.planFor(db, 'A', null, '2027-01-18').main.every(i => i.sets === 3));
  assert.ok(L.current(db.templates.A).main.every(i => i.sets === 3));
});
test('reps climb to 10, then the weight goes up and reps drop back', () => {
  const db = started();
  
  const a = L.startSession(db, 'A', new Date(2027, 0, 4, 9));
  for (const s of a.steps) while (!L.isDone(s)) s.log.push({ ...L.nextSlot(s), reps: s.reps, load: s.load });
  L.updateSuggestions(db, { ...a, walkMin: 0, effort: 5, pain: 0 });
  assert.ok(db.suggestions.length > 1 && db.suggestions.every(s => s.toReps === null && s.toLoad && s.exId !== 'dead-bug'));
  const s = db.suggestions.find(x => x.exId === 'hip-thrust'); L.acceptSuggestion(db, s.id, 'load', '2027-01-04');
  const i = L.current(db.templates.A).main[0]; assert.deepEqual([i.load, i.reps], [7, 6]);
});
test('the hinge path moves one step at a time, only when its week has come', () => {
  const db = started(), now = () => L.current(db.templates.B).main[3];
  assert.equal(H.hingeStep(db, '2027-01-04'), null);
  assert.equal(H.hingeStep(db, '2027-06-14').reps, 10);
  for (const id of ['good-morning', 'wall-pull-through', 'rdl', 'rdl', 'floor-deadlift', 'trap-deadlift']) { H.takeHinge(db, '2027-06-14'); assert.equal(now().exId, id); }
  assert.equal(H.hingeStep(db, '2027-06-14'), null);
  assert.deepEqual([L.fmtLoad('bar', 45), L.stepLoad('bar', 45, 1)], ['45 lb', 50]);
});
test('changing days or the date keeps earlier weeks', () => {
  const db = started();
  H.changeHike(db, { goal: GOAL, days: { ...H.DEFAULT_DAYS, long: 6, light: 0, A: 2, cardio: 1 } }, '2027-01-18');
  assert.equal(week(db, '2027-01-11', '2027-01-18')[6], 'Long walk'); assert.deepEqual([week(db, '2027-01-18')[5], week(db, '2027-01-18')[1]], ['Long walk', 'Workout A']);
  H.stopHike(db, '2027-01-25'); assert.equal(week(db, '2027-01-25', '2027-01-25')[6], ''); assert.equal(week(db, '2027-01-18', '2027-01-25')[5], 'Long walk');
});
test('the AI can move a hike session but not replace the plan or go over the long walk', () => {
  const db = started(), t = '2027-01-04';
  const r = L.tryChanges(db, [{ type: 'move', workout: 'long', from: '2027-01-10', to: '2027-01-09' }, { type: 'week', start: 'today', strength: [1], activities: [] },
    { type: 'add', date: '2027-01-09', activity: 'Hike', minutes: 180 }], t);
  assert.deepEqual([r.lines.length, r.dropped], [1, 2]);
  const e = L.tryChanges(db, [{ type: 'day', session: 'long', day: 6 }, { type: 'day', session: 'light', day: 0 }, { type: 'day', session: 'long', day: 9 }], '2027-01-18');
  assert.deepEqual([week(e.next, '2027-01-18')[5], week(e.next, '2027-01-18')[6], week(e.next, '2027-01-11')[6], e.lines.length], ['Long walk', 'Walk and jog', 'Long walk', 2]);
  const c = L.chatContext(db, {}, t); assert.deepEqual([c.hikingPlan.week, c.hikingPlan.longestWalkAllowed], [1, 60]);
  assert.ok(!JSON.stringify(L.chatContext(started({ goal: { ...GOAL, trail: 'Secret Peak' } }), {}, t)).includes('Secret'));
});
test('older data gets the new exercises and no plan until she starts one', () => {
  const db = freshDb(); for (const k of ['hike', 'checkins', 'hingePath']) delete db[k];
  db.exercises = db.exercises.filter(e => !/good|floor|trap/.test(e.id));
  L.upgrade(db); L.upgrade(db);
  assert.equal(db.hike, null); assert.equal(db.exercises.filter(e => /good-|floor-|trap-/.test(e.id)).length, 3);
  assert.equal(L.dayItems(db, '2027-01-10', TODAY).planned.length, 0);
});
