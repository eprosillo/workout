import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from '../app/seed.js';
import * as L from '../app/logic.js';
import * as H from '../app/hike.js';
import * as R from '../app/recovery.js';

const T = '2027-01-13'; // a Wednesday
const base = () => { const db = freshDb('2026-12-20T12:00:00Z'); H.startHike(db, { goal: { date: '2027-09-04' }, days: { ...H.DEFAULT_DAYS }, routine: true }, '2026-12-30'); return db; };

test('one change a week, whichever day it was', () => {
  const db = base(); assert.equal(R.noProgress(db, T), '');
  R.noteChange(db, 'Squat up to 9 reps', '2027-01-11');
  assert.match(R.noProgress(db, '2027-01-15'), /Monday \(Squat/); assert.equal(R.noProgress(db, '2027-01-18'), '');
  H.takeHinge(db, '2027-01-18'); assert.match(R.noProgress(db, '2027-01-22'), /One change/);
});
test('check-ins hold progress, one bad day does not', () => {
  const s = c => { const db = base(); db.checkins = c; return R.recovery(db, T)?.state ?? null; };
  assert.equal(s({ [T]: { energy: 1 } }), null);
  assert.equal(s({ [T]: { energy: 2 }, '2027-01-12': { energy: 1 } }), 'hold');
  assert.equal(s({ [T]: { aches: 'some' } }), null);
  assert.equal(s({ [T]: { aches: 'some' }, '2027-01-12': { aches: 'some' } }), 'hold');
  assert.equal(s({ [T]: { pain: 5 } }), 'hold'); assert.equal(s({ [T]: { pain: 2 } }), null);
  assert.equal(s({ '2027-01-12': { aches: 'all' } }), 'all');
  assert.equal(s({ [T]: { aches: 'none' }, '2027-01-12': { aches: 'all' } }), null);
  assert.equal(s({ '2027-01-05': { aches: 'all' } }), null);
});
test('a lighter week: 1 set, less weight, no walk after, no running, a short long walk', () => {
  const db = base(), saved = JSON.stringify(db.templates); R.startLight(db, T);
  L.saveActivity(db, { type: 'Long walk', min: 60, date: '2027-01-10' });
  const p = L.planFor(db, 'B', null, '2027-01-15');
  assert.ok(p.main.every(i => i.sets === 1)); assert.equal(p.walkMin, 0);
  assert.deepEqual(p.main.map(i => i.load), [5, 7, 5, 0]);
  assert.equal(JSON.stringify(db.templates), saved);
  const plans = L.weekOf(T).flatMap(d => L.dayItems(db, d, T).planned.filter(i => i.plan && d >= T).map(i => i.plan));
  assert.ok(!plans.some(x => /jog/.test(x.type)));
  assert.deepEqual([plans.find(x => x.hike === 'long').min, H.longWalks(db, T)[3].min], [30, 45]);
  assert.match(R.noProgress(db, T), /lighter/); assert.match(R.noProgress(db, '2027-01-21'), /first week back/);
});
test('a lighter week can be repeated or ended early', () => {
  const db = base(); R.startLight(db, T);
  assert.ok(!R.lightEnded(db, '2027-01-19')); assert.ok(R.lightEnded(db, '2027-01-20'));
  R.startLight(db, '2027-01-20'); assert.ok(R.lightOn(db, '2027-01-26')); assert.ok(!R.lightEnded(db, '2027-01-26'));
  R.endLight(db, '2027-01-22'); assert.ok(!R.lightOn(db, '2027-01-22') && R.lightOn(db, '2027-01-21'));
  const e = base(); R.startLight(e, T); R.endLight(e, T); assert.equal(e.light, null);
});
test('mini workout: 1 set of four moves, never a reason to add more', () => {
  const db = base(), a = L.startSession(db, 'A', new Date(2027, 0, 11, 12), null, true);
  assert.deepEqual(a.steps.filter(s => s.block === 'main').map(s => [s.exId, s.sets]), [['squat', 1], ['chest-press', 1], ['db-row', 1], ['hip-thrust', 1]]);
  for (const s of a.steps) while (!L.isDone(s)) s.log.push({ ...L.nextSlot(s), reps: s.reps, load: s.load });
  L.updateSuggestions(db, { ...a, effort: 3, pain: 0 }); assert.equal(db.suggestions.length, 0);
  db.profile.limits = ['Deep knee bend', 'Lying face up']; assert.deepEqual(R.miniPlan(db).map(i => i.exId), ['sit-to-stand', 'incline-pushup', 'db-row', 'clamshell']);
});
test('health and food notes reach the AI only when she shares them', () => {
  const db = base(); db.about = { health: 'PRIVATE-NOTE', snacks: '' };
  assert.ok(!JSON.stringify(L.chatContext(db, {}, T)).includes('PRIVATE'));
  assert.deepEqual(L.chatContext(db, { about: true }, T).about, { health: 'PRIVATE-NOTE' });
});
